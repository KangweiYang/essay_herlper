# Model/Data Protocol (Scenario-First)

## Scope
- Main conclusion: `scenario_main` only.
- `sample_demo` is visualization only and is never used for final conclusion.
- Primary evidence file: `deliverables/final_results/Table_Baseline_vs_Model.csv`.
- Synced mirror for report workflow: `uploads/recovery_outputs/compare_v3/Table_Baseline_vs_Model.csv`.
- `result.json` is used for schema/field validation.

## Data Source
- `scenario_main`: `final_unzipped/final/Dataset_Indoor_Measurements/2_55GHz_Scenario_A_40kmh`
- Cross-scenario validation: `final_unzipped/final/Dataset_Indoor_Measurements/25_5GHz_Scenario_C_40kmh`
- File format: `.npy` channel matrix.
- Per-file raw shape: `[snapshots, subcarriers]` (complex).

## Unified Preprocessing (Train = Inference)
1. Complex to dB:
   - `x_db = 20 * log10(abs(x_complex) + 1e-12)`.
2. Normalization:
   - Config-driven (`zscore` or `minmax`) saved in `model_config.json`.
   - Training and inference always use the same stored normalization params.
3. Input feature construction:
   - `obs_only`: observed matrix only.
   - `obs_mask_init`: observed + mask + column-init fill.
4. Input shape for model:
   - Matrix `[T, F]` is converted to sequence batch `[F, T, C]` for temporal modeling.
5. Mask strategy:
   - Fixed ratios: `0.2 / 0.3 / 0.4`.
   - Deterministic seed policy (`seed`, `seed+i`) for reproducible missing masks.

## Scenario Evaluation Definition
- Mode: `scenario_main`.
- File-level missing definition:
   - `n_total`: number of files in scenario folder.
   - `n_observed`: `round(n_total * sampling_ratio)`.
   - `n_recovered = n_total - n_observed`.
- Baseline and model are evaluated under same:
   - scenario folder,
   - sampling ratio,
   - seed policy,
   - file split logic.

## Output Contract (No Frontend Protocol Change)
`result.json` keeps these fields:
- `mode, method, sampling_ratio, n_total, n_observed, n_recovered, rmse_mean, rmse_std, infer_time_mean_sec, infer_time_std_sec, images`

## Versioning Contract
- Model versions: `M_v1, M_v2, M_v3` mapped to `models/lstm_v1..v3`.
- Each version delivers:
  - `checkpoint.pt`
  - `model_config.json`
  - `change_log.md`
  - `quick_eval.json` (`scenario_main`, `ratio=0.3`)

## Reproducibility Command
```bash
cd paper-assistant
./scripts/reproduce_all.sh
```
