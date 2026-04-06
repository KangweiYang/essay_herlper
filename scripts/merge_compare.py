import os
import json
import pandas as pd

base = "uploads/recovery_outputs"
pairs = [
    ("baseline", "0.2", os.path.join(base, "scen_baseline_r02", "result.json")),
    ("baseline", "0.3", os.path.join(base, "scen_baseline_r03", "result.json")),
    ("baseline", "0.4", os.path.join(base, "scen_baseline_r04", "result.json")),
    ("model",    "0.2", os.path.join(base, "scen_model_r02", "result.json")),
    ("model",    "0.3", os.path.join(base, "scen_model_r03", "result.json")),
    ("model",    "0.4", os.path.join(base, "scen_model_r04", "result.json")),
]

rows = []
for method, ratio, p in pairs:
    if not os.path.exists(p):
        print("missing:", p)
        continue
    with open(p, "r", encoding="utf-8") as f:
        d = json.load(f)
    rows.append({
        "method": method,
        "sampling_ratio": float(ratio),
        "rmse_mean": d.get("rmse_mean"),
        "rmse_std": d.get("rmse_std"),
        "infer_time_mean_sec": d.get("infer_time_mean_sec"),
        "n_total": d.get("n_total"),
        "n_observed": d.get("n_observed"),
        "n_recovered": d.get("n_recovered")
    })

df = pd.DataFrame(rows).sort_values(["sampling_ratio", "method"]).reset_index(drop=True)

out_dir = os.path.join(base, "compare_v3")
os.makedirs(out_dir, exist_ok=True)
out_csv = os.path.join(out_dir, "Table_Baseline_vs_Model.csv")
df.to_csv(out_csv, index=False, encoding="utf-8-sig")
print("saved:", out_csv)
print(df)
