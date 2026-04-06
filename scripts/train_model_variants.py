import argparse
import csv
import json
import math
import shutil
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Tuple

import numpy as np
import torch
import torch.nn as nn
from torch.optim.lr_scheduler import ReduceLROnPlateau

from recovery_model_lib import (
    baseline_fill_single,
    build_mask,
    build_model,
    choose_device,
    compute_norm_stats,
    denormalize,
    ensure_dir,
    masked_loss,
    matrix_target_to_sequences,
    matrix_to_sequences,
    normalize,
    set_seed,
    to_db,
)


@dataclass
class SplitFiles:
    train: List[Path]
    val: List[Path]
    test: List[Path]


def list_npy_files(folder: Path) -> List[Path]:
    files = sorted(folder.glob("*.npy"))
    if not files:
        raise RuntimeError(f"No .npy files found in {folder}")
    return files


def split_files(files: List[Path], seed: int, val_ratio: float = 0.2, test_ratio: float = 0.2) -> SplitFiles:
    idx = np.arange(len(files))
    rng = np.random.default_rng(seed)
    rng.shuffle(idx)

    n_test = max(1, int(round(len(files) * test_ratio)))
    n_val = max(1, int(round(len(files) * val_ratio)))
    if n_test + n_val >= len(files):
        n_val = max(1, len(files) // 6)
        n_test = max(1, len(files) // 6)

    test_idx = idx[:n_test]
    val_idx = idx[n_test : n_test + n_val]
    train_idx = idx[n_test + n_val :]
    if len(train_idx) < 1:
        raise RuntimeError("train split is empty")

    return SplitFiles(
        train=[files[i] for i in train_idx],
        val=[files[i] for i in val_idx],
        test=[files[i] for i in test_idx],
    )


def load_stack(files: List[Path]) -> np.ndarray:
    arrs = [to_db(np.load(p).squeeze()) for p in files]
    return np.stack(arrs, axis=0).astype(np.float32)  # [N, T, F]


def build_batch_from_indices(
    x_db: np.ndarray,  # [N, T, F]
    file_indices: np.ndarray,
    norm_cfg: Dict[str, Any],
    input_mode: str,
    ratios: List[float],
    seed: int,
    subcarrier_sample: int = 0,
) -> Tuple[torch.Tensor, torch.Tensor, torch.Tensor]:
    # Returns inp_seq, tgt_seq, obs_mask_seq with shapes [B*F, T, C/1/1]
    xs = []
    ys = []
    ms = []

    rng = np.random.default_rng(seed)
    for local_i, file_i in enumerate(file_indices.tolist()):
        ratio = float(ratios[rng.integers(0, len(ratios))])
        mat = x_db[file_i]
        mask = build_mask(mat.shape, ratio, seed + 1000 * local_i + int(ratio * 100))
        observed = mat * mask

        observed_norm = normalize(observed, norm_cfg)
        target_norm = normalize(mat, norm_cfg)

        inp_seq = matrix_to_sequences(observed_norm, mask, input_mode=input_mode)  # [F, T, C]
        tgt_seq = matrix_target_to_sequences(target_norm)  # [F, T, 1]
        obs_mask_seq = np.transpose(mask[:, :, None], (1, 0, 2)).astype(np.float32)  # [F, T, 1]

        if subcarrier_sample and subcarrier_sample > 0 and subcarrier_sample < inp_seq.shape[0]:
            sc_idx = rng.choice(np.arange(inp_seq.shape[0]), size=subcarrier_sample, replace=False)
            inp_seq = inp_seq[sc_idx]
            tgt_seq = tgt_seq[sc_idx]
            obs_mask_seq = obs_mask_seq[sc_idx]

        xs.append(inp_seq)
        ys.append(tgt_seq)
        ms.append(obs_mask_seq)

    x_cat = np.concatenate(xs, axis=0).astype(np.float32)
    y_cat = np.concatenate(ys, axis=0).astype(np.float32)
    m_cat = np.concatenate(ms, axis=0).astype(np.float32)
    return torch.from_numpy(x_cat), torch.from_numpy(y_cat), torch.from_numpy(m_cat)


def evaluate_on_files(
    model: nn.Module,
    files: List[Path],
    ratio: float,
    seed: int,
    norm_cfg: Dict[str, Any],
    input_mode: str,
    device: torch.device,
) -> Tuple[float, float]:
    model.eval()
    rmses = []
    with torch.no_grad():
        for i, fp in enumerate(files):
            mat = to_db(np.load(fp).squeeze())
            _, _, mask = baseline_fill_single(mat, ratio=ratio, seed=seed + i, return_mask=True)
            observed = mat * mask

            observed_norm = normalize(observed, norm_cfg)
            inp_seq = matrix_to_sequences(observed_norm, mask, input_mode=input_mode)
            x_t = torch.from_numpy(inp_seq).to(device)
            pred_t = model(x_t).squeeze(-1).cpu().numpy()  # [F, T]

            pred_norm = np.transpose(pred_t, (1, 0))
            pred_db = denormalize(pred_norm, norm_cfg)

            recovered = observed.copy()
            recovered[mask == 0] = pred_db[mask == 0]
            rmses.append(float(np.sqrt(np.mean((recovered - mat) ** 2))))
    return float(np.mean(rmses)), float(np.std(rmses))


def evaluate_quick_scenario(
    model: nn.Module,
    files: List[Path],
    ratio: float,
    seed: int,
    norm_cfg: Dict[str, Any],
    input_mode: str,
    device: torch.device,
) -> Dict[str, Any]:
    # Follow run_recovery scenario logic (file-level observed/recovered definition).
    rng = np.random.default_rng(seed)
    n_total = len(files)
    n_observed = max(1, int(round(n_total * ratio)))
    observed_idx = set(rng.choice(np.arange(n_total), size=n_observed, replace=False).tolist())
    target_files = [files[i] for i in range(n_total) if i not in observed_idx]

    model.eval()
    rmses = []
    times = []
    with torch.no_grad():
        for i, fp in enumerate(target_files):
            mat = to_db(np.load(fp).squeeze())
            _, _, mask = baseline_fill_single(mat, ratio=ratio, seed=seed + i, return_mask=True)
            observed = mat * mask

            observed_norm = normalize(observed, norm_cfg)
            inp_seq = matrix_to_sequences(observed_norm, mask, input_mode=input_mode)
            x_t = torch.from_numpy(inp_seq).to(device)

            import time as _time

            if device.type == "cuda":
                torch.cuda.synchronize(device=device)
            elif device.type == "mps":
                torch.mps.synchronize()
            start_wall = _time.perf_counter()

            pred_t = model(x_t).squeeze(-1).cpu().numpy()

            if device.type == "cuda":
                torch.cuda.synchronize(device=device)
                infer_sec = float(_time.perf_counter() - start_wall)
            elif device.type == "mps":
                torch.mps.synchronize()
                infer_sec = float(_time.perf_counter() - start_wall)
            else:
                infer_sec = float(_time.perf_counter() - start_wall)

            pred_norm = np.transpose(pred_t, (1, 0))
            pred_db = denormalize(pred_norm, norm_cfg)
            recovered = observed.copy()
            recovered[mask == 0] = pred_db[mask == 0]
            rmses.append(float(np.sqrt(np.mean((recovered - mat) ** 2))))
            times.append(infer_sec)

    return {
        "mode": "scenario_main",
        "sampling_ratio": ratio,
        "n_total": n_total,
        "n_observed": n_observed,
        "n_recovered": len(target_files),
        "rmse_mean": float(np.mean(rmses)) if rmses else 0.0,
        "rmse_std": float(np.std(rmses)) if rmses else 0.0,
        "infer_time_mean_sec": float(np.mean(times)) if times else 0.0,
        "infer_time_std_sec": float(np.std(times)) if times else 0.0,
    }


def write_csv(rows: List[Dict[str, Any]], out_csv: Path) -> None:
    out_csv.parent.mkdir(parents=True, exist_ok=True)
    cols = sorted({k for row in rows for k in row.keys()})
    with out_csv.open("w", newline="", encoding="utf-8-sig") as f:
        writer = csv.DictWriter(f, fieldnames=cols)
        writer.writeheader()
        writer.writerows(rows)


def train_variant(
    variant_name: str,
    version_id: str,
    variant_cfg: Dict[str, Any],
    x_train: np.ndarray,
    x_val_files: List[Path],
    model_dir: Path,
    seed: int,
    device: torch.device,
) -> Tuple[Path, Dict[str, Any], List[Dict[str, Any]]]:
    set_seed(seed)
    model_dir.mkdir(parents=True, exist_ok=True)

    norm_cfg = compute_norm_stats(x_train, variant_cfg["norm_type"])
    train_ratios = [0.2, 0.3, 0.4]

    model_config = {
        "version_id": version_id,
        "variant_name": variant_name,
        "arch": variant_cfg["arch"],
        "input_mode": variant_cfg["input_mode"],
        "hidden_size": variant_cfg["hidden_size"],
        "num_layers": variant_cfg.get("num_layers", 2),
        "bidirectional": variant_cfg.get("bidirectional", False),
        "dropout": variant_cfg.get("dropout", 0.1),
        "loss_name": variant_cfg["loss_name"],
        "norm": norm_cfg,
        "train_ratios": train_ratios,
        "seed": seed,
        "device": str(device),
        "subcarrier_sample_train": int(variant_cfg.get("subcarrier_sample", 64)),
    }

    model = build_model(model_config).to(device)
    optimizer = torch.optim.AdamW(
        model.parameters(),
        lr=float(variant_cfg["lr"]),
        weight_decay=float(variant_cfg.get("weight_decay", 1e-4)),
    )
    scheduler = ReduceLROnPlateau(
        optimizer,
        mode="min",
        factor=float(variant_cfg.get("lr_factor", 0.5)),
        patience=int(variant_cfg.get("lr_patience", 2)),
    )

    epochs = int(variant_cfg["epochs"])
    batch_files = int(variant_cfg.get("batch_files", 6))
    clip_norm = float(variant_cfg.get("clip_norm", 1.0))
    early_stop_patience = int(variant_cfg.get("early_stop_patience", 4))
    subcarrier_sample = int(variant_cfg.get("subcarrier_sample", 64))

    file_count = x_train.shape[0]
    train_idx = np.arange(file_count)

    best_val = float("inf")
    best_epoch = -1
    wait = 0
    logs: List[Dict[str, Any]] = []

    for epoch in range(1, epochs + 1):
        model.train()
        rng = np.random.default_rng(seed + epoch)
        rng.shuffle(train_idx)

        losses = []
        step_count = math.ceil(len(train_idx) / batch_files)
        for step in range(step_count):
            b = train_idx[step * batch_files : (step + 1) * batch_files]
            if len(b) == 0:
                continue
            x_t, y_t, m_t = build_batch_from_indices(
                x_db=x_train,
                file_indices=b,
                norm_cfg=norm_cfg,
                input_mode=model_config["input_mode"],
                ratios=train_ratios,
                seed=seed + epoch * 1000 + step,
                subcarrier_sample=subcarrier_sample,
            )
            x_t = x_t.to(device)
            y_t = y_t.to(device)
            m_t = m_t.to(device)

            pred = model(x_t)
            loss = masked_loss(pred, y_t, m_t, loss_name=model_config["loss_name"])
            optimizer.zero_grad(set_to_none=True)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), clip_norm)
            optimizer.step()
            losses.append(float(loss.item()))

        val_rmse, val_std = evaluate_on_files(
            model=model,
            files=x_val_files,
            ratio=0.3,
            seed=seed + epoch * 10,
            norm_cfg=norm_cfg,
            input_mode=model_config["input_mode"],
            device=device,
        )
        scheduler.step(val_rmse)
        lr = float(optimizer.param_groups[0]["lr"])

        row = {
            "epoch": epoch,
            "train_loss": float(np.mean(losses) if losses else 0.0),
            "val_rmse_03_mean": val_rmse,
            "val_rmse_03_std": val_std,
            "lr": lr,
            "is_best": False,
        }
        if val_rmse < best_val:
            best_val = val_rmse
            best_epoch = epoch
            wait = 0
            row["is_best"] = True
            torch.save(
                {
                    "state_dict": model.state_dict(),
                    "best_epoch": best_epoch,
                    "best_val_rmse": best_val,
                    "model_config": model_config,
                },
                model_dir / "checkpoint.pt",
            )
        else:
            wait += 1
        logs.append(row)
        print(
            f"[{version_id}] epoch={epoch:02d} train_loss={row['train_loss']:.4f} "
            f"val_rmse03={val_rmse:.4f} lr={lr:.6f} best={best_val:.4f}"
        )

        if wait >= early_stop_patience:
            print(f"[{version_id}] early stopped at epoch {epoch}")
            break

    model_config["best_epoch"] = best_epoch
    model_config["best_val_rmse_03"] = best_val
    (model_dir / "model_config.json").write_text(json.dumps(model_config, indent=2), encoding="utf-8")
    write_csv(logs, model_dir / "training_log.csv")
    return model_dir / "checkpoint.pt", model_config, logs


def materialize_split(files: List[Path], out_dir: Path) -> None:
    if out_dir.exists():
        shutil.rmtree(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    for fp in files:
        shutil.copy2(fp, out_dir / fp.name)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--device", type=str, default="auto")
    parser.add_argument("--main_scenario_dir", type=str, default="")
    parser.add_argument("--cross_scenario_dir", type=str, default="")
    parser.add_argument("--ablation_epochs", type=int, default=4)
    parser.add_argument("--train_epochs", type=int, default=12)
    args = parser.parse_args()

    root = Path(__file__).resolve().parents[1]  # paper-assistant
    workspace_root = root.parent  # graduation_design_model
    main_dir = Path(args.main_scenario_dir) if args.main_scenario_dir else workspace_root / "final_unzipped/final/Dataset_Indoor_Measurements/2_55GHz_Scenario_A_40kmh"
    cross_dir = Path(args.cross_scenario_dir) if args.cross_scenario_dir else workspace_root / "final_unzipped/final/Dataset_Indoor_Measurements/25_5GHz_Scenario_C_40kmh"
    if not main_dir.exists():
        raise FileNotFoundError(f"Missing main scenario dir: {main_dir}")
    if not cross_dir.exists():
        raise FileNotFoundError(f"Missing cross scenario dir: {cross_dir}")

    set_seed(args.seed)
    device = choose_device(args.device)

    main_files = list_npy_files(main_dir)
    cross_files = list_npy_files(cross_dir)
    split_main = split_files(main_files, seed=args.seed, val_ratio=0.2, test_ratio=0.2)
    split_cross = split_files(cross_files, seed=args.seed, val_ratio=0.0, test_ratio=0.2)

    split_root = root / "uploads/recovery_inputs"
    main_test_dir = split_root / "scenario_main_test"
    cross_test_dir = split_root / "scenario_cross_test"
    materialize_split(split_main.test, main_test_dir)
    materialize_split(split_cross.test, cross_test_dir)

    x_train = load_stack(split_main.train)
    x_val_files = split_main.val

    variants = [
        {
            "version_id": "M_v1",
            "dir": root / "models/lstm_v1",
            "cfg": {
                "arch": "lstm_current",
                "input_mode": "obs_only",
                "hidden_size": 64,
                "num_layers": 2,
                "bidirectional": False,
                "dropout": 0.1,
                "loss_name": "mse",
                "norm_type": "zscore",
                "lr": 1e-3,
                "epochs": args.train_epochs,
                "batch_files": 6,
                "weight_decay": 1e-4,
                "clip_norm": 1.0,
                "subcarrier_sample": 64,
                "early_stop_patience": 4,
                "lr_patience": 2,
                "lr_factor": 0.5,
            },
            "change_log": "Baseline LSTM: obs_only input, 2 layers, MSE, z-score.",
        },
        {
            "version_id": "M_v2",
            "dir": root / "models/lstm_v2",
            "cfg": {
                "arch": "lstm_improved",
                "input_mode": "obs_mask_init",
                "hidden_size": 96,
                "num_layers": 3,
                "dropout": 0.2,
                "loss_name": "mse",
                "norm_type": "zscore",
                "lr": 8e-4,
                "epochs": args.train_epochs,
                "batch_files": 6,
                "weight_decay": 1e-4,
                "clip_norm": 1.0,
                "subcarrier_sample": 64,
                "early_stop_patience": 5,
                "lr_patience": 2,
                "lr_factor": 0.5,
            },
            "change_log": "Improved LSTM: obs+mask+init features, deeper bi-LSTM, residual output, stronger regularization.",
        },
        {
            "version_id": "M_v3",
            "dir": root / "models/lstm_v3",
            "cfg": {
                "arch": "tcn_lite",
                "input_mode": "obs_mask_init",
                "hidden_size": 64,
                "dropout": 0.1,
                "loss_name": "mse",
                "norm_type": "zscore",
                "lr": 1e-3,
                "epochs": args.train_epochs,
                "batch_files": 8,
                "weight_decay": 1e-4,
                "clip_norm": 1.0,
                "subcarrier_sample": 64,
                "early_stop_patience": 4,
                "lr_patience": 2,
                "lr_factor": 0.5,
            },
            "change_log": "TCN-lite replacement: temporal dilated conv blocks, lower recurrent overhead.",
        },
    ]

    summary_rows = []
    for v in variants:
        ckpt_path, model_cfg, _ = train_variant(
            variant_name=v["version_id"],
            version_id=v["version_id"],
            variant_cfg=v["cfg"],
            x_train=x_train,
            x_val_files=x_val_files,
            model_dir=v["dir"],
            seed=args.seed,
            device=device,
        )

        # Load best checkpoint for quick_eval
        model = build_model(model_cfg).to(device)
        ckpt = torch.load(ckpt_path, map_location=device)
        model.load_state_dict(ckpt["state_dict"], strict=True)
        model.eval()

        quick_eval = evaluate_quick_scenario(
            model=model,
            files=split_main.test,
            ratio=0.3,
            seed=args.seed,
            norm_cfg=model_cfg["norm"],
            input_mode=model_cfg["input_mode"],
            device=device,
        )
        quick_eval["method"] = "model"
        quick_eval["version_id"] = v["version_id"]
        quick_eval["scenario"] = "scenario_main_test"
        (v["dir"] / "quick_eval.json").write_text(json.dumps(quick_eval, indent=2), encoding="utf-8")

        # change log
        change_log = (
            f"# {v['version_id']} Change Log\n\n"
            f"- {v['change_log']}\n"
            f"- Training seed: {args.seed}\n"
            f"- Best epoch: {model_cfg['best_epoch']}\n"
            f"- Best val rmse@0.3: {model_cfg['best_val_rmse_03']:.6f}\n"
            f"- Quick scenario_main_test rmse@0.3: {quick_eval['rmse_mean']:.6f}\n"
        )
        (v["dir"] / "change_log.md").write_text(change_log, encoding="utf-8")

        summary_rows.append(
            {
                "version_id": v["version_id"],
                "checkpoint": str(ckpt_path),
                "best_epoch": model_cfg["best_epoch"],
                "best_val_rmse_03": model_cfg["best_val_rmse_03"],
                "quick_rmse_03": quick_eval["rmse_mean"],
            }
        )

    # minimal ablation on improved variant
    ablation_setups = [
        ("ABL_base_zscore_mse", {"norm_type": "zscore", "loss_name": "mse"}),
        ("ABL_loss_smoothl1", {"norm_type": "zscore", "loss_name": "smooth_l1"}),
        ("ABL_norm_minmax", {"norm_type": "minmax", "loss_name": "mse"}),
    ]
    ablation_rows = []
    for ab_name, overrides in ablation_setups:
        ab_cfg = {
            "arch": "lstm_improved",
            "input_mode": "obs_mask_init",
            "hidden_size": 72,
            "num_layers": 3,
            "dropout": 0.2,
            "loss_name": overrides["loss_name"],
            "norm_type": overrides["norm_type"],
            "lr": 8e-4,
            "epochs": args.ablation_epochs,
            "batch_files": 6,
            "weight_decay": 1e-4,
            "clip_norm": 1.0,
            "subcarrier_sample": 64,
            "early_stop_patience": 3,
            "lr_patience": 1,
            "lr_factor": 0.5,
        }
        tmp_dir = root / "models/_ablation_tmp" / ab_name
        ckpt, cfg, _ = train_variant(
            variant_name=ab_name,
            version_id=ab_name,
            variant_cfg=ab_cfg,
            x_train=x_train,
            x_val_files=x_val_files,
            model_dir=tmp_dir,
            seed=args.seed,
            device=device,
        )
        model = build_model(cfg).to(device)
        st = torch.load(ckpt, map_location=device)
        model.load_state_dict(st["state_dict"], strict=True)
        mean_rmse, std_rmse = evaluate_on_files(
            model=model,
            files=split_main.test,
            ratio=0.3,
            seed=args.seed,
            norm_cfg=cfg["norm"],
            input_mode=cfg["input_mode"],
            device=device,
        )
        ablation_rows.append(
            {
                "ablation_id": ab_name,
                "norm_type": overrides["norm_type"],
                "loss_name": overrides["loss_name"],
                "best_epoch": cfg["best_epoch"],
                "best_val_rmse_03": cfg["best_val_rmse_03"],
                "test_rmse_03_mean": mean_rmse,
                "test_rmse_03_std": std_rmse,
            }
        )

    write_csv(ablation_rows, root / "deliverables/final_results/model_ablation.csv")
    write_csv(summary_rows, root / "deliverables/final_results/model_versions_summary.csv")

    # Keep frontend default model path stable (no protocol change).
    default_dir = root / "models/lstm"
    default_dir.mkdir(parents=True, exist_ok=True)
    src_default = root / "models/lstm_v2"
    for fn in ["checkpoint.pt", "model_config.json", "change_log.md", "quick_eval.json", "training_log.csv"]:
        shutil.copy2(src_default / fn, default_dir / fn)

    protocol_seed = {
        "seed": args.seed,
        "train_count": len(split_main.train),
        "val_count": len(split_main.val),
        "test_count_main": len(split_main.test),
        "test_count_cross": len(split_cross.test),
        "main_test_dir": str(main_test_dir),
        "cross_test_dir": str(cross_test_dir),
        "main_dir": str(main_dir),
        "cross_dir": str(cross_dir),
    }
    (root / "deliverables/final_results/split_meta.json").write_text(
        json.dumps(protocol_seed, indent=2),
        encoding="utf-8",
    )
    print(json.dumps(protocol_seed, indent=2))


if __name__ == "__main__":
    main()
