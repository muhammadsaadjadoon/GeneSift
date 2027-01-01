"""Six ways to rank features, each from a different family, and a vote of all six.

Every function gets training samples only and returns the best `top` columns, best first. Everything is written for
many more columns than rows, so nothing here ever builds a columns-by-columns matrix.
"""

from __future__ import annotations

import warnings

import numpy as np
from scipy.stats import rankdata
from sklearn.ensemble import ExtraTreesClassifier
from sklearn.svm import LinearSVC

TOP = 200
METHODS = {
    "ftest": "ANOVA F-test",
    "rank": "Kruskal-Wallis",
    "mrmr": "mRMR",
    "rfe": "Ridge RFE",
    "lasso": "L1 path",
    "forest": "Extra trees",
}


def best(score: np.ndarray, top: int = TOP) -> np.ndarray:
    score = np.nan_to_num(score, nan=-np.inf)
    top = min(top, len(score))
    i = np.argpartition(-score, top - 1)[:top]
    return i[np.argsort(-score[i], kind="stable")]


def anova(X: np.ndarray, y: np.ndarray) -> np.ndarray:
    """F of a one-way analysis of variance for every column. With two classes this is the square of Student's t."""
    n, k = len(y), int(y.max()) + 1
    size = np.bincount(y, minlength=k).astype("float64")
    Y = np.eye(k, dtype=X.dtype)[y]
    means = (Y.T @ X) / size[:, None]
    grand = X.mean(axis=0, dtype="float64")
    between = (size[:, None] * (means - grand) ** 2).sum(axis=0)
    total = ((X - grand.astype(X.dtype)) ** 2).sum(axis=0, dtype="float64")
    within = np.maximum(total - between, 1e-9 * np.maximum(total, 1e-12))
    return np.where(total > 1e-9 * n, (between / (k - 1)) / (within / (n - k)), 0.0)


def by_ftest(X: np.ndarray, y: np.ndarray, seed: int = 0) -> np.ndarray:
    return best(anova(X, y))


def by_rank(X: np.ndarray, y: np.ndarray, seed: int = 0) -> np.ndarray:
    """Kruskal-Wallis: the same question, asked about ranks. Single extreme samples lose their power."""
    return best(anova(rankdata(X, axis=0).astype("float32"), y))


def by_mrmr(X: np.ndarray, y: np.ndarray, seed: int = 0, pool: int = 1500) -> np.ndarray:
    """Minimum redundancy, maximum relevance: a strong column counts less if it repeats what was already chosen."""
    F = anova(X, y)
    c = best(F, pool)
    Z = standard(X[:, c])
    gain, chosen, seen = F[c], [0], np.zeros(len(c))
    left = np.ones(len(c), bool)
    left[0] = False
    for step in range(1, min(TOP, len(c))):
        seen += np.abs(Z.T @ Z[:, chosen[-1]]) / len(Z)
        value = np.where(left, gain / np.maximum(seen / step, 0.01), -np.inf)
        j = int(value.argmax())
        chosen.append(j)
        left[j] = False
    return c[chosen]


def by_rfe(X: np.ndarray, y: np.ndarray, seed: int = 0) -> np.ndarray:
    """Recursive feature elimination with a ridge classifier. The weakest 30% leave in every round."""
    Z, Y = standard(X), _targets(y)
    keep, order = np.flatnonzero(X.std(axis=0) > 1e-6), []
    while len(keep) > 1:
        A = Z[:, keep]
        G = A @ A.T
        G[np.diag_indices_from(G)] += np.trace(G) / len(G)
        w = A.T @ np.linalg.solve(G, Y)
        weakest = np.argsort((w**2).sum(axis=1), kind="stable")
        drop = max(1, int(len(keep) * 0.3)) if len(keep) > 12 else 1
        order.append(keep[weakest[:drop]])
        keep = np.delete(keep, weakest[:drop])
    return np.concatenate([*order, keep])[::-1][:TOP]


def by_lasso(X: np.ndarray, y: np.ndarray, seed: int = 0, pool: int = 3000) -> np.ndarray:
    """Columns in the order in which they enter a sparse linear model while its penalty is relaxed.

    Only the 3,000 strongest columns of the F-test may enter, which is known as sure independence screening.
    """
    F = anova(X, y)
    c = best(F, pool)
    X, F = X[:, c], F[c]
    Z = standard(X)
    first, size = np.full(Z.shape[1], 99), np.zeros(Z.shape[1])
    for step, C in enumerate((0.003, 0.006, 0.012, 0.03, 0.1)):
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            m = LinearSVC(penalty="l1", dual=False, C=C, class_weight="balanced", max_iter=150, tol=0.01, random_state=seed)
            w = np.abs(m.fit(Z, y).coef_).max(axis=0)
        new = (w > 0) & (first == 99)
        first[new], size[new] = step, w[new]
        if (first < 99).sum() >= TOP:
            break
    # Columns that never enter follow in the order of the F-test.
    return c[best(-first + np.where(first < 99, size / (size.max() + 1e-9), F / (F.max() + 1e-9)) * 0.999)]


def by_forest(X: np.ndarray, y: np.ndarray, seed: int = 0) -> np.ndarray:
    """Extremely randomised trees: the only method here that also sees features that work in combination."""
    m = ExtraTreesClassifier(400, max_features="sqrt", min_samples_leaf=2, class_weight="balanced", n_jobs=-1, random_state=seed)
    return best(m.fit(X, y).feature_importances_)


RANKERS = dict(zip(METHODS, (by_ftest, by_rank, by_mrmr, by_rfe, by_lasso, by_forest)))


def vote(lists: list[np.ndarray], p: int) -> np.ndarray:
    """Consensus: the average of log ranks. A column that a method did not list gets twice the last rank there."""
    place = np.full((len(lists), p), np.log(2.0 * TOP))
    for i, v in enumerate(lists):
        place[i, v] = np.log(1.0 + np.arange(len(v)))
    return best(-place.mean(axis=0))


def standard(X: np.ndarray) -> np.ndarray:
    sd = X.std(axis=0)
    return (X - X.mean(axis=0)) / np.where(sd > 1e-6, sd, np.inf)


def _targets(y: np.ndarray) -> np.ndarray:
    """One column per class, centred, and every class with the same weight."""
    Y = np.eye(int(y.max()) + 1, dtype="float32")[y]
    return (Y - Y.mean(axis=0)) / np.sqrt(Y.mean(axis=0))
