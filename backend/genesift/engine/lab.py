"""One study from a wide table to a short list that can be defended.

1. A fifth of the samples is locked away.
2. The rest is split 20 times. In every split, all six methods rank all features on the training part only.
3. A classifier is scored on the other part with the best 1, 2, 3 ... 200 features of every method.
4. How often each feature returns gives the stability of every method.
5. The advice: a short list that is as good as the best one and returns in new samples.
6. The short list is tested: against chance, against random lists, and once on the locked samples.
"""

from __future__ import annotations

from collections.abc import Callable

import numpy as np
from scipy.stats import f as fisher

from .data import Wide
from .methods import METHODS, RANKERS, anova, best, standard, vote
from .score import adjust, balanced, classify, compare, spread, stability

SIZES = [1, 2, 3, 5, 8, 12, 20, 30, 50, 80, 120, 200]
NAMES = {**METHODS, "vote": "Consensus"}
FOLDS, REPEATS, HALVES, LONGEST, SEED = 5, 4, 50, 50, 7
Tick = Callable[[int, str], None]


def deal(y: np.ndarray, k: int, r: np.random.Generator) -> np.ndarray:
    """Stratified folds: every class is spread evenly."""
    where = np.empty(len(y), int)
    for c in np.unique(y):
        i = r.permutation(np.flatnonzero(y == c))
        where[i] = (np.arange(len(i)) + r.integers(k)) % k
    return where


def splits(y: np.ndarray, r: np.random.Generator, repeats: int = REPEATS) -> list[tuple[np.ndarray, np.ndarray]]:
    out = []
    for _ in range(repeats):
        where = deal(y, FOLDS, r)
        out += [(np.flatnonzero(where != k), np.flatnonzero(where == k)) for k in range(FOLDS)]
    return out


def rank_all(X: np.ndarray, y: np.ndarray, seed: int) -> dict[str, np.ndarray]:
    lists = {m: f(X, y, seed) for m, f in RANKERS.items()}
    return {**lists, "vote": vote(list(lists.values()), X.shape[1])}


def rank_one(method: str, X: np.ndarray, y: np.ndarray, seed: int) -> np.ndarray:
    return rank_all(X, y, seed)["vote"] if method == "vote" else RANKERS[method](X, y, seed)


def score_with(X: np.ndarray, y: np.ndarray, a: np.ndarray, b: np.ndarray, cols: np.ndarray) -> float:
    return balanced(y[b], classify(X[np.ix_(a, cols)], y[a], X[np.ix_(b, cols)]))


def run(d: Wide, tick: Tick = lambda p, t: None) -> dict:
    r = np.random.default_rng(SEED)
    tick(2, "Locking a fifth of the samples away")
    lock = deal(d.y, 5, r) == 0
    X, y, Xl, yl = d.X[~lock], d.y[~lock], d.X[lock], d.y[lock]
    p, sizes = X.shape[1], [k for k in SIZES if k <= d.X.shape[1]]
    parts = splits(y, r)
    share = np.mean([len(b) / len(a) for a, b in parts])

    lists: dict[str, list[np.ndarray]] = {m: [] for m in NAMES}
    got = np.zeros((len(NAMES), len(sizes), len(parts)))
    full = np.zeros(len(parts))
    for s, (a, b) in enumerate(parts):
        tick(4 + int(62 * s / len(parts)), f"Split {s + 1} of {len(parts)}: six methods rank {p:,} features")
        for i, (m, order) in enumerate(rank_all(X[a], y[a], s).items()):
            lists[m].append(order)
            got[i, :, s] = [score_with(X, y, a, b, order[:k]) for k in sizes]
        full[s] = balanced(y[b], classify(X[a], y[a], X[b]))

    tick(67, "Measuring stability")
    steady = {m: [_stable(lists[m], k, p) for k in sizes] for m in NAMES}
    method, at = advise(got, steady, sizes, share)
    k = sizes[at]

    tick(69, "Choosing the final features")
    orders = rank_all(X, y, SEED)
    final = orders[method][:k]
    counts, bounds = _halves(method, k, X, y, r, tick)
    tick(86, "Comparing with random lists")
    chance = _random(X, y, k, parts[:FOLDS], r)
    tick(90, "Repeating the classic mistake on shuffled labels")
    trap = _trap(X, y, parts, got, orders, sizes, r)
    tick(95, "Opening the locked samples")
    locked = _locked(X, y, Xl, yl, final, r)

    tick(97, "Writing the results")
    F = anova(X, y)
    n, c = len(y), len(d.classes)
    P = fisher.sf(F, c - 1, n - c)
    q = adjust(P)
    means = np.stack([X[y == i].mean(axis=0) for i in range(c)])
    sd = np.sqrt(np.maximum(sum(((X[y == i] - means[i]) ** 2).sum(axis=0) for i in range(c)) / (n - c), 1e-12))
    mine = NAMES_AT[method]
    return {
        "samples": len(d.y),
        "features": p,
        "classes": [[v, int((d.y == i).sum())] for i, v in enumerate(d.classes)],
        "work": n,
        "locked": len(yl),
        "splits": len(parts),
        "share": float(share),
        "notes": d.notes,
        "names": d.names,
        "high": means.argmax(axis=0).tolist(),
        "effect": _effect(means, sd, c),
        "log_p": np.round(-np.log10(np.maximum(P, 1e-300)), 2).tolist(),
        "significant": int((q < 0.05).sum()),
        "line": float(-np.log10(max(P[q < 0.05].max(), 1e-300))) if (q < 0.05).any() else None,
        "sizes": sizes,
        "methods": [
            {
                "id": m,
                "name": v,
                "score": got[i].mean(axis=1).round(4).tolist(),
                "error": [round(spread(got[i, j], share), 4) for j in range(len(sizes))],
                "stable": [[round(x, 4) for x in t] for t in steady[m]],
                "order": [int(j) for j in orders[m]],
                "runs": [[int(j) for j in o] for o in lists[m]],
            }
            for i, (m, v) in enumerate(NAMES.items())
        ],
        "full": {"score": float(full.mean()), "error": spread(full, share)},
        "advice": {"method": method, "size": k, "name": NAMES[method]},
        "final": _final(d, X, y, final, method, lists, counts, q, means),
        "proof": {
            "halves": HALVES,
            "bounds": bounds,
            "versus_full": compare(got[mine, at], full, share),
            "versus_best": _versus(got, mine, at, share),
            "pairs": _pairs(got, share, at),
            "random": chance,
            "locked": locked,
            "own": [round(float(v), 4) for v in got[mine, at]],
        },
        "trap": trap,
        "truth": None if d.truth is None else _truth(d, orders, sizes, final),
    }


NAMES_AT = {m: i for i, m in enumerate(NAMES)}


def _effect(means: np.ndarray, sd: np.ndarray, c: int) -> list[float]:
    """Two classes: signed difference in standard deviations. More: how far the highest class stands above the rest."""
    if c == 2:
        return ((means[1] - means[0]) / sd).round(3).tolist()
    top = np.sort(means, axis=0)
    return ((top[-1] - top[:-1].mean(axis=0)) / sd).round(3).tolist()


def _stable(lists: list[np.ndarray], k: int, p: int) -> tuple[float, float, float]:
    Z = np.zeros((len(lists), p), bool)
    for i, o in enumerate(lists):
        Z[i, o[:k]] = True
    return stability(Z)


def advise(got: np.ndarray, steady: dict, sizes: list[int], share: float) -> tuple[str, int]:
    """Which list should be used?

    A list is good enough if it scores within one standard error of the best one, or within 0.01. Lists of up to 50
    features are considered. Among them, those whose stability is not clearly below the most stable one stay (their
    95% ranges overlap). The shortest of these wins, and with equal length the more stable one.
    """
    mean = got.mean(axis=2)
    top = np.unravel_index(mean.argmax(), mean.shape)
    floor = mean[top] - max(spread(got[top], share), 0.01) - 1e-9
    able = [(list(NAMES)[i], j) for i, j in np.argwhere(mean >= floor) if 2 <= sizes[j] <= LONGEST]
    if not able:  # only long lists are good enough: take the best of the short ones
        short = [j for j, k in enumerate(sizes) if 2 <= k <= LONGEST]
        i, j = np.unravel_index(mean[:, short].argmax(), (len(NAMES), len(short)))
        return list(NAMES)[i], short[j]
    floor = max((steady[m][j] for m, j in able), key=lambda v: v[0])[1]
    return min((v for v in able if steady[v[0]][v[1]][2] >= floor), key=lambda v: (sizes[v[1]], -steady[v[0]][v[1]][0]))


def _halves(method: str, k: int, X: np.ndarray, y: np.ndarray, r: np.random.Generator, tick: Tick) -> tuple[np.ndarray, list]:
    """Stability selection with complementary halves (Meinshausen and Buehlmann 2010, Shah and Samworth 2013).

    The bound says how many features without any real link may be expected among those that return often enough.
    """
    p, count = X.shape[1], np.zeros(X.shape[1], int)
    for i in range(HALVES // 2):
        tick(70 + int(16 * i / (HALVES // 2)), f"Repeating the selection on half of the samples, {2 * i + 2} of {HALVES}")
        where = deal(y, 2, r)
        for h in (0, 1):
            a = np.flatnonzero(where == h)
            count[rank_one(method, X[a], y[a], i)[:k]] += 1
    bounds = [[t, round(k**2 / ((2 * t - 1) * p), 4), int((count >= t * HALVES).sum())] for t in (0.6, 0.7, 0.8, 0.9)]
    return count, bounds


def _random(X: np.ndarray, y: np.ndarray, k: int, parts: list, r: np.random.Generator, times: int = 300) -> dict:
    """What would any k features achieve? In gene data, even random lists can be good."""
    v = [
        np.mean([score_with(X, y, a, b, c) for a, b in parts])
        for c in (r.choice(X.shape[1], k, replace=False) for _ in range(times))
    ]
    return {"scores": [round(float(s), 4) for s in v], "times": times}


def _trap(
    X: np.ndarray, y: np.ndarray, parts: list, got: np.ndarray, orders: dict, sizes: list[int], r: np.random.Generator
) -> dict:
    """The classic mistake: choose the features on all samples, and cross-validate only afterwards.

    On shuffled labels nothing can be learned. The honest way finds chance, the wrong way still reports a success.
    """
    use = parts[:FOLDS]
    wrong = [round(float(np.mean([score_with(X, y, a, b, orders["ftest"][:k]) for a, b in parts])), 4) for k in sizes]
    honest, naive = [], []
    for _ in range(10):
        z = r.permutation(y)
        o = best(anova(X, z))
        naive.append([np.mean([score_with(X, z, a, b, o[:k]) for a, b in use]) for k in sizes])
        inside = [best(anova(X[a], z[a])) for a, _ in use]
        honest.append([np.mean([score_with(X, z, a, b, i[:k]) for (a, b), i in zip(use, inside)]) for k in sizes])
    return {
        "honest": got[NAMES_AT["ftest"]].mean(axis=1).round(4).tolist(),
        "wrong": wrong,
        "null_honest": np.mean(honest, axis=0).round(4).tolist(),
        "null_wrong": np.mean(naive, axis=0).round(4).tolist(),
        "chance": 1 / (int(y.max()) + 1),
    }


def _locked(X: np.ndarray, y: np.ndarray, Xl: np.ndarray, yl: np.ndarray, final: np.ndarray, r: np.random.Generator) -> dict:
    said, every = classify(X[:, final], y, Xl[:, final]), classify(X, y, Xl)
    s, n, c = balanced(yl, said), len(yl), int(y.max()) + 1
    boot = []
    for _ in range(1000):
        i = np.concatenate([r.choice(np.flatnonzero(yl == k), (yl == k).sum()) for k in range(c)])
        boot.append(balanced(yl[i], said[i]))
    luck = [balanced(r.permutation(yl), said) for _ in range(4999)]
    table = np.zeros((c, c), int)
    np.add.at(table, (yl, said), 1)
    return {
        "score": s,
        "low": float(np.quantile(boot, 0.025)),
        "high": float(np.quantile(boot, 0.975)),
        "full": balanced(yl, every),
        "p": float((1 + sum(v >= s - 1e-12 for v in luck)) / 5000),
        "right": int((said == yl).sum()),
        "samples": n,
        "table": table.tolist(),
    }


def _versus(got: np.ndarray, i: int, j: int, share: float) -> dict:
    mean = got.mean(axis=2)
    a, b = np.unravel_index(mean.argmax(), mean.shape)
    return {"method": list(NAMES)[a], "size_at": int(b), **compare(got[i, j], got[a, b], share)}


def _pairs(got: np.ndarray, share: float, at: int) -> list[list[float | None]]:
    """p-values for every pair of methods at the chosen size, corrected with Holm's method."""
    m = len(NAMES)
    raw = [(i, j, compare(got[i, at], got[j, at], share)["p"]) for i in range(m) for j in range(i)]
    out: list[list[float | None]] = [[None] * m for _ in range(m)]
    last = 0.0
    for n, (i, j, p) in enumerate(sorted(raw, key=lambda v: v[2])):
        last = max(last, min(1.0, p * (len(raw) - n)))
        out[i][j] = out[j][i] = round(last, 4)
    return out


def _final(
    d: Wide,
    X: np.ndarray,
    y: np.ndarray,
    final: np.ndarray,
    method: str,
    lists: dict,
    counts: np.ndarray,
    q: np.ndarray,
    means: np.ndarray,
) -> list[dict]:
    Z, out = standard(X), []
    k = len(final)
    for j in final:
        like = np.abs(Z.T @ Z[:, j]) / len(Z)
        like[j] = 0
        near = [int(i) for i in np.argsort(-like)[:6] if like[i] >= 0.7]
        out.append(
            {
                "at": int(j),
                "name": d.names[j],
                "runs": float(np.mean([j in o[:k] for o in lists[method]])),
                "halves": float(counts[j] / HALVES),
                "q": float(q[j]),
                "high": int(means[:, j].argmax()),
                "means": means[:, j].round(2).tolist(),
                "found_by": [m for m in METHODS if np.mean([j in o[:k] for o in lists[m]]) >= 0.5],
                "like": [[d.names[i], round(float(like[i]), 2)] for i in near],
            }
        )
    return out


def _truth(d: Wide, orders: dict, sizes: list[int], final: np.ndarray) -> dict:
    real = set(d.truth or [])
    return {
        "real": sorted(real),
        "found": {m: [len(real & set(o[:k].tolist())) for k in sizes] for m, o in orders.items()},
        "final": len(real & set(final.tolist())),
    }
