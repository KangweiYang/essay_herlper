#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
WORKSPACE_DIR="$(cd "${ROOT_DIR}/.." && pwd)"

if [ -f "${WORKSPACE_DIR}/.venv312/bin/activate" ]; then
  # shellcheck disable=SC1091
  source "${WORKSPACE_DIR}/.venv312/bin/activate"
fi

cd "${ROOT_DIR}"

python scripts/train_model_variants.py --seed 42 --device cpu --train_epochs 6 --ablation_epochs 2
python scripts/evaluate_compare_models.py --seed 42 --device cpu

echo "Done. Check deliverables/final_results/ and models/lstm_v*/"
