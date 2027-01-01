import io
import time

import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient

from genesift import api
from genesift.engine.data import invent

H = {"X-GeneSift": "1"}


@pytest.fixture
def web(tmp_path, monkeypatch):
    monkeypatch.setattr(api, "STORE", tmp_path)
    with TestClient(api.app, headers=H) as c:
        yield c


def test_library(web):
    s = web.get("/api/studies").json()
    assert [x["id"] for x in s] == ["tumours", "prostate", "invented"]
    for x in s:
        r = web.get(f"/api/studies/{x['id']}/result").json()
        d = api.table(x["id"])
        assert r["names"] == d.names and r["samples"] == len(d.y)  # the stored study belongs to the stored table
        assert r["final"][0]["name"] == x["summary"]["first"][0]
    assert s[0]["summary"]["size"] == 12 and s[0]["summary"]["locked"] > 0.95


def test_values_and_downloads(web):
    v = web.get("/api/studies/tumours/values?f=3,10").json()
    assert len(v["values"]) == 2 and len(v["values"][0]) == len(v["y"]) == 500 and v["y"] == sorted(v["y"])
    for bad in ("x", "-1", "999999", ",".join("1" * 201)):
        assert web.get(f"/api/studies/tumours/values?f={bad}").status_code == 422
    csv = web.get("/api/studies/tumours/list.csv?method=lasso&size=12").text
    assert csv.count("\n") == 13 and "KLK3" in csv
    compile(web.get("/api/studies/tumours/pipeline.py?method=vote&size=12").text, "x.py", "exec")
    assert web.get("/api/studies/tumours/list.csv?method=nope&size=12").status_code == 422


def test_own_study(web):
    d = invent(seed=1, n=150, p=400, real=6)
    df = pd.DataFrame(d.X, columns=d.names)
    df["status"] = np.array(["healthy", "ill"])[d.y]
    t = web.post("/api/tables", files={"file": ("../../my data.csv", io.BytesIO(df.to_csv(index=False).encode()))}).json()
    assert t["file"] == "my data.csv" and t["labels"][0]["name"] == "status" and t["samples"] == 150
    assert web.post("/api/studies", json={"table": t["table"], "label": "nope", "name": "x"}).status_code == 422
    s = web.post("/api/studies", json={"table": t["table"], "label": "status", "name": "Mine", "file": t["file"]}).json()
    assert s["state"] == "running" and web.get(f"/api/studies/{s['id']}/result").status_code == 409
    web.patch(f"/api/studies/{s['id']}", json={"name": "New name"})
    for _ in range(1200):
        now = web.get(f"/api/studies/{s['id']}").json()
        if now["state"] != "running":
            break
        time.sleep(0.1)
    assert now["state"] == "done" and now["name"] == "New name" and now["summary"]["features"] == 400
    assert web.get(f"/api/studies/{s['id']}/result").json()["classes"][0][0] == "healthy"
    assert web.get(f"/api/studies/{s['id']}/values?f=0").status_code == 200
    assert web.delete(f"/api/studies/{s['id']}").status_code == 204
    assert web.get(f"/api/studies/{s['id']}").status_code == 404


def test_doors_are_locked(web):
    assert web.delete("/api/studies/tumours").status_code == 403
    for sid in ("..", "%2e%2e", "0" * 12, "info.json"):
        assert web.get(f"/api/studies/{sid}/result").status_code == 404
    with TestClient(api.app) as other:
        assert other.delete("/api/studies/tumours").status_code == 403
        assert other.post("/api/tables", files={"file": ("a.csv", b"x")}).status_code == 403
    assert web.get("/api/health", headers={"Host": "evil.example"}).status_code == 400
