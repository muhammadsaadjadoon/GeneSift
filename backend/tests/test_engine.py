import io
import subprocess
import sys

import numpy as np
import pandas as pd
import pytest
from scipy.stats import false_discovery_control, kruskal
from sklearn.feature_selection import f_classif
from sklearn.metrics import balanced_accuracy_score

from genesift.api import DATA
from genesift.engine import lab
from genesift.engine.codegen import write
from genesift.engine.data import DataError, build, describe, invent, load_genes, read
from genesift.engine.methods import METHODS, RANKERS, anova, by_rank, vote
from genesift.engine.score import adjust, balanced, classify, compare, stability


@pytest.fixture(scope="module")
def small():
    """300 samples, 1,500 features, 10 of them real."""
    return invent(seed=4, n=300, p=1500, real=10)


@pytest.fixture(scope="module")
def study(small):
    return lab.run(small)


# Methods --------------------------------------------------------------------------------------------------


@pytest.mark.parametrize("classes", [2, 4])
def test_f_matches_scikit_learn(classes):
    r = np.random.default_rng(0)
    y = r.integers(0, classes, 200)
    X = (r.normal(size=(200, 60)) + y[:, None] * r.normal(0, 0.4, 60)).astype("float32")
    assert np.allclose(anova(X, y), f_classif(X.astype("float64"), y)[0], rtol=1e-3)


def test_rank_test_orders_like_scipy():
    r = np.random.default_rng(1)
    y = r.integers(0, 3, 150)
    X = (r.normal(size=(150, 40)) + y[:, None] * np.linspace(0, 1, 40)).astype("float32")
    H = [kruskal(*(X[y == c, j] for c in range(3))).statistic for j in range(40)]
    assert by_rank(X, y).tolist() == np.argsort(-np.array(H)).tolist()


@pytest.mark.parametrize("m", METHODS)
def test_every_method_finds_a_strong_signal(m):
    r = np.random.default_rng(2)
    X = r.normal(size=(200, 3000)).astype("float32")
    y = (X[:, [5, 700, 2999]].sum(axis=1) + r.normal(0, 0.5, 200) > 0).astype(int)
    order = RANKERS[m](X, y, 0)
    assert len(order) == len(set(order.tolist())) == 200
    assert {5, 700, 2999} <= set(order[:10].tolist())


def test_mrmr_avoids_copies():
    r = np.random.default_rng(3)
    X = r.normal(size=(300, 400)).astype("float32")
    y = (X[:, 0] + 0.8 * X[:, 1] + r.normal(0, 0.6, 300) > 0).astype(int)
    for c in range(10, 20):
        X[:, c] = X[:, 0] + r.normal(0, 0.1, 300)
    assert 1 not in RANKERS["ftest"](X, y)[:8]
    assert 1 in RANKERS["mrmr"](X, y)[:3]


def test_vote():
    a = [np.array([1, 2, 3]), np.array([1, 3, 2]), np.array([7, 1, 2])]
    assert vote(a, 300)[0] == 1


# Statistics ----------------------------------------------------------------------------------------------------


def test_stability_has_the_right_scale():
    r = np.random.default_rng(0)
    same = np.zeros((20, 1000), bool)
    same[:, :30] = True
    assert stability(same)[0] == 1
    luck = np.stack([np.isin(np.arange(1000), r.choice(1000, 30, replace=False)) for _ in range(20)])
    phi, low, high = stability(luck)
    assert abs(phi) < 0.03 and low < 0.02 < high + 0.02
    half = luck.copy()
    half[:, :15] = True
    assert 0.3 < stability(half)[0] < 0.7


def test_corrected_test_is_careful():
    """Two equal methods on overlapping splits: the plain t-test cries wolf, the corrected one does not."""
    r, alarms = np.random.default_rng(0), 0
    for _ in range(300):
        shared = r.normal(0, 0.02)  # the luck that all splits of one table have in common
        alarms += compare(np.full(20, 0.8), 0.8 + shared + r.normal(0, 0.03, 20), 0.25)["p"] < 0.05
    assert alarms / 300 < 0.15


def test_false_discovery_rate_matches_scipy():
    p = np.random.default_rng(0).random(500) ** 2
    assert np.allclose(adjust(p), false_discovery_control(p))


def test_classifier():
    r = np.random.default_rng(0)
    X = r.normal(size=(400, 10)).astype("float32")
    y = np.digitize(X[:, 0] + 0.1 * r.normal(size=400), [-1, 1])  # one class is large, two are small
    said = classify(X[:300], y[:300], X[300:])
    assert balanced(y[300:], said) == pytest.approx(balanced_accuracy_score(y[300:], said)) and balanced(y[300:], said) > 0.6
    wide = np.hstack([X, r.normal(size=(400, 900)).astype("float32")])
    assert classify(wide[:300], y[:300], wide[300:]).shape == (100,)


# The study -------------------------------------------------------------------------------------------------------


def test_planted_features_are_found(small, study):
    assert study["truth"]["final"] / study["advice"]["size"] >= 0.6
    assert study["proof"]["locked"]["p"] < 0.01 and study["proof"]["locked"]["low"] > 0.5
    assert max(study["proof"]["random"]["scores"]) < np.mean(study["proof"]["own"]) + 0.02


def test_the_classic_mistake_is_visible(study):
    t = study["trap"]
    assert abs(np.mean(t["null_honest"]) - 0.5) < 0.04
    assert max(t["null_wrong"]) > 0.75


def test_locked_samples_stay_locked(small):
    """Spoil the locked samples. Only the last step may notice."""
    r = np.random.default_rng(lab.SEED)
    shut = lab.deal(small.y, 5, r) == 0
    other = invent(seed=4, n=300, p=1500, real=10)
    other.X = other.X.copy()
    other.X[shut] = np.random.default_rng(9).normal(size=other.X[shut].shape)
    a, b = lab.run(small), lab.run(other)
    assert a["methods"] == b["methods"] and a["final"] == b["final"] and a["trap"] == b["trap"]
    assert a["proof"]["locked"] != b["proof"]["locked"]


def test_nothing_is_found_in_noise():
    d = invent(seed=5, n=200, p=2000)
    d.y, d.truth = np.random.default_rng(0).permutation(d.y), None
    r = lab.run(d)
    best = max(max(m["score"]) for m in r["methods"])
    assert best < 0.6 and r["proof"]["locked"]["p"] > 0.02 and r["proof"]["bounds"][1][2] <= 2


def test_numbers_fit_together(study):
    assert len(study["final"]) == study["advice"]["size"] and len(study["names"]) == study["features"] == len(study["log_p"])
    m = next(m for m in study["methods"] if m["id"] == study["advice"]["method"])
    assert [f["at"] for f in study["final"]] == m["order"][: study["advice"]["size"]]
    assert np.mean(study["proof"]["own"]) == pytest.approx(m["score"][study["sizes"].index(study["advice"]["size"])], abs=1e-3)
    assert sum(map(sum, study["proof"]["locked"]["table"])) == study["locked"]


def test_gene_tables():
    d = load_genes(DATA / "tumours.npz")
    assert d.X.shape == (500, 20243) and len(d.classes) == 5
    high = {
        g: d.classes[int(np.argmax([d.X[d.y == c, d.names.index(g)].mean() for c in range(5)]))]
        for g in ("KLK3", "SFTPB", "CDX1", "GATA3")
    }
    assert high == {"KLK3": "Prostate", "SFTPB": "Lung", "CDX1": "Colon", "GATA3": "Breast"}  # textbook markers


# Files ------------------------------------------------------------------------------------------------------------


def wide(n=120, p=300):
    r = np.random.default_rng(0)
    df = pd.DataFrame(r.normal(size=(n, p)), columns=[f"g{i}" for i in range(p)])
    df.insert(0, "sample", [f"S{i}" for i in range(n)])
    df["group"] = np.where(df.g3 + df.g7 > 0, "sick", "well")
    return df


def test_messy_file():
    df = wide()
    df.loc[3:8, "g1"] = np.nan
    df.loc[:80, "g2"] = np.nan
    df["flat"] = 1.0
    df.loc[0:3, "group"] = ["rare", "rare", None, "rare"]
    t = read("x.csv", df.to_csv(index=False, sep=";").encode())
    assert describe(t)["labels"][0]["name"] == "group"
    d = build(t, "group")
    assert d.classes == ["sick", "well"] and d.X.shape == (116, 299) and np.isfinite(d.X).all()
    assert len(d.notes) == 6, d.notes


@pytest.mark.parametrize("raw", [b"", b"a,b\n1,2\n", b"\x00\x01\x02"])
def test_bad_files(raw):
    with pytest.raises(DataError):
        read("x.csv", raw)


@pytest.mark.parametrize("method", [*METHODS, "vote"])
def test_script_runs(method, tmp_path):
    df = wide()
    df.to_csv(tmp_path / "t.csv", index=False)
    (tmp_path / "s.py").write_text(write("My study", "group", method, 5, ["g3", "g7"], 300, "s.py"), encoding="utf-8")
    out = subprocess.run([sys.executable, "s.py", "t.csv"], cwd=tmp_path, capture_output=True, text=True, check=False)
    assert out.returncode == 0, out.stderr
    assert float(out.stdout.split(": ")[1].split()[0]) > 0.7 and (tmp_path / "final_model.joblib").exists()


def test_excel():
    b = io.BytesIO()
    wide(80, 60).to_excel(b, index=False)
    assert build(read("a.xlsx", b.getvalue()), "group").X.shape == (80, 60)
