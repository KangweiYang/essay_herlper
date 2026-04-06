import argparse
import csv
import json
import subprocess
from pathlib import Path
from typing import Any, Dict, List

import matplotlib.pyplot as plt
import pandas as pd


def ensure_dir(path: Path) -> None:
    path.mkdir(parents=True, exist_ok=True)


def run_cmd(cmd: List[str], cwd: Path) -> None:
    proc = subprocess.run(cmd, cwd=str(cwd), capture_output=True, text=True)
    if proc.returncode != 0:
        raise RuntimeError(f"Command failed: {' '.join(cmd)}\nSTDOUT:\n{proc.stdout}\nSTDERR:\n{proc.stderr}")


def read_json(path: Path) -> Dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8"))


def write_csv(rows: List[Dict[str, Any]], path: Path) -> None:
    ensure_dir(path.parent)
    cols = sorted({k for row in rows for k in row.keys()})
    with path.open("w", newline="", encoding="utf-8-sig") as f:
        writer = csv.DictWriter(f, fieldnames=cols)
        writer.writeheader()
        writer.writerows(rows)


def plot_metric(
    df: pd.DataFrame,
    metric_col: str,
    ylabel: str,
    out_path: Path,
) -> None:
    scenarios = sorted(df["scenario_tag"].unique().tolist())
    fig, axes = plt.subplots(1, len(scenarios), figsize=(7 * len(scenarios), 4), sharey=True)
    if len(scenarios) == 1:
        axes = [axes]

    for ax, scenario in zip(axes, scenarios):
        sub = df[df["scenario_tag"] == scenario]
        for model_name in sorted(sub["model_label"].unique().tolist()):
            one = sub[sub["model_label"] == model_name].sort_values("sampling_ratio")
            ax.plot(one["sampling_ratio"], one[metric_col], marker="o", label=model_name)
        ax.set_title(scenario)
        ax.set_xlabel("Sampling Ratio")
        ax.set_ylabel(ylabel)
        ax.grid(alpha=0.3)
        ax.legend()
    fig.tight_layout()
    ensure_dir(out_path.parent)
    fig.savefig(out_path, dpi=180)
    plt.close(fig)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--ratios", type=str, default="0.2,0.3,0.4")
    parser.add_argument("--device", type=str, default="auto")
    args = parser.parse_args()

    root = Path(__file__).resolve().parents[1]  # paper-assistant
    results_dir = root / "deliverables/final_results"
    ensure_dir(results_dir)

    split_meta_path = results_dir / "split_meta.json"
    if not split_meta_path.exists():
        raise FileNotFoundError(f"Missing split metadata: {split_meta_path}. Please run train_model_variants.py first.")
    split_meta = read_json(split_meta_path)

    scenarios = [
        {
            "scenario_tag": "scenario_main",
            "input_dir": split_meta["main_test_dir"],
            "is_main_conclusion": True,
        },
        {
            "scenario_tag": "scenario_cross",
            "input_dir": split_meta["cross_test_dir"],
            "is_main_conclusion": False,
        },
    ]
    versions = [
        {"model_dir": "models/lstm_v1", "model_label": "M_v1"},
        {"model_dir": "models/lstm_v2", "model_label": "M_v2"},
        {"model_dir": "models/lstm_v3", "model_label": "M_v3"},
    ]
    ratios = [float(x.strip()) for x in args.ratios.split(",") if x.strip()]

    rows: List[Dict[str, Any]] = []
    run_script = root / "scripts/run_recovery.py"

    for sc in scenarios:
        for ratio in ratios:
            print(f"[eval] {sc['scenario_tag']} ratio={ratio:.1f} baseline")
            # baseline
            out_dir = root / "uploads/recovery_outputs" / f"{sc['scenario_tag']}_baseline_r{int(ratio*100)}"
            cmd = [
                "python",
                str(run_script),
                "--mode",
                "scenario",
                "--method",
                "baseline",
                "--ratio",
                str(ratio),
                "--seed",
                str(args.seed),
                "--input_dir",
                sc["input_dir"],
                "--out_dir",
                str(out_dir),
                "--device",
                args.device,
            ]
            run_cmd(cmd, cwd=root)
            res = read_json(out_dir / "result.json")
            rows.append(
                {
                    "mode": res["mode"],
                    "method": res["method"],
                    "model_label": "baseline",
                    "scenario_tag": sc["scenario_tag"],
                    "is_main_conclusion": sc["is_main_conclusion"],
                    "sampling_ratio": res["sampling_ratio"],
                    "n_total": res["n_total"],
                    "n_observed": res["n_observed"],
                    "n_recovered": res["n_recovered"],
                    "rmse_mean": res["rmse_mean"],
                    "rmse_std": res["rmse_std"],
                    "infer_time_mean_sec": res["infer_time_mean_sec"],
                    "infer_time_std_sec": res["infer_time_std_sec"],
                    "images": json.dumps(res.get("images", {}), ensure_ascii=False),
                }
            )

            for v in versions:
                print(f"[eval] {sc['scenario_tag']} ratio={ratio:.1f} {v['model_label']}")
                out_dir_m = root / "uploads/recovery_outputs" / f"{sc['scenario_tag']}_{v['model_label']}_r{int(ratio*100)}"
                cmd_m = [
                    "python",
                    str(run_script),
                    "--mode",
                    "scenario",
                    "--method",
                    "model",
                    "--ratio",
                    str(ratio),
                    "--seed",
                    str(args.seed),
                    "--input_dir",
                    sc["input_dir"],
                    "--out_dir",
                    str(out_dir_m),
                    "--model_dir",
                    v["model_dir"],
                    "--device",
                    args.device,
                ]
                run_cmd(cmd_m, cwd=root)
                res_m = read_json(out_dir_m / "result.json")
                rows.append(
                    {
                        "mode": res_m["mode"],
                        "method": res_m["method"],
                        "model_label": v["model_label"],
                        "scenario_tag": sc["scenario_tag"],
                        "is_main_conclusion": sc["is_main_conclusion"],
                        "sampling_ratio": res_m["sampling_ratio"],
                        "n_total": res_m["n_total"],
                        "n_observed": res_m["n_observed"],
                        "n_recovered": res_m["n_recovered"],
                        "rmse_mean": res_m["rmse_mean"],
                        "rmse_std": res_m["rmse_std"],
                        "infer_time_mean_sec": res_m["infer_time_mean_sec"],
                        "infer_time_std_sec": res_m["infer_time_std_sec"],
                        "images": json.dumps(res_m.get("images", {}), ensure_ascii=False),
                    }
                )

    table_path = results_dir / "Table_Baseline_vs_Model.csv"
    write_csv(rows, table_path)

    df = pd.DataFrame(rows)
    plot_metric(
        df=df,
        metric_col="rmse_mean",
        ylabel="RMSE Mean (dB)",
        out_path=results_dir / "Fig_RMSE_vs_Sampling.png",
    )
    plot_metric(
        df=df,
        metric_col="infer_time_mean_sec",
        ylabel="Inference Time Mean (sec)",
        out_path=results_dir / "Fig_Time_vs_Sampling.png",
    )

    # result.json sample for schema check: use scenario_main + M_v2 + ratio=0.3
    sample_path = root / "uploads/recovery_outputs/scenario_main_M_v2_r30/result.json"
    if sample_path.exists():
        (results_dir / "result.json").write_text(sample_path.read_text(encoding="utf-8"), encoding="utf-8")

    # Main conclusion helper.
    main_df = df[(df["scenario_tag"] == "scenario_main") & (df["sampling_ratio"] == 0.3)]
    baseline_rmse = float(main_df[main_df["model_label"] == "baseline"]["rmse_mean"].iloc[0])
    best_model = main_df[main_df["model_label"] != "baseline"].sort_values("rmse_mean").iloc[0]
    conclusion = {
        "main_ratio": 0.3,
        "baseline_rmse_mean": baseline_rmse,
        "best_model_label": best_model["model_label"],
        "best_model_rmse_mean": float(best_model["rmse_mean"]),
        "rmse_gain": float(baseline_rmse - best_model["rmse_mean"]),
    }
    (results_dir / "main_conclusion.json").write_text(json.dumps(conclusion, indent=2), encoding="utf-8")
    print(json.dumps(conclusion, indent=2))


if __name__ == "__main__":
    main()
