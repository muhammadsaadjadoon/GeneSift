"""Wide tables: many thousand columns, a few hundred samples."""

from __future__ import annotations

import io
import re
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
import pandas as pd

MOST_COLUMNS, MOST_SAMPLES = 30_000, 1_000
LABEL = re.compile(
    r"^(y|label|labels|class|target|group|type|status|outcome|diagnosis|disease|condition|subtype|response)$", re.I
)
EMPTY = ["", "NA", "N/A", "n/a", "NaN", "nan", "null", "NULL", "?"]


class DataError(ValueError):
    """A problem the user can fix. The message is shown as it is."""


@dataclass
class Wide:
    X: np.ndarray  # samples by features, float32
    y: np.ndarray  # class of each sample: 0, 1, ...
    names: list[str]
    classes: list[str]
    notes: list[str] = field(default_factory=list)
    truth: list[int] | None = None  # only for invented data


def read(name: str, raw: bytes) -> pd.DataFrame:
    """CSV, TSV, Excel or Parquet, one row per sample."""
    if not raw.strip():
        raise DataError("The file is empty.")
    kind = Path(name).suffix.lower()
    try:
        if kind in {".parquet", ".pq"}:
            df = pd.read_parquet(io.BytesIO(raw))
        elif kind in {".xlsx", ".xlsm"}:
            df = pd.read_excel(io.BytesIO(raw), keep_default_na=False, na_values=EMPTY)
        elif kind in {".csv", ".tsv", ".txt", ".gz", ""}:
            head = raw[:200_000].split(b"\n", 1)[0].decode("utf-8", errors="replace") if kind != ".gz" else ""
            sep = max(",;\t", key=head.count) if head else None
            zipped = "gzip" if kind == ".gz" else None
            df = pd.read_csv(
                io.BytesIO(raw),
                sep=sep,
                engine="c" if sep else "python",
                compression=zipped,
                encoding_errors="replace",
                keep_default_na=False,
                na_values=EMPTY,
                encoding="utf-8-sig",
            )
        else:
            raise DataError(f"Files of type {kind} are not supported. Use CSV, TSV, Excel or Parquet.")
    except DataError:
        raise
    except Exception as e:
        raise DataError("This file could not be read. Save it as CSV and try again.") from e
    df.columns = [str(c).strip() for c in df.columns]
    twice = df.columns[df.columns.duplicated()]
    if len(twice):
        raise DataError(f"Two columns have the same name: {twice[0]}.")
    df = df.dropna(how="all").reset_index(drop=True)
    if len(df) < 60:
        raise DataError(f"The file has {len(df)} samples. At least 60 are needed, one per row.")
    if df.shape[1] > MOST_COLUMNS + 50:
        raise DataError(f"The file has {df.shape[1]:,} columns. The limit is {MOST_COLUMNS:,}. Keep the ones that vary most.")
    return df


def describe(df: pd.DataFrame) -> dict:
    """Which columns could hold the class of a sample?"""
    out = []
    for i, c in enumerate(df.columns):
        s = df[c]
        number = pd.api.types.is_numeric_dtype(s)
        if number and not LABEL.match(c) and 50 < i < df.shape[1] - 3:
            continue  # in a wide table, labels stand at one of the two ends, or have a name that says so
        n = s.nunique()
        if 2 <= n <= 8 and s.value_counts().iloc[1] >= 15:
            count = s.value_counts().head(8)
            out.append(
                {"name": c, "classes": [[str(k), int(v)] for k, v in count.items()], "sure": bool(LABEL.match(c)) or not number}
            )
        if len(out) >= 40:
            break
    out.sort(key=lambda c: not c["sure"])
    numbers = sum(pd.api.types.is_numeric_dtype(t) for t in df.dtypes)
    return {"samples": len(df), "columns": df.shape[1], "numbers": int(numbers), "labels": out}


def build(df: pd.DataFrame, label: str) -> Wide:
    if label not in df:
        raise DataError(f"The column '{label}' is not in this file.")
    notes, before = [], len(df)
    df = df[df[label].notna()]
    count = df[label].value_counts()
    small = [str(k) for k, v in count.items() if v < 15]
    if small:
        notes.append(f"Classes with fewer than 15 samples were left out: {', '.join(small[:5])}.")
        df = df[~df[label].isin([k for k, v in count.items() if v < 15])]
    classes = sorted(df[label].unique(), key=str)
    if not 2 <= len(classes) <= 8:
        raise DataError("The label needs two to eight classes with at least 15 samples each.")
    if len(df) < 60:
        raise DataError("After cleaning, fewer than 60 samples are left.")
    if len(df) > MOST_SAMPLES:
        df = df.sample(MOST_SAMPLES, random_state=1)
        notes.append(f"A random {MOST_SAMPLES:,} samples are used.")
    if len(df) < before:
        notes.append(f"{len(df):,} of {before:,} samples are used.")
    X = df.drop(columns=label)
    text = [c for c in X if not pd.api.types.is_numeric_dtype(X[c]) or pd.api.types.is_bool_dtype(X[c])]
    if text:
        notes.append(
            f"{len(text)} column{'s' * (len(text) != 1)} without numbers {'were' if len(text) != 1 else 'was'} left out."
        )
        X = X.drop(columns=text)
    V = X.to_numpy("float32", copy=True)
    V[~np.isfinite(V)] = np.nan
    gone = np.isnan(V).mean(axis=0)
    with np.errstate(all="ignore"):
        flat = ~(np.nanstd(np.where(gone[None] == 1, 0, V), axis=0) > 1e-6)
    drop = (gone > 0.3) | flat
    if (gone > 0.3).any():
        notes.append(f"{int((gone > 0.3).sum()):,} features with more than 30% empty cells were left out.")
    if (flat & (gone <= 0.3)).any():
        notes.append(f"{int((flat & (gone <= 0.3)).sum()):,} features with a single value were left out.")
    V, names = V[:, ~drop], [c for c, d in zip(X.columns, drop) if not d]
    if V.shape[1] < 50:
        raise DataError("At least 50 features with numbers are needed. This tool is made for wide tables.")
    if np.isnan(V).any():
        notes.append(f"{np.isnan(V).mean():.1%} of the cells were empty and got the median of their feature.")
        mid = np.nanmedian(V, axis=0)
        V = np.where(np.isnan(V), mid, V)
    y = df[label].map({c: i for i, c in enumerate(classes)}).to_numpy(int)
    return Wide(V.astype("float32"), y, names, [str(c) for c in classes], notes)


def load_genes(path: Path) -> Wide:
    """The packed gene tables in data/, or the table of a user."""
    with np.load(path) as z:
        if "X" in z:
            return Wide(z["X"], z["y"], [str(n) for n in z["names"]], [str(c) for c in z["classes"]])
        X = ((z["high"].astype("uint16") << 8 | z["low"]).T / np.float32(100)).astype("float32")
        y, names = z["y"], [str(n) for n in z["names"]]
    classes = sorted(set(y.tolist()))
    flat = X.std(axis=0) < 1e-6
    notes = [f"{int(flat.sum()):,} genes were silent in every sample and were left out."] if flat.any() else []
    return Wide(X[:, ~flat], np.array([classes.index(v) for v in y]), [n for n, f in zip(names, flat) if not f], classes, notes)


def invent(seed: int = 11, n: int = 500, p: int = 10_000, real: int = 20) -> Wide:
    """500 invented samples with 10,000 features. Exactly 20 of them decide the class, from strong to weak.

    Each of the ten strongest has five followers: noisy copies that look useful, but add nothing.
    """
    r = np.random.default_rng(seed)
    X = r.normal(size=(n, p)).astype("float32")
    place = r.permutation(p)
    true = place[:real]
    strength = np.linspace(1.15, 0.35, real) * r.choice([-1, 1], real)
    for i in range(min(10, real)):
        for c in place[real + 5 * i : real + 5 * i + 5]:
            X[:, c] = 0.75 * X[:, true[i]] + np.sqrt(1 - 0.75**2) * X[:, c]
    y = (X[:, true] @ strength + r.logistic(size=n) > 0).astype(int)
    return Wide(X, y, [f"F{i:05d}" for i in range(1, p + 1)], ["A", "B"], [], sorted(int(i) for i in true))
