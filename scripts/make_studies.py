"""Run the three ready studies and store them, so the app can show them at once. Takes about five minutes.

python scripts/make_studies.py
"""

import gzip
import json
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from genesift.engine.data import invent, load_genes  # noqa: E402
from genesift.engine.lab import run  # noqa: E402

OUT = ROOT / "backend" / "genesift" / "studies"

if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    for name, load in {
        "tumours": lambda: load_genes(ROOT / "data" / "tumours.npz"),
        "prostate": lambda: load_genes(ROOT / "data" / "prostate.npz"),
        "invented": invent,
    }.items():
        start = time.time()
        r = run(load())
        raw = json.dumps(r, separators=(",", ":"), allow_nan=False).encode()
        (OUT / f"{name}.json.gz").write_bytes(gzip.compress(raw, 9, mtime=0))
        m = next(m for m in r["methods"] if m["id"] == r["advice"]["method"])
        j = r["sizes"].index(r["advice"]["size"])
        print(
            name,
            f"{time.time() - start:.0f} s",
            r["advice"],
            m["score"][j],
            m["stable"][j],
            "locked",
            r["proof"]["locked"]["score"],
            r["proof"]["locked"]["full"],
        )
