# Essay Helper

Runnable release of the paper assistant and wireless channel matrix recovery project.

## What is included

- Static frontend in `frontend/`
- Node.js backend in `src/`
- Python recovery scripts in `scripts/`
- Pretrained recovery models in `models/`

## What is not included

- Raw datasets
- Uploaded user files
- Generated outputs
- Local logs
- API secrets

## Requirements

- Node.js `>= 18`
- Python `>= 3.10`
- `pip`

## Quick Start

### 1. Install Node dependencies

```bash
npm install
```

### 2. Install Python dependencies

```bash
python -m pip install -r requirements.txt
```

If `torch` install fails on your platform, install PyTorch first from the official guide and then rerun the command above.

### 3. Optional: enable paper analysis endpoints

Copy `.env.example` to `.env` and set your Gemini API key.

```bash
cp .env.example .env
```

Without `GEMINI_API_KEY`, the paper analysis endpoints will be unavailable, but the matrix recovery module will still run.

### 4. Start the server

```bash
npm start
```

Open:

- Frontend: [http://localhost:3000](http://localhost:3000)
- Health: [http://localhost:3000/api/health](http://localhost:3000/api/health)

## Matrix Recovery CLI

### Sample mode with pretrained model

```bash
python scripts/run_recovery.py \
  --mode sample \
  --method model \
  --ratio 0.3 \
  --input_file /path/to/sample.npy \
  --out_dir ./tmp/sample_run \
  --model_dir models/lstm
```

### Scenario mode with baseline

```bash
python scripts/run_recovery.py \
  --mode scenario \
  --method baseline \
  --ratio 0.3 \
  --input_dir /path/to/scenario_folder \
  --out_dir ./tmp/scenario_run
```

### Recovery output fields

- `mode`
- `method`
- `sampling_ratio`
- `n_total`
- `n_observed`
- `n_recovered`
- `rmse_mean`
- `rmse_std`
- `infer_time_mean_sec`
- `infer_time_std_sec`
- `images`

## Web Recovery

In the frontend:

1. Open the `Matrix Recovery` tab.
2. Upload one or more `.npy` files, or select a folder.
3. Choose:
   - `Mode`: `sample` or `scenario`
   - `Sampling`: `20%`, `30%`, or `40%`
   - `Method`: `baseline` or `model`
4. Click `Run Recovery`.

## Notes

- The default model path for the backend is `models/lstm`.
- The release keeps pretrained `lstm`, `lstm_v1`, `lstm_v2`, and `lstm_v3`.
- Training and evaluation scripts are included, but you must provide your own dataset paths.
