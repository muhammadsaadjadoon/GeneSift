"""Create the two gene tables in data/ from the public originals.

python scripts/prepare_data.py folder

The folder needs four files:
  TCGA-PANCAN-HiSeq-801x20531/data.csv and labels.csv   https://archive.ics.uci.edu/dataset/401 (CC BY 4.0)
  HiSeqV2.gz and PRAD_clinicalMatrix                     https://tcga.xenahubs.net, TCGA.PRAD.sampleMap
  ids.csv   the gene list of the original platform (UNC RSEM, 20,531 lines, "symbol|number"), from any TCGA RNASeqV2 file

The UCI table hides the gene names behind gene_0, gene_1 and so on, but keeps the original order. check_names() proves
that the names are right: every prostate patient of the UCI table must be found in the original with the same values.
"""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import pandas as pd

OUT = Path(__file__).resolve().parents[1] / "data"
TISSUE = {"BRCA": "Breast", "KIRC": "Kidney", "LUAD": "Lung", "PRAD": "Prostate", "COAD": "Colon"}


def names(ids: list[str]) -> list[str]:
    """The symbol, or the number where a gene has no symbol of its own."""
    symbol = [i.split("|")[0] for i in ids]
    twice = {s for s in symbol if symbol.count(s) > 1}
    return [f"LOC{i.split('|')[1]}" if s in twice else s for s, i in zip(symbol, ids)]


def check_names(x: np.ndarray, genes: list[str], original: pd.DataFrame) -> None:
    both = [i for i, g in enumerate(genes) if g in original.index]
    there = original.loc[[genes[i] for i in both]].to_numpy("float32").T
    for row in x[:, both]:
        near = np.abs(there - row).max(axis=1).min()
        if near > 0.001:
            raise SystemExit("A patient was not found with these gene names.")
    print(f"Gene names confirmed: {len(x)} patients found again, compared on {len(both):,} genes")


def save(name: str, x: np.ndarray, y: list[str], genes: list[str]) -> None:
    """Two decimals are enough for log2 values. Stored gene by gene, which packs best."""
    small = np.round(x * 100).astype("uint16").T
    np.savez_compressed(
        OUT / f"{name}.npz",
        high=(small >> 8).astype("uint8"),
        low=(small & 255).astype("uint8"),
        y=np.array(y),
        names=np.array(genes),
    )
    print(name, x.shape, pd.Series(y).value_counts().to_dict(), f"{(OUT / f'{name}.npz').stat().st_size / 1e6:.1f} MB")


def main() -> None:
    src = Path(sys.argv[1])
    OUT.mkdir(exist_ok=True)
    folder = src / "TCGA-PANCAN-HiSeq-801x20531"
    x = pd.read_csv(folder / "data.csv", index_col=0).to_numpy("float32")
    y = pd.read_csv(folder / "labels.csv", index_col=0).iloc[:, 0]
    genes = names(pd.read_csv(src / "ids.csv").iloc[:, 0].tolist())
    original = pd.read_csv(src / "HiSeqV2.gz", sep="\t", index_col=0)
    check_names(x[(y == "PRAD").to_numpy()], genes, original)
    # 500 patients, with the shares of the full table
    keep = y.groupby(y, group_keys=False).sample(frac=500 / len(y), random_state=7).index
    rest = y.drop(keep).sample(500 - len(keep), random_state=7).index if len(keep) < 500 else []
    at = np.sort(y.index.get_indexer([*keep, *rest]))[:500]
    save("tumours", x[at], [TISSUE[v] for v in y.iloc[at]], genes)

    clinic = pd.read_csv(src / "PRAD_clinicalMatrix", sep="\t", index_col=0)
    grade = clinic.gleason_score.reindex(original.columns)
    use = grade.notna() & original.columns.str.endswith("-01")
    save(
        "prostate",
        original.loc[:, use].to_numpy("float32").T,
        ["High" if g >= 8 else "Low" for g in grade[use]],
        list(original.index),
    )


if __name__ == "__main__":
    main()
