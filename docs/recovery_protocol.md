# Recovery Protocol (Frozen)

## Primary Goal
Use partial measured .npy position samples to reconstruct unmeasured positions in the whole scenario space.

## Task Modes
- sample_demo: single-file internal demo only (not final conclusion)
- scenario_main: folder-level recovery for final conclusion

## Method Set
- baseline
- lstm

## Sampling Meaning
sampling_ratio means observed position-file ratio in a scenario folder (e.g., 0.2/0.3/0.4).

## Required Output Fields
mode, method, scenario_name, sampling_ratio,
n_total, n_observed, n_recovered,
rmse_mean, rmse_std,
infer_time_mean_sec, infer_time_std_sec

## Reporting Rule
Final conclusion must use scenario_main results only.
Sample demo figures are explanatory only.
