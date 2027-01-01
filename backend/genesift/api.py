"""The server behind GeneSift. Studies are folders on this computer. Nothing is sent anywhere."""

from __future__ import annotations

import csv
import gzip
import io
import json
import logging
import os
import re
import secrets
import shutil
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
from pathlib import Path
from typing import Annotated

import numpy as np
from fastapi import Depends, FastAPI, File, Header, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from starlette.middleware.trustedhost import TrustedHostMiddleware

from . import __version__
from .engine.codegen import write
from .engine.data import DataError, Wide, build, describe, invent, load_genes, read
from .engine.lab import NAMES, run

log = logging.getLogger("genesift")
ROOT = Path(__file__).resolve().parents[2]
WEB, READY, DATA = ROOT / "frontend" / "dist", Path(__file__).parent / "studies", ROOT / "data"
STORE = Path(os.getenv("GENESIFT_STORAGE", ROOT / "backend" / "storage"))
MOST_MB = 400
STORE.mkdir(parents=True, exist_ok=True)

LIBRARY = {
    "tumours": {
        "name": "Five tumour types",
        "about": "Breast, colon, kidney, lung or prostate? RNA of 500 tumours",
        "source": "TCGA, through UCI, CC BY 4.0",
        "label": "tumour",
        "unit": "genes",
    },
    "prostate": {
        "name": "Aggressive prostate cancer",
        "about": "Is the Gleason score 8 or higher? RNA of 497 tumours",
        "source": "TCGA, through UCSC Xena",
        "label": "grade",
        "unit": "genes",
    },
    "invented": {
        "name": "Planted signal",
        "about": "20 of 10,000 features are real, and the right answer is known",
        "source": "Invented",
        "label": "class",
        "unit": "features",
    },
}

app = FastAPI(title="GeneSift", version=__version__)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1", "testserver"])


def own_page(x_genesift: Annotated[str | None, Header()] = None) -> None:
    """Other websites cannot send this header, so they cannot change anything here."""
    if x_genesift != "1":
        raise HTTPException(403, "This request did not come from GeneSift.")


Own = Depends(own_page)


@app.exception_handler(DataError)
def data_error(_: Request, e: DataError) -> JSONResponse:
    return JSONResponse({"detail": str(e)}, 422)


# Studies ------------------------------------------------------------------------------------------------

work = ThreadPoolExecutor(1, thread_name_prefix="study")
live: dict[str, dict] = {}
lock = threading.Lock()


def folder(sid: str) -> Path:
    f = STORE / sid
    if not re.fullmatch(r"[0-9a-f]{12}", sid) or not (f / "info.json").exists():
        raise HTTPException(404, "This study does not exist.")
    return f


def info(sid: str) -> dict:
    if sid in LIBRARY:
        return {"id": sid, "ready": True, "state": "done", **LIBRARY[sid]}
    i = json.loads((folder(sid) / "info.json").read_text(encoding="utf-8"))
    now = live.get(sid, {})
    if i["state"] == "running" and not now:
        i = {**i, "state": "failed", "step": "The server stopped during this study. Start it again."}
    return {"id": sid, "ready": False, **i, **now}


def card(sid: str) -> dict:
    i = info(sid)
    return {**i, "summary": summary(sid, stamp(sid))} if i["state"] == "done" else i


def result_file(sid: str) -> Path:
    return READY / f"{sid}.json.gz" if sid in LIBRARY else folder(sid) / "result.json.gz"


def stamp(sid: str) -> float:
    return result_file(sid).stat().st_mtime


@lru_cache(maxsize=4)
def result(sid: str, changed: float) -> dict:
    return json.loads(gzip.decompress(result_file(sid).read_bytes()))


@lru_cache(maxsize=64)
def summary(sid: str, changed: float) -> dict:
    r = result(sid, changed)
    a = r["advice"]
    m = next(m for m in r["methods"] if m["id"] == a["method"])
    j = r["sizes"].index(a["size"])
    return {
        "samples": r["samples"],
        "features": r["features"],
        "classes": [c[0] for c in r["classes"]],
        "method": a["name"],
        "size": a["size"],
        "score": m["score"][j],
        "stable": m["stable"][j][0],
        "locked": r["proof"]["locked"]["score"],
        "first": [f["name"] for f in r["final"][:6]],
        "curve": m["score"],
    }


@lru_cache(maxsize=2)
def table(sid: str) -> Wide:
    if sid == "invented":
        return invent()
    return load_genes(DATA / f"{sid}.npz") if sid in LIBRARY else load_genes(folder(sid) / "table.npz")


@app.get("/api/studies")
def studies() -> list[dict]:
    mine = sorted((f.parent for f in STORE.glob("*/info.json")), key=lambda f: -(f / "info.json").stat().st_ctime)
    return [card(s) for s in [*(f.name for f in mine), *LIBRARY]]


@app.post("/api/tables", status_code=201, dependencies=[Own])
def upload(file: Annotated[UploadFile, File()]) -> dict:
    """Read a file and list the columns that could hold the class."""
    raw = file.file.read(MOST_MB * 1024 * 1024 + 1)
    if len(raw) > MOST_MB * 1024 * 1024:
        raise HTTPException(413, f"The file is larger than {MOST_MB} MB.")
    name = Path((file.filename or "table.csv").replace("\\", "/")).name[:120]
    df = read(name, raw)
    for old in STORE.glob("wait-*.parquet"):
        if time.time() - old.stat().st_mtime > 86400:
            old.unlink(missing_ok=True)
    tid = secrets.token_hex(6)
    for c in df.select_dtypes(exclude="number"):
        df[c] = df[c].where(df[c].isna(), df[c].astype(str))
    df.to_parquet(STORE / f"wait-{tid}.parquet", index=False)
    return {"table": tid, "file": name, **describe(df)}


class New(BaseModel):
    table: Annotated[str, Field(pattern=r"^[0-9a-f]{12}$")]
    label: str
    name: Annotated[str, Field(min_length=1, max_length=80)]
    file: Annotated[str, Field(max_length=120)] = ""


@app.post("/api/studies", status_code=201, dependencies=[Own])
def start(body: New) -> dict:
    f = STORE / f"wait-{body.table}.parquet"
    if not f.exists():
        raise HTTPException(404, "Upload the file again. It is no longer here.")
    d = build(read(f.name, f.read_bytes()), body.label)  # says what is wrong before anything is kept
    sid = secrets.token_hex(6)
    (STORE / sid).mkdir()
    i = {
        "name": body.name.strip(),
        "about": body.file or "Your file",
        "source": "Your file",
        "label": body.label,
        "unit": "features",
        "state": "running",
        "notes": d.notes,
        "created": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }
    np.savez_compressed(STORE / sid / "table.npz", X=d.X, y=d.y, names=np.array(d.names), classes=np.array(d.classes))
    _write(sid, i)
    f.unlink(missing_ok=True)
    live[sid] = {"progress": 0, "step": "Waiting to start"}
    work.submit(_run, sid, i)
    return info(sid)


def _write(sid: str, i: dict) -> None:
    (STORE / sid / "info.json").write_text(json.dumps(i), encoding="utf-8")


def _run(sid: str, i: dict) -> None:
    def tick(p: int, text: str) -> None:
        if not (STORE / sid).exists():
            raise InterruptedError
        live[sid] = {"progress": p, "step": text}

    try:
        d = load_genes(STORE / sid / "table.npz")
        d.notes = i.pop("notes")
        r = run(d, tick)
        (STORE / sid / "result.json.gz").write_bytes(
            gzip.compress(json.dumps(r, separators=(",", ":"), allow_nan=False).encode(), 6)
        )
        end = {"state": "done"}
    except InterruptedError:
        live.pop(sid, None)
        return
    except DataError as e:
        end = {"state": "failed", "step": str(e)}
    except Exception:
        log.exception("Study %s failed", sid)
        end = {"state": "failed", "step": "The study stopped. The terminal window shows why."}
    with lock:
        now = json.loads((STORE / sid / "info.json").read_text(encoding="utf-8"))  # it may have a new name by now
        now.pop("notes", None)
        _write(sid, {**now, **end})
        live.pop(sid, None)


@app.get("/api/studies/{sid}")
def one(sid: str) -> dict:
    return card(sid)


@app.get("/api/studies/{sid}/result")
def whole(sid: str) -> Response:
    if info(sid)["state"] != "done":
        raise HTTPException(409, "This study is not finished.")
    return Response(
        result_file(sid).read_bytes(),
        media_type="application/json",
        headers={"Content-Encoding": "gzip", "Cache-Control": "no-cache"},
    )


class Rename(BaseModel):
    name: Annotated[str, Field(min_length=1, max_length=80)]


@app.patch("/api/studies/{sid}", dependencies=[Own])
def rename(sid: str, body: Rename) -> dict:
    if sid in LIBRARY:
        raise HTTPException(403, "The studies of the library keep their names.")
    with lock:
        f = folder(sid) / "info.json"
        f.write_text(json.dumps({**json.loads(f.read_text(encoding="utf-8")), "name": body.name.strip()}), encoding="utf-8")
    return info(sid)


@app.delete("/api/studies/{sid}", status_code=204, dependencies=[Own])
def delete(sid: str) -> None:
    if sid in LIBRARY:
        raise HTTPException(403, "The studies of the library cannot be deleted.")
    shutil.rmtree(folder(sid))
    table.cache_clear()


@app.get("/api/studies/{sid}/values")
def values(sid: str, f: Annotated[str, Query(max_length=2000)]) -> dict:
    """The measured values of some features in every sample, with the samples in the order of their class."""
    d = _table(sid)
    try:
        cols = [int(v) for v in f.split(",")]
    except ValueError as e:
        raise HTTPException(422, "Send column numbers.") from e
    if not 1 <= len(cols) <= 200 or not all(0 <= c < len(d.names) for c in cols):
        raise HTTPException(422, "Send 1 to 200 column numbers that exist.")
    order = np.argsort(d.y, kind="stable")
    return {"y": d.y[order].tolist(), "values": np.round(d.X[np.ix_(order, cols)].T.astype(float), 3).tolist()}


def _table(sid: str) -> Wide:
    info(sid)
    return table(sid)


def _pick(sid: str, method: str, size: int) -> tuple[dict, dict, list[int]]:
    i = info(sid)
    if i["state"] != "done":
        raise HTTPException(409, "This study is not finished.")
    if method not in NAMES or not 1 <= size <= 200:
        raise HTTPException(422, "This list does not exist.")
    r = result(sid, stamp(sid))
    return i, r, next(m for m in r["methods"] if m["id"] == method)["order"][:size]


@app.get("/api/studies/{sid}/list.csv")
def list_csv(sid: str, method: str, size: int) -> PlainTextResponse:
    i, r, cols = _pick(sid, method, size)
    runs = next(m for m in r["methods"] if m["id"] == method)["runs"]
    out = io.StringIO()
    w = csv.writer(out, lineterminator="\n")
    w.writerow(["rank", "feature", "returned_in_splits", "minus_log10_p", "effect", "highest_in"])
    for n, c in enumerate(cols):
        back = sum(c in o[:size] for o in runs) / len(runs)
        w.writerow([n + 1, r["names"][c], f"{back:.2f}", r["log_p"][c], r["effect"][c], r["classes"][r["high"][c]][0]])
    return PlainTextResponse(out.getvalue(), media_type="text/csv; charset=utf-8", headers=_as(f"{_slug(i['name'])}_{size}.csv"))


@app.get("/api/studies/{sid}/pipeline.py")
def pipeline(sid: str, method: str, size: int) -> PlainTextResponse:
    i, r, cols = _pick(sid, method, size)
    file = f"{_slug(i['name'])}_{size}.py"
    text = write(i["name"], i["label"], method, size, [r["names"][c] for c in cols], r["features"], file)
    return PlainTextResponse(text, media_type="text/x-python; charset=utf-8", headers=_as(file))


def _slug(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", name.lower()).strip("_")[:40] or "study"


def _as(name: str) -> dict:
    return {"Content-Disposition": f'attachment; filename="{name}"'}


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok", "version": __version__}


@app.api_route("/api/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"], include_in_schema=False)
def no_such_api(path: str) -> None:
    raise HTTPException(404, "Not found")


if WEB.exists():
    app.mount("/assets", StaticFiles(directory=WEB / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def page(path: str) -> FileResponse:
        f = (WEB / path).resolve()
        good = f.is_file() and WEB.resolve() in f.parents
        return FileResponse(f if good else WEB / "index.html", headers={} if good else {"Cache-Control": "no-cache"})
