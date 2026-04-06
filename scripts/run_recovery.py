import argparse
import json
import os
import random
import time
from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np

from recovery_model_lib import (
    baseline_fill_single,
    choose_device,
    ensure_dir,
    load_model_bundle,
    recover_with_model,
    to_db,
)


def rmse(a: np.ndarray, b: np.ndarray) -> float:
    return float(np.sqrt(np.mean((a - b) ** 2)))


def save_heatmap(arr: np.ndarray, path: str, title: str) -> None:
    plt.figure(figsize=(8, 3))
    plt.imshow(arr, aspect="auto", cmap="jet", interpolation="nearest")
    plt.title(title)
    plt.colorbar()
    plt.tight_layout()
    plt.savefig(path, dpi=150)
    plt.close()


def load_model_if_needed(method: str, model_dir: str, device: str):
    if method != "model":
        return None, None, None
    torch_device = choose_device(device)
    model, model_cfg, norm_cfg = load_model_bundle(model_dir, torch_device)
    return (model, model_cfg, norm_cfg, torch_device)


def recover_single_file(
    file_path: str,
    method: str,
    ratio: float,
    seed: int,
    model_bundle,
):
    x = np.load(file_path).squeeze()
    x_db = to_db(x)

    t0 = time.perf_counter()
    if method == "baseline":
        observed, recovered = baseline_fill_single(x_db, ratio=ratio, seed=seed)
        infer_time_sec = float(time.perf_counter() - t0)
    else:
        model, model_cfg, norm_cfg, device = model_bundle
        observed, recovered, infer_time_sec = recover_with_model(
            x_db=x_db,
            ratio=ratio,
            seed=seed,
            model=model,
            model_cfg=model_cfg,
            norm_cfg=norm_cfg,
            device=device,
        )

    return {
        "x_db": x_db,
        "observed": observed,
        "recovered": recovered,
        "rmse": rmse(recovered, x_db),
        "infer_time_sec": infer_time_sec,
    }


def run_sample_mode(args, model_bundle):
    ensure_dir(args.out_dir)
    out = recover_single_file(
        file_path=args.input_file,
        method=args.method,
        ratio=args.ratio,
        seed=args.seed,
        model_bundle=model_bundle,
    )

    observed_png = os.path.join(args.out_dir, "observed.png")
    recovered_png = os.path.join(args.out_dir, "recovered.png")
    diff_png = os.path.join(args.out_dir, "diff.png")
    save_heatmap(out["observed"], observed_png, "Observed")
    save_heatmap(out["recovered"], recovered_png, "Recovered")
    save_heatmap(np.abs(out["recovered"] - out["x_db"]), diff_png, "Abs Error")

    result = {
        "success": True,
        "mode": "sample_demo",
        "method": args.method,
        "sampling_ratio": args.ratio,
        "n_total": 1,
        "n_observed": 1,
        "n_recovered": 1,
        "rmse_mean": out["rmse"],
        "rmse_std": 0.0,
        "infer_time_mean_sec": out["infer_time_sec"],
        "infer_time_std_sec": 0.0,
        "images": {
            "observed": observed_png,
            "recovered": recovered_png,
            "diff": diff_png,
        },
    }

    out_json = os.path.join(args.out_dir, "result.json")
    with open(out_json, "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=2)
    print(json.dumps(result, ensure_ascii=False))


def run_scenario_mode(args, model_bundle):
    ensure_dir(args.out_dir)

    folder = Path(args.input_dir)
    files = sorted([str(p) for p in folder.glob("*.npy")])
    if not files:
        raise RuntimeError(f"No .npy files found in {args.input_dir}")

    random.seed(args.seed)
    n_total = len(files)
    n_observed = max(1, int(round(n_total * args.ratio)))
    observed_idx = set(random.sample(range(n_total), n_observed))
    target_files = [files[i] for i in range(n_total) if i not in observed_idx]
    if len(target_files) == 0:
        raise RuntimeError(
            "No files left for recovery (n_recovered=0). "
            "Please check sampling ratio or input directory size."
        )

    rmses = []
    times = []

    rep_observed_png = None
    rep_recovered_png = None
    rep_diff_png = None

    for i, fp in enumerate(target_files):
        out = recover_single_file(
            file_path=fp,
            method=args.method,
            ratio=args.ratio,
            seed=args.seed + i,
            model_bundle=model_bundle,
        )
        rmses.append(out["rmse"])
        times.append(out["infer_time_sec"])

        if rep_observed_png is None:
            rep_observed_png = os.path.join(args.out_dir, "rep_observed.png")
            rep_recovered_png = os.path.join(args.out_dir, "rep_recovered.png")
            rep_diff_png = os.path.join(args.out_dir, "rep_diff.png")
            save_heatmap(out["observed"], rep_observed_png, "Representative Observed")
            save_heatmap(out["recovered"], rep_recovered_png, "Representative Recovered")
            save_heatmap(np.abs(out["recovered"] - out["x_db"]), rep_diff_png, "Representative Abs Error")

    result = {
        "success": True,
        "mode": "scenario_main",
        "method": args.method,
        "scenario_name": os.path.basename(args.input_dir.rstrip("/\\")),
        "sampling_ratio": args.ratio,
        "n_total": n_total,
        "n_observed": n_observed,
        "n_recovered": len(target_files),
        "rmse_mean": float(np.mean(rmses)) if rmses else 0.0,
        "rmse_std": float(np.std(rmses)) if rmses else 0.0,
        "infer_time_mean_sec": float(np.mean(times)) if times else 0.0,
        "infer_time_std_sec": float(np.std(times)) if times else 0.0,
        "images": {
            "observed": rep_observed_png,
            "recovered": rep_recovered_png,
            "diff": rep_diff_png,
        },
    }

    out_json = os.path.join(args.out_dir, "result.json")
    with open(out_json, "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=2)
    print(json.dumps(result, ensure_ascii=False))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--mode", choices=["sample", "scenario"], required=True)
    parser.add_argument("--method", choices=["baseline", "model"], default="baseline")
    parser.add_argument("--ratio", type=float, default=0.3)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--input_file", type=str, default="")
    parser.add_argument("--input_dir", type=str, default="")
    parser.add_argument("--out_dir", type=str, required=True)
    parser.add_argument("--model_dir", type=str, default="models/lstm")
    parser.add_argument("--device", type=str, default="auto")
    args = parser.parse_args()

    if args.ratio not in (0.2, 0.3, 0.4):
        raise RuntimeError("ratio must be one of: 0.2, 0.3, 0.4")

    model_bundle = load_model_if_needed(args.method, args.model_dir, args.device)

    if args.mode == "sample":
        if not args.input_file:
            raise RuntimeError("--input_file is required in sample mode")
        run_sample_mode(args, model_bundle)
    else:
        if not args.input_dir:
            raise RuntimeError("--input_dir is required in scenario mode")
        run_scenario_mode(args, model_bundle)


if __name__ == "__main__":
    main()
