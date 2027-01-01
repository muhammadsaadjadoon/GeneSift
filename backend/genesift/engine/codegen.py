"""The chosen list as a Python script: the selection happens inside every split, as it must."""

from __future__ import annotations

import inspect
from pprint import pformat

from . import methods

HEAD = '''"""{name}: {size} of {total:,} features, chosen by {method} with GeneSift.

python {file} your_table.csv

The table needs one row per sample, the column {label!r} with the class, and the same feature names.
The script first repeats the whole selection inside a cross-validation, which gives an honest score for the recipe.
Then it trains the final model on the {size} features below and saves it.
"""

import sys
import warnings

import joblib
import numpy as np
import pandas as pd
from scipy.stats import rankdata
from sklearn.base import BaseEstimator, TransformerMixin
from sklearn.ensemble import ExtraTreesClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import RepeatedStratifiedKFold, cross_val_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.svm import LinearSVC

LABEL = {label!r}
FEATURES = {features}

# The ranking method, exactly as in the app ------------------------------------------------------------

TOP = {top}


'''

TAIL = '''
class Select(TransformerMixin, BaseEstimator):
    """Keeps the best columns. Inside a pipeline it only ever sees the training samples."""

    def __init__(self, size={size}):
        self.size = size

    def fit(self, X, y):
        X, y = np.asarray(X, dtype="float32"), np.unique(y, return_inverse=True)[1]
        self.columns_ = {call}[: self.size]
        return self

    def transform(self, X):
        return np.asarray(X)[:, self.columns_]


def classifier():
    return make_pipeline(StandardScaler(), LogisticRegression(C=0.1, class_weight="balanced", max_iter=2000))


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    name = sys.argv[1]
    table = pd.read_parquet(name) if name.endswith(".parquet") else pd.read_csv(name)
    table = table[table[LABEL].notna()]
    y = table[LABEL].astype(str)
    X = table.drop(columns=LABEL).select_dtypes("number")
    X = X.fillna(X.median())
    X = X.loc[:, X.std() > 1e-6]

    recipe = make_pipeline(Select(), *[step for _, step in classifier().steps])
    cv = RepeatedStratifiedKFold(n_splits=5, n_repeats=2, random_state=1)
    honest = cross_val_score(recipe, X.to_numpy("float32"), y, cv=cv, scoring="balanced_accuracy")
    print(f"Selection inside every split: {{honest.mean():.3f}} balanced accuracy (spread {{honest.std():.3f}})")

    model = classifier().fit(X[FEATURES], y)
    joblib.dump({{"model": model, "features": FEATURES}}, "final_model.joblib")
    print(f"Saved final_model.joblib with {{len(FEATURES)}} features")
'''


def write(name: str, label: str, method: str, size: int, features: list[str], total: int, file: str) -> str:
    use = list(methods.RANKERS.values()) if method == "vote" else [methods.RANKERS[method]]
    parts = [methods.best, methods.anova, methods.standard, methods._targets, *use]
    if method == "vote":
        parts.append(methods.vote)
        call = "vote([" + ", ".join(f"{f.__name__}(X, y)" for f in use) + "], X.shape[1])"
    else:
        call = f"{use[0].__name__}(X, y)"
    title = "Consensus of six methods" if method == "vote" else methods.METHODS[method]
    head = HEAD.format(
        name=name.replace('"', "'"),
        size=size,
        total=total,
        method=title,
        file=file,
        label=label,
        features=pformat(features, width=100, compact=True),
        top=methods.TOP,
    )
    return head + "\n\n".join(inspect.getsource(f) for f in parts) + "\n" + TAIL.format(size=size, call=call)
