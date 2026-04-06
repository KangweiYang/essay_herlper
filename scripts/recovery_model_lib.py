import json
import random
import time
from pathlib import Path
from typing import Any, Dict, Tuple

import numpy as np
import torch
import torch.nn as nn


EPS = 1e-6


def set_seed(seed: int) -> None:
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)


def choose_device(device: str = "auto") -> torch.device:
    device = (device or "auto").lower().strip()
    if device != "auto":
        return torch.device(device)
    if torch.backends.mps.is_available():
        return torch.device("mps")
    if torch.cuda.is_available():
        return torch.device("cuda")
    return torch.device("cpu")


def sync_device(device: torch.device) -> None:
    if device.type == "cuda":
        torch.cuda.synchronize(device=device)
    elif device.type == "mps":
        torch.mps.synchronize()


def ensure_dir(path: str | Path) -> None:
    Path(path).mkdir(parents=True, exist_ok=True)


def to_db(x: np.ndarray) -> np.ndarray:
    if np.iscomplexobj(x):
        return (20.0 * np.log10(np.abs(x) + 1e-12)).astype(np.float32)
    return x.astype(np.float32)


def build_mask(shape: Tuple[int, int], ratio: float, seed: int) -> np.ndarray:
    rng = np.random.default_rng(seed)
    return (rng.random(shape) < ratio).astype(np.float32)


def baseline_fill_single(
    x_db: np.ndarray,
    ratio: float = 0.3,
    seed: int = 42,
    return_mask: bool = False,
) -> Tuple[np.ndarray, np.ndarray] | Tuple[np.ndarray, np.ndarray, np.ndarray]:
    mask = build_mask(x_db.shape, ratio, seed)
    observed = x_db * mask
    recovered = observed.copy()

    col_sum = observed.sum(axis=0)
    col_cnt = mask.sum(axis=0)
    col_mean = np.divide(col_sum, col_cnt, out=np.zeros_like(col_sum), where=col_cnt > 0)

    miss = mask == 0
    recovered[miss] = np.broadcast_to(col_mean, x_db.shape)[miss]

    if return_mask:
        return observed, recovered, mask
    return observed, recovered


def normalize(x: np.ndarray, norm_cfg: Dict[str, Any]) -> np.ndarray:
    norm_type = norm_cfg.get("type", "zscore")
    if norm_type == "zscore":
        mean = float(norm_cfg["mean"])
        std = float(norm_cfg["std"])
        return ((x - mean) / (std + EPS)).astype(np.float32)
    if norm_type == "minmax":
        vmin = float(norm_cfg["min"])
        vmax = float(norm_cfg["max"])
        return ((x - vmin) / (vmax - vmin + EPS)).astype(np.float32)
    raise ValueError(f"Unsupported norm type: {norm_type}")


def denormalize(x: np.ndarray, norm_cfg: Dict[str, Any]) -> np.ndarray:
    norm_type = norm_cfg.get("type", "zscore")
    if norm_type == "zscore":
        mean = float(norm_cfg["mean"])
        std = float(norm_cfg["std"])
        return (x * (std + EPS) + mean).astype(np.float32)
    if norm_type == "minmax":
        vmin = float(norm_cfg["min"])
        vmax = float(norm_cfg["max"])
        return (x * (vmax - vmin + EPS) + vmin).astype(np.float32)
    raise ValueError(f"Unsupported norm type: {norm_type}")


def compute_norm_stats(x: np.ndarray, norm_type: str = "zscore") -> Dict[str, float | str]:
    if norm_type == "zscore":
        return {
            "type": "zscore",
            "mean": float(np.mean(x)),
            "std": float(np.std(x) + EPS),
        }
    if norm_type == "minmax":
        return {
            "type": "minmax",
            "min": float(np.min(x)),
            "max": float(np.max(x)),
        }
    raise ValueError(f"Unsupported norm type: {norm_type}")


def make_init_fill(observed_norm: np.ndarray, mask: np.ndarray) -> np.ndarray:
    col_sum = observed_norm.sum(axis=0)
    col_cnt = mask.sum(axis=0)
    col_mean = np.divide(col_sum, col_cnt, out=np.zeros_like(col_sum), where=col_cnt > 0)
    return np.tile(col_mean[None, :], (observed_norm.shape[0], 1)).astype(np.float32)


def matrix_to_sequences(
    observed_norm: np.ndarray,
    mask: np.ndarray,
    input_mode: str,
) -> np.ndarray:
    # [T, F] -> [F, T, C]
    if input_mode == "obs_only":
        x = observed_norm[:, :, None]
    elif input_mode == "obs_mask_init":
        init_fill = make_init_fill(observed_norm, mask)
        x = np.stack([observed_norm, mask, init_fill], axis=-1)
    else:
        raise ValueError(f"Unsupported input_mode: {input_mode}")
    return np.transpose(x, (1, 0, 2)).astype(np.float32)


def matrix_target_to_sequences(x_norm: np.ndarray) -> np.ndarray:
    # [T, F] -> [F, T, 1]
    return np.transpose(x_norm[:, :, None], (1, 0, 2)).astype(np.float32)


class LSTMCurrent(nn.Module):
    def __init__(self, input_size: int = 1, hidden_size: int = 64, num_layers: int = 2, bidirectional: bool = False):
        super().__init__()
        self.lstm = nn.LSTM(
            input_size=input_size,
            hidden_size=hidden_size,
            num_layers=num_layers,
            batch_first=True,
            dropout=0.0 if num_layers < 2 else 0.1,
            bidirectional=bidirectional,
        )
        out_size = hidden_size * (2 if bidirectional else 1)
        self.head = nn.Linear(out_size, 1)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        y, _ = self.lstm(x)
        return self.head(y)


class LSTMImproved(nn.Module):
    def __init__(self, input_size: int = 3, hidden_size: int = 96, num_layers: int = 3, dropout: float = 0.2):
        super().__init__()
        self.proj = nn.Linear(input_size, hidden_size)
        self.lstm = nn.LSTM(
            input_size=hidden_size,
            hidden_size=hidden_size,
            num_layers=num_layers,
            batch_first=True,
            dropout=dropout if num_layers >= 2 else 0.0,
            bidirectional=True,
        )
        self.head = nn.Sequential(
            nn.Linear(hidden_size * 2, hidden_size),
            nn.ReLU(),
            nn.Dropout(dropout),
            nn.Linear(hidden_size, 1),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        z = torch.tanh(self.proj(x))
        y, _ = self.lstm(z)
        out = self.head(y)
        # Residual from observed channel (first feature) helps stable recovery.
        return out + x[:, :, 0:1]


class TCNBlock(nn.Module):
    def __init__(self, channels: int, dilation: int, dropout: float) -> None:
        super().__init__()
        pad = dilation
        self.conv1 = nn.Conv1d(channels, channels, kernel_size=3, padding=pad, dilation=dilation)
        self.conv2 = nn.Conv1d(channels, channels, kernel_size=3, padding=pad, dilation=dilation)
        self.act = nn.ReLU()
        self.drop = nn.Dropout(dropout)
        self.norm = nn.BatchNorm1d(channels)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        y = self.conv1(x)
        y = self.act(y)
        y = self.drop(y)
        y = self.conv2(y)
        y = self.norm(y)
        return self.act(x + y)


class TCNLite(nn.Module):
    def __init__(self, input_size: int = 3, hidden_size: int = 64, dropout: float = 0.1):
        super().__init__()
        self.in_proj = nn.Conv1d(input_size, hidden_size, kernel_size=1)
        self.blocks = nn.ModuleList(
            [
                TCNBlock(hidden_size, dilation=1, dropout=dropout),
                TCNBlock(hidden_size, dilation=2, dropout=dropout),
                TCNBlock(hidden_size, dilation=4, dropout=dropout),
            ]
        )
        self.out_proj = nn.Conv1d(hidden_size, 1, kernel_size=1)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        # x: [B, T, C] -> [B, C, T]
        z = x.transpose(1, 2)
        z = self.in_proj(z)
        for blk in self.blocks:
            z = blk(z)
        y = self.out_proj(z)
        return y.transpose(1, 2)


def build_model(config: Dict[str, Any]) -> nn.Module:
    arch = config.get("arch", "lstm_current")
    input_mode = config.get("input_mode", "obs_only")
    input_size = 1 if input_mode == "obs_only" else 3

    if arch == "lstm_current":
        return LSTMCurrent(
            input_size=input_size,
            hidden_size=int(config.get("hidden_size", 64)),
            num_layers=int(config.get("num_layers", 2)),
            bidirectional=bool(config.get("bidirectional", False)),
        )
    if arch == "lstm_improved":
        return LSTMImproved(
            input_size=input_size,
            hidden_size=int(config.get("hidden_size", 96)),
            num_layers=int(config.get("num_layers", 3)),
            dropout=float(config.get("dropout", 0.2)),
        )
    if arch == "tcn_lite":
        return TCNLite(
            input_size=input_size,
            hidden_size=int(config.get("hidden_size", 64)),
            dropout=float(config.get("dropout", 0.1)),
        )
    raise ValueError(f"Unknown arch: {arch}")


def masked_loss(
    pred: torch.Tensor,
    target: torch.Tensor,
    observed_mask_seq: torch.Tensor,
    loss_name: str = "mse",
) -> torch.Tensor:
    # All tensors are [B, T, 1], mask=1 observed.
    missing = 1.0 - observed_mask_seq
    if loss_name == "mse":
        loss_map = (pred - target) ** 2
    elif loss_name == "smooth_l1":
        loss_map = torch.nn.functional.smooth_l1_loss(pred, target, reduction="none")
    else:
        raise ValueError(f"Unsupported loss: {loss_name}")
    return (loss_map * missing).sum() / (missing.sum() + EPS)


def recover_with_model(
    x_db: np.ndarray,
    ratio: float,
    seed: int,
    model: nn.Module,
    model_cfg: Dict[str, Any],
    norm_cfg: Dict[str, Any],
    device: torch.device,
) -> Tuple[np.ndarray, np.ndarray, float]:
    observed, _, mask = baseline_fill_single(x_db, ratio=ratio, seed=seed, return_mask=True)
    observed_norm = normalize(observed, norm_cfg)
    inp_seq = matrix_to_sequences(observed_norm, mask, model_cfg.get("input_mode", "obs_only"))
    inp_t = torch.from_numpy(inp_seq).to(device)

    model.eval()
    sync_device(device)
    t0 = time.perf_counter()
    with torch.no_grad():
        pred_t = model(inp_t)  # [F, T, 1]
    sync_device(device)
    infer_time = float(time.perf_counter() - t0)

    pred_seq = pred_t.squeeze(-1).cpu().numpy()  # [F, T]
    pred_norm = np.transpose(pred_seq, (1, 0)).astype(np.float32)  # [T, F]
    pred_db = denormalize(pred_norm, norm_cfg)

    recovered = observed.copy()
    recovered[mask == 0] = pred_db[mask == 0]
    return observed.astype(np.float32), recovered.astype(np.float32), infer_time


def load_model_bundle(model_dir: str | Path, device: torch.device) -> Tuple[nn.Module, Dict[str, Any], Dict[str, Any]]:
    model_dir = Path(model_dir)
    ckpt_path = model_dir / "checkpoint.pt"
    cfg_path = model_dir / "model_config.json"
    if not ckpt_path.exists():
        raise FileNotFoundError(f"Missing checkpoint: {ckpt_path}")
    if not cfg_path.exists():
        raise FileNotFoundError(f"Missing config: {cfg_path}")

    cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
    model = build_model(cfg).to(device)
    ckpt = torch.load(ckpt_path, map_location=device)
    state_dict = ckpt["state_dict"] if isinstance(ckpt, dict) and "state_dict" in ckpt else ckpt
    model.load_state_dict(state_dict, strict=True)
    model.eval()

    norm_cfg = cfg["norm"]
    return model, cfg, norm_cfg
