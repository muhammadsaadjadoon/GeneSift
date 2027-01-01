"""A fast linear classifier, and the statistics that decide whether a difference is real."""

from __future__ import annotations

import numpy as np
from scipy.stats import t as student


def classify(A: np.ndarray, y: np.ndarray, B: np.ndarray) -> np.ndarray:
    """Ridge classifier with balanced classes. Its penalty is chosen by leave-one-out on the training samples."""
    k = int(y.max()) + 1
    w = (len(y) / (k * np.bincount(y, minlength=k)))[y].astype("float64")
    mean, sd = A.mean(axis=0), A.std(axis=0)
    sd = np.where(sd > 1e-6, sd, np.inf)
    A, B = ((A - mean) / sd).astype("float64"), ((B - mean) / sd).astype("float64")
    Y = np.where(np.eye(k, dtype=bool)[y], 1.0, -1.0)
    s = np.sqrt(w)[:, None]
    ma, my = np.average(A, axis=0, weights=w), np.average(Y, axis=0, weights=w)
    Aw, Yw = (A - ma) * s, (Y - my) * s
    if A.shape[1] > len(A):
        e, U = np.linalg.eigh(Aw @ Aw.T)
        e = np.maximum(e, 0)
    else:
        U, d, _ = np.linalg.svd(Aw, full_matrices=False)
        e = d**2
    R, best = U.T @ Yw, (np.inf, None)
    lead = s[:, 0] ** 2 / w.sum()
    for lam in np.geomspace(1e-3, 30, 8) * max(e.sum() / len(A), 1e-9):
        g = e / (e + lam)
        left = (Yw - U @ (g[:, None] * R)) / np.maximum(1 - (U**2 @ g) - lead, 1e-3)[:, None]
        loss = float((left**2).sum())
        if loss < best[0]:
            best = (loss, lam)
    dual = U @ (R / (e + best[1])[:, None]) + (Yw - U @ R) / best[1]
    return ((B - ma) @ (Aw.T @ dual) + my).argmax(axis=1)


def balanced(y: np.ndarray, said: np.ndarray) -> float:
    """Balanced accuracy: the share of right answers in each class, averaged over the classes."""
    return float(np.mean([(said[y == c] == c).mean() for c in np.unique(y)]))


def stability(Z: np.ndarray) -> tuple[float, float, float]:
    """Stability of Nogueira, Sechidis and Brown (2018) with its 95% range. Z: runs by columns, True where selected.

    1 means the same columns every time, 0 means no better than picking at random.
    """
    M, d = Z.shape
    Z = Z.astype("float64")
    p, k = Z.mean(axis=0), Z.sum(axis=1)
    mean = k.mean()
    base = (mean / d) * (1 - mean / d)
    if base == 0:
        return 1.0, 1.0, 1.0
    phi = 1 - (M / (M - 1) * p * (1 - p)).mean() / base
    each = ((Z @ p) / d - k * mean / d**2 + phi / 2 * (2 * mean * k / d**2 - k / d - mean / d + 1)) / base
    half = 1.96 * np.sqrt(4 / M**2 * ((each - each.mean()) ** 2).sum())
    return float(phi), float(max(phi - half, -1)), float(min(phi + half, 1))


def spread(v: np.ndarray, share: float) -> float:
    """Standard error of an average over repeated splits. `share` is test size over training size.

    The splits overlap, so the plain formula is far too small. This is the correction of Nadeau and Bengio (2003).
    """
    return float(np.sqrt(v.var(ddof=1, axis=-1) * (1 / v.shape[-1] + share)))


def compare(a: np.ndarray, b: np.ndarray, share: float) -> dict:
    """Corrected resampled t-test for two methods on the same splits."""
    d = a - b
    se = spread(d, share)
    mean, df = float(d.mean()), len(d) - 1
    p = 1.0 if se == 0 and mean == 0 else 0.0 if se == 0 else float(2 * student.sf(abs(mean) / se, df))
    wide = float(student.ppf(0.975, df)) * se
    return {"gain": mean, "low": mean - wide, "high": mean + wide, "p": p}


def adjust(p: np.ndarray) -> np.ndarray:
    """False discovery rate of Benjamini and Hochberg."""
    order = np.argsort(p)
    q = p[order] * len(p) / np.arange(1, len(p) + 1)
    out = np.empty(len(p))
    out[order] = np.minimum(np.minimum.accumulate(q[::-1])[::-1], 1)
    return out
