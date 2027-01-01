<div align="center">

<img src="frontend/public/logo.svg" alt="GeneSift logo" width="110">

# GeneSift

### 20,243 genes. Twelve are enough.

**Feature selection for tables with many thousand columns and a few hundred rows. Six methods, compared by score and by stability, and a short list that is backed by statistics.**

[![CI](https://github.com/muhammadsaadjadoon/GeneSift/actions/workflows/ci.yml/badge.svg)](https://github.com/muhammadsaadjadoon/GeneSift/actions/workflows/ci.yml)
![Python](https://img.shields.io/badge/Python-3.11%2B-3776AB?style=flat-square&logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-Backend-009688?style=flat-square&logo=fastapi&logoColor=white)
![scikit-learn](https://img.shields.io/badge/scikit--learn-ML-F7931E?style=flat-square&logo=scikitlearn&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=111)
![TypeScript](https://img.shields.io/badge/TypeScript-Web%20app-3178C6?style=flat-square&logo=typescript&logoColor=white)

[Quick start](#quick-start) · [Tour](#tour) · [Results](#results) · [How it works](#how-it-works) · [The mistake](#the-mistake-it-avoids) · [API](#api)

<img src="docs/screenshots/readme-feature.png" alt="GeneSift: 20,243 genes, twelve are enough" width="100%">

</div>

## Overview

Gene tables, sensor tables and text tables often have far more columns than rows. Then almost everything looks important, and a list of "best features" can change completely with the next ten patients.

GeneSift answers three questions:

1. **Which features are enough?** Six selection methods and their consensus, from 1 to 200 features.
2. **Would the same ones be chosen again?** The whole selection is repeated on other samples.
3. **Can the list be defended?** Six tests, one of them on samples that were locked away at the start.

## Quick start

**You need** [Python 3.11 or newer](https://www.python.org/downloads/) and [Node.js LTS](https://nodejs.org) (22.22 or newer).

```bash
git clone https://github.com/muhammadsaadjadoon/GeneSift.git
cd GeneSift
python run.py
```

On Windows you can also double-click `start_windows.bat`. In VS Code, press `Ctrl+Shift+B`.

The first start creates its own environment, installs the packages and builds the web app. That takes a few minutes. After that it starts in seconds at **http://localhost:8000**.

Three studies are ready to explore, and your own table takes one to three minutes.

## Tour

### The study

![All genes, the ruler for the length of the list, and the recommended genes](docs/screenshots/04-study.png)

The dots never change, only their places do. You can follow one gene from the overview to its p-value, its stability, the votes of the methods, and the patients behind it.

| Part | What it does |
|---|---|
| **Figure** | All, Signal, Stability, Agreement, Values. Press any dot to open it |
| **Ruler** | Drag to choose how many features to keep. All numbers follow |
| **List** | The chosen features, and how often each one returned |
| **Proof** | Six tests for the recommended list. Tests that fail are shown too |
| **Methods** | Score against stability for all methods |
| **Exports** | The list as CSV, a Python script that repeats the selection correctly, and a report to print |

### One gene

![KLK3 in all tumours](docs/screenshots/05-gene.png)

### The proof

![Twelve genes in every patient, and the tests next to them](docs/screenshots/06-proof.png)

### Every dot is a gene

![All 20,243 genes as coloured dots, one colour for each of the five cancers](docs/screenshots/readme-dots.png)

**Measured in 500 tumours.** GeneSift finds the few genes that tell five cancers apart, and shows why you can rely on them.

### Ask again, and the list changes

![How often each gene returned in 20 splits, against its rank by p-value](docs/screenshots/readme-stability.png)

**The score was fine every time. Only the genes were different.** Stability shows which names come back when the patients change.

### Studies

![Three ready studies: five tumour types, aggressive prostate cancer and a planted signal](docs/screenshots/readme-studies.png)

**20,243 genes become 12.** Each study shows its score, its stability, and how it did on locked samples.

### Your own table

![What are you looking for: choose the column with the class and name the study](docs/screenshots/readme-new-study.png)

**One question to start.** Choose the column with the class, name the study, and GeneSift does the rest.

<details>
<summary><b>More screens</b></summary>

| | |
|---|---|
| **Twelve genes** ![Twelve genes](docs/screenshots/02-twelve-genes.png) | **The mistake** ![The mistake](docs/screenshots/03-mistake.png) |
| **Methods** ![Methods](docs/screenshots/07-methods.png) | **Report** ![Report](docs/screenshots/08-report.png) |
| **New study** ![New study](docs/screenshots/09-new-study.png) | **Sifting** ![Sifting](docs/screenshots/10-sifting.png) |
| **Studies** ![Studies](docs/screenshots/11-studies.png) | **Dark colours** ![Dark colours](docs/screenshots/12-dark.png) |

</details>

## Results

| Study | Features | Kept | Score | With all | Stability | Locked samples |
|---|---|---|---|---|---|---|
| Five tumour types | 20,243 | **12** (L1 path) | 99.2% | 99.9% | 0.91 | 99 of 100 right |
| Aggressive prostate cancer | 20,223 | **50** (Kruskal-Wallis) | 76.4% | 78.8% | 0.68 | 80 of 100 right |
| Planted signal | 10,000 | **8** (L1 path) | 73.0% | 63.6% | 0.62 | 73 of 100 right |

Scores are balanced accuracy from 20 splits. Locked samples were used once, at the very end.

- **Five tumour types:** nobody told the computer about biology. Still, the list holds KLK2 and KLK3 (KLK3 makes PSA, the protein of the prostate blood test) and SFTPB, a protein of the lung.
- **Prostate cancer:** a hard problem. Many of the chosen genes, such as PLK1, BUB1, CENPA and NUF2, belong to cell division, which fits aggressive tumours. Random lists do quite well here too, and the app says so.
- **Planted signal:** 20 of 10,000 features are real. All 8 on the final list are among them.

Full write-up: [docs/REPORT.md](docs/REPORT.md). Data: [data/README.md](data/README.md).

## How it works

```mermaid
flowchart LR
  A[Wide table] --> L[Lock a fifth away]
  A --> S[20 splits]
  S --> M[Six methods rank all features on the training part]
  M --> C[Score with 1 to 200 features on the other part]
  M --> D[Stability of every list]
  C --> E[Short list]
  D --> E
  E --> F[Six tests]
  L --> F
```

| Method | Family | Idea |
|---|---|---|
| ANOVA F-test | Filter | Difference between the class averages |
| Kruskal-Wallis | Filter | The same with ranks, so extreme samples count less |
| mRMR | Filter | Strong, but not a repetition of what is already chosen |
| Ridge RFE | Wrapper | Train on everything, drop the weakest 30%, repeat |
| L1 path | Embedded | The order in which features enter a sparse linear model |
| Extra trees | Embedded | Importance in 400 random trees |
| Consensus | Vote | Average of the log ranks of all six |

**The advice:** lists of up to 50 features that score within one standard error of the best one (or within one point) are equally good. Among them, those whose stability is not clearly lower than the best stay. The shortest one wins.

## The mistake it avoids

If the features are chosen on **all** samples and only then cross-validated, the test samples have already had their say. We shuffled the labels of 10,000 features, so that nothing can be learned:

| | Reported score |
|---|---|
| Features chosen on all samples first | **93%** |
| Features chosen inside every split (GeneSift) | 51% |
| The truth | 50% |

## Project structure

```text
genesift/
├── run.py                     start everything with one command
├── start_windows.bat          the same, with a double-click
├── backend/
│   ├── genesift/
│   │   ├── engine/
│   │   │   ├── methods.py     six ranking methods and the vote
│   │   │   ├── score.py       classifier, stability, corrected t-test
│   │   │   ├── lab.py         one study from start to proof
│   │   │   ├── data.py        reads wide tables, invents the planted one
│   │   │   └── codegen.py     writes the Python script
│   │   ├── studies/           results of the three ready studies
│   │   └── api.py             FastAPI
│   └── tests/
├── frontend/src/
│   ├── parts/                 20,000 moving dots, charts, proof
│   ├── screens/               front page, study, new study, report
│   └── look/
├── data/                      two gene tables
├── docs/
└── scripts/                   how data and studies were made
```

## API

Interactive documentation runs at http://localhost:8000/docs.

| Method and path | Purpose |
|---|---|
| `GET /api/studies` | All studies with a summary |
| `POST /api/tables` | Upload a table, get the columns that could hold the class |
| `POST /api/studies` | Start a study |
| `GET /api/studies/{id}/result` | The whole result |
| `GET /api/studies/{id}/values?f=3,10` | Values of some features in all samples |
| `GET /api/studies/{id}/list.csv?method=lasso&size=12` | The list |
| `GET /api/studies/{id}/pipeline.py?method=lasso&size=12` | The Python script |

Requests that change something need the header `X-GeneSift: 1`.

## Develop

```bash
# Terminal 1: backend with auto reload
cd backend
python -m venv .venv
.venv\Scripts\activate            # macOS and Linux: source .venv/bin/activate
pip install -r requirements-dev.txt
uvicorn genesift.api:app --reload

# Terminal 2: web app with auto reload at http://localhost:5173
cd frontend
npm ci
npm run dev
```

## Tests

```bash
cd backend && python -m pytest     # methods, statistics, planted signal, API, scripts
cd frontend && npm test            # figures, claims, user flows
```

The tests compare the methods with scikit-learn and SciPy, plant signals and look for them, spoil the locked samples to prove that nothing looks at them, and run every generated script. GitHub Actions runs them on Windows and Linux.

## Limits

- At least 60 samples, 15 in every class, 2 to 8 classes, 50 to 30,000 numeric columns.
- The L1 path only considers the 3,000 strongest columns of the F-test, to stay fast.
- Method and length are chosen with the same splits, so their score is slightly too kind. The locked samples are not affected.
- The bound on false features rests on assumptions that cannot be checked. It is a guide.
- Genes that tell tumours apart are not the cause of the tumour. Not for medical use.

## Author

**Muhammad Saad Jadoon**, AI Engineer
[GitHub](https://github.com/muhammadsaadjadoon) · [LinkedIn](https://www.linkedin.com/in/muhammad-saad-jadoon/) · [Portfolio](https://muhammadsaadjadoon.netlify.app)

## Rights

© 2027 Muhammad Saad Jadoon. All rights reserved. This project is not open source. Gene data: TCGA Research Network, through the UCI Machine Learning Repository (S. Fiorini, CC BY 4.0) and UCSC Xena.
