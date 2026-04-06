import os
import shutil

ROOT = r"D:\final\paper-assistant"

SRC_BASELINE = os.path.join(ROOT, "uploads", "recovery_outputs", "test_scenario_baseline_v3")
SRC_MODEL = os.path.join(ROOT, "uploads", "recovery_outputs", "test_scenario_model_v3")
DST = os.path.join(ROOT, "deliverables", "final_results")

os.makedirs(DST, exist_ok=True)

# 1) copy and rename result.json
pairs = [
    (os.path.join(SRC_BASELINE, "result.json"), os.path.join(DST, "scenario_baseline_v3_result.json")),
    (os.path.join(SRC_MODEL, "result.json"), os.path.join(DST, "scenario_model_v3_result.json")),
]

# 2) copy representative images (optional but recommended)
img_pairs = [
    (os.path.join(SRC_BASELINE, "rep_observed.png"), os.path.join(DST, "baseline_rep_observed.png")),
    (os.path.join(SRC_BASELINE, "rep_recovered.png"), os.path.join(DST, "baseline_rep_recovered.png")),
    (os.path.join(SRC_BASELINE, "rep_diff.png"), os.path.join(DST, "baseline_rep_diff.png")),
    (os.path.join(SRC_MODEL, "rep_observed.png"), os.path.join(DST, "model_rep_observed.png")),
    (os.path.join(SRC_MODEL, "rep_recovered.png"), os.path.join(DST, "model_rep_recovered.png")),
    (os.path.join(SRC_MODEL, "rep_diff.png"), os.path.join(DST, "model_rep_diff.png")),
]

missing = []

for s, d in pairs + img_pairs:
    if os.path.exists(s):
        shutil.copy2(s, d)
        print(f"[OK] {os.path.basename(s)} -> {d}")
    else:
        missing.append(s)

print("\n[DONE] finalize deliverables finished.")
if missing:
    print("[WARN] Missing files:")
    for m in missing:
        print(" -", m)
else:
    print("[INFO] All expected files copied.")
