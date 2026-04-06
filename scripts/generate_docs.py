# scripts/generate_docs.py
import os

ROOT = r"D:\final\paper-assistant"
DOCS_DIR = os.path.join(ROOT, "deliverables", "docs")
os.makedirs(DOCS_DIR, exist_ok=True)

result_scope_content = """# Result Scope

- Sample mode figures are for demo visualization only.
- Final conclusions are based on Scenario mode statistics.
- Scenario mode uses file-level sampling ratios (20/30/40).
- Baseline and Model are compared under the same ratio and scenario.
- Current model version is integrated and runnable, but may not outperform baseline yet.
"""

readme_content = """# Channel Matrix Recovery Module - Run Guide

## 1. Environment
- Node.js >= 18
- Python >= 3.10
- Recommended Python packages:
  - numpy
  - matplotlib
  - torch

## 2. Start Service
cd /d D:\\final\\paper-assistant
npm start

## 3. Open Frontend
- URL: http://localhost:3000
- Enter the Matrix Recovery tab

## 4. Recovery Modes
- Sample:
  - Single/multi .npy demo recovery
  - Visual result + per-file batch table
- Scenario:
  - Folder-level statistical recovery
  - Outputs: n_total / n_observed / n_recovered / rmse_mean / rmse_std

## 5. Methods
- baseline
- model (LSTM)

## 6. Main Output Fields
- mode
- method
- sampling_ratio
- n_total
- n_observed
- n_recovered
- rmse_mean
- rmse_std
- infer_time_mean_sec
- infer_time_std_sec

## 7. Notes
- Use Scenario mode results as final report evidence.
- Sample mode is for visualization and demo explanation.
"""

scope_path = os.path.join(DOCS_DIR, "result_scope.md")
readme_path = os.path.join(DOCS_DIR, "README_recovery.md")

with open(scope_path, "w", encoding="utf-8") as f:
    f.write(result_scope_content)

with open(readme_path, "w", encoding="utf-8") as f:
    f.write(readme_content)

print("[DONE] Generated:")
print(" -", scope_path)
print(" -", readme_path)
