# High-Dimensional Feature Selection: report

## 1. Problem

A dataset has 10,000+ features and 500 samples. Apply several feature selection techniques, compare their stability and the performance of the model, and justify the final subset statistically.

| Study | Samples | Features | Classes |
|---|---|---|---|
| Five tumour types (real) | 500 | 20,243 genes | Breast 187, Colon 49, Kidney 91, Lung 88, Prostate 85 |
| Aggressive prostate cancer (real) | 497 | 20,223 genes | High 205, Low 292 |
| Planted signal (invented) | 500 | 10,000 | A 265, B 235 |

Genes that are silent in every sample were removed first, without looking at the classes.

## 2. Why p-values are not enough

In the tumour study, 19,116 of 20,243 genes (94%) are significant with a false discovery rate of 5%. In the prostate study it is 6,968, in the planted one 26. Significance says that a gene is linked to the class. It does not say that it is needed.

## 3. Protocol

1. A fifth of the samples is locked away.
2. The rest is split 20 times (5 folds, repeated 4 times). In each split, every method ranks **all** features on the training part only.
3. A ridge classifier with balanced classes is trained with the best 1, 2, 3, 5, 8, 12, 20, 30, 50, 80, 120 and 200 features, and scored on the other part. The score is balanced accuracy.
4. Stability compares the 20 lists of a method with the measure of Nogueira, Sechidis and Brown (2018).
5. Standard errors and t-tests use the correction of Nadeau and Bengio (2003), because the splits overlap.

![The mistake](screenshots/03-mistake.png)

Step 2 matters most. With shuffled labels, choosing the features before the cross-validation reports up to **93%** on the planted data, although nothing can be learned. This error was described by Ambroise and McLachlan (2002).

## 4. Techniques compared

Each cell shows balanced accuracy and stability. The recommended method is bold.

**Five tumour types**

| Method | 5 features | 12 features | 50 features | 200 features |
|---|---|---|---|---|
| ANOVA F-test | 75.5%, 0.85 | 97.9%, 0.80 | 99.7%, 0.91 | 99.8%, 0.92 |
| Kruskal-Wallis | 94.2%, 0.80 | 98.1%, 0.74 | 99.9%, 0.87 | 100.0%, 0.88 |
| mRMR | 94.4%, 0.47 | 99.0%, 0.73 | 99.4%, 0.85 | 99.7%, 0.91 |
| Ridge RFE | 98.6%, 0.62 | 99.2%, 0.70 | 99.8%, 0.62 | 99.7%, 0.58 |
| **L1 path** | 98.2%, 0.73 | 99.2%, 0.91 | 99.3%, 0.76 | 99.9%, 0.66 |
| Extra trees | 90.7%, 0.14 | 98.6%, 0.24 | 99.3%, 0.34 | 99.7%, 0.48 |
| Consensus | 93.5%, 0.66 | 99.2%, 0.77 | 99.4%, 0.76 | 99.9%, 0.83 |

All 20,243 genes: 99.9%.

**Aggressive prostate cancer**

| Method | 5 features | 12 features | 50 features | 200 features |
|---|---|---|---|---|
| ANOVA F-test | 71.3%, 0.64 | 70.8%, 0.70 | 75.7%, 0.69 | 76.8%, 0.77 |
| **Kruskal-Wallis** | 70.4%, 0.58 | 72.6%, 0.56 | 76.4%, 0.68 | 77.0%, 0.74 |
| mRMR | 74.6%, 0.13 | 76.5%, 0.27 | 77.3%, 0.53 | 78.2%, 0.67 |
| Ridge RFE | 70.7%, 0.06 | 71.5%, 0.06 | 72.3%, 0.14 | 77.0%, 0.30 |
| L1 path | 71.0%, 0.30 | 74.5%, 0.39 | 77.0%, 0.41 | 77.5%, 0.38 |
| Extra trees | 72.0%, 0.09 | 74.4%, 0.18 | 76.2%, 0.26 | 78.2%, 0.37 |
| Consensus | 70.4%, 0.33 | 73.0%, 0.41 | 76.9%, 0.56 | 75.6%, 0.60 |

All 20,223 genes: 78.8%.

**Planted signal**

| Method | 5 features | 8 features | 20 features | 200 features |
|---|---|---|---|---|
| ANOVA F-test | 63.8%, 0.61 | 66.6%, 0.61 | 72.3%, 0.66 | 71.0%, 0.49 |
| Kruskal-Wallis | 64.9%, 0.61 | 67.8%, 0.64 | 71.1%, 0.64 | 70.3%, 0.47 |
| mRMR | 67.2%, 0.29 | 67.9%, 0.27 | 72.3%, 0.38 | 71.2%, 0.47 |
| Ridge RFE | 68.2%, 0.44 | 70.7%, 0.37 | 69.8%, 0.23 | 70.1%, 0.35 |
| **L1 path** | 68.9%, 0.51 | 73.0%, 0.62 | 75.1%, 0.55 | 71.7%, 0.34 |
| Extra trees | 63.6%, 0.44 | 67.1%, 0.42 | 70.6%, 0.39 | 70.1%, 0.21 |
| Consensus | 67.1%, 0.46 | 69.3%, 0.52 | 74.1%, 0.57 | 69.8%, 0.46 |

All 10,000 features: 63.6%.

What can be seen:

- Methods with almost the same score can differ widely in stability. With 12 genes, Extra trees and the L1 path both reach about 99% on the tumours, but their stability is 0.24 and 0.91.
- mRMR avoids repetition, which helps the score of short lists and often costs stability.
- In the planted data, all features together are much worse than a short list, because noise drowns the signal.

## 5. Choosing the final subset

Lists of up to 50 features within one standard error of the best score (or within one point) count as equally good. Those whose stability is clearly lower than the best are removed. The shortest remaining list is used.

| Study | Features | Kept | Score | With all | Stability | Locked samples |
|---|---|---|---|---|---|---|
| Five tumour types | 20,243 | **12** (L1 path) | 99.2% | 99.9% | 0.91 | 99 of 100 right |
| Aggressive prostate cancer | 20,223 | **50** (Kruskal-Wallis) | 76.4% | 78.8% | 0.68 | 80 of 100 right |
| Planted signal | 10,000 | **8** (L1 path) | 73.0% | 63.6% | 0.62 | 73 of 100 right |

### Five tumour types

| # | Name | Highest in | Returned in splits | In halves | q-value | Methods that agree |
|---|---|---|---|---|---|---|
| 1 | `SFTPB` | Lung | 100% | 100% | 4e-201 | 5 of 6 |
| 2 | `HNF1B` | Kidney | 100% | 100% | 8e-211 | 6 of 6 |
| 3 | `KLK2` | Prostate | 100% | 98% | 8e-261 | 5 of 6 |
| 4 | `CDX1` | Colon | 100% | 100% | 3e-195 | 3 of 6 |
| 5 | `C17orf73` | Colon | 100% | 100% | 3e-176 | 2 of 6 |
| 6 | `TCF21` | Prostate | 100% | 100% | 2e-148 | 1 of 6 |
| 7 | `ACSM2A` | Kidney | 100% | 78% | 1e-243 | 3 of 6 |
| 8 | `SFTA3` | Lung | 90% | 76% | 4e-195 | 4 of 6 |
| 9 | `POU3F3` | Kidney | 85% | 62% | 2e-222 | 4 of 6 |
| 10 | `ACSM2B` | Kidney | 85% | 64% | 1e-240 | 3 of 6 |
| 11 | `TMEFF2` | Prostate | 95% | 82% | 5e-228 | 4 of 6 |
| 12 | `KLK3` | Prostate | 85% | 64% | 5e-258 | 5 of 6 |

| Question | Test | Answer |
|---|---|---|
| Is the short list weaker than all genes? | Corrected resampled t-test, 20 splits | −0.6 points (95% range −1.6 to +0.3), p = 0.19 |
| Does the list return? | Stability of Nogueira et al. | 0.91 (0.89 to 0.94) |
| Would half of the samples give the same? | Stability selection on 50 halves | 12 of 12 return in at least 60%. Expected false ones: at most 0.04 |
| Is it better than luck? | 300 random lists of 12 | 99.2% against 80.7% (best random list 92.6%) |
| Is each one significant? | F-test, false discovery rate 5% | 12 of 12 |
| Does it work on untouched samples? | 100 locked samples, used once | 98.8% (96.5% to 100.0%), p = 0.0002 |

![Twelve genes in every patient](screenshots/02-twelve-genes.png)

KLK2 and KLK3 are known from the prostate (KLK3 makes PSA). SFTPB and SFTA3 belong to the lung, CDX1 to the gut. The method did not know this.

### Aggressive prostate cancer

The first 15 of 50:

| # | Name | Highest in | Returned in splits | In halves | q-value | Methods that agree |
|---|---|---|---|---|---|---|
| 1 | `C15orf42` | High | 100% | 100% | 9e-19 | 5 of 6 |
| 2 | `FAM72B` | High | 100% | 92% | 2e-18 | 4 of 6 |
| 3 | `FAM72D` | High | 100% | 92% | 9e-19 | 5 of 6 |
| 4 | `PRC1` | High | 100% | 96% | 2e-18 | 4 of 6 |
| 5 | `TROAP` | High | 100% | 96% | 2e-18 | 4 of 6 |
| 6 | `IQGAP3` | High | 100% | 70% | 4e-17 | 3 of 6 |
| 7 | `KIF18B` | High | 100% | 82% | 5e-18 | 3 of 6 |
| 8 | `ABCC5` | High | 100% | 78% | 8e-15 | 4 of 6 |
| 9 | `SPAG5` | High | 100% | 86% | 2e-17 | 2 of 6 |
| 10 | `KIF23` | High | 100% | 72% | 2e-16 | 3 of 6 |
| 11 | `ESPL1` | High | 95% | 88% | 3e-17 | 2 of 6 |
| 12 | `KIFC1` | High | 100% | 62% | 1e-16 | 4 of 6 |
| 13 | `FAM72A` | High | 100% | 68% | 2e-16 | 4 of 6 |
| 14 | `ORC6L` | High | 95% | 76% | 1e-17 | 4 of 6 |
| 15 | `NUSAP1` | High | 100% | 74% | 2e-16 | 2 of 6 |

| Question | Test | Answer |
|---|---|---|
| Is the short list weaker than all genes? | Corrected resampled t-test, 20 splits | −2.4 points (95% range −7.3 to +2.6), p = 0.33 |
| Does the list return? | Stability of Nogueira et al. | 0.68 (0.65 to 0.71) |
| Would half of the samples give the same? | Stability selection on 50 halves | 19 of 50 return in at least 60%. Expected false ones: at most 0.62 |
| Is it better than luck? | 300 random lists of 50 | 77.9% against 72.9% (best random list 80.0%) |
| Is each one significant? | F-test, false discovery rate 5% | 50 of 50 |
| Does it work on untouched samples? | 100 locked samples, used once | 81.2% (73.3% to 88.2%), p = 0.0002 |

This list is weaker evidence, and the report says so: only 19 of 50 genes return in at least 60% of the halves. Random lists also do well, because the signal is spread over thousands of genes. Many chosen genes belong to cell division.

### Planted signal

| # | Name | Highest in | Returned in splits | In halves | q-value | Methods that agree |
|---|---|---|---|---|---|---|
| 1 | `F09052` | B | 100% | 84% | 3e-6 | 6 of 6 |
| 2 | `F04333` | A | 100% | 50% | 5e-4 | 6 of 6 |
| 3 | `F09464` | A | 80% | 32% | 1e-3 | 3 of 6 |
| 4 | `F03589` | A | 75% | 40% | 3e-3 | 3 of 6 |
| 5 | `F04680` | B | 40% | 24% | 1e-2 | 0 of 6 |
| 6 | `F09826` | B | 60% | 16% | 1e-2 | 1 of 6 |
| 7 | `F07173` | A | 75% | 26% | 1e-2 | 1 of 6 |
| 8 | `F09373` | B | 60% | 18% | 5e-2 | 2 of 6 |

| Question | Test | Answer |
|---|---|---|
| Is the short list weaker than all features? | Corrected resampled t-test, 20 splits | +9.4 points (95% range −0.7 to +19.6), p = 0.07 |
| Does the list return? | Stability of Nogueira et al. | 0.62 (0.55 to 0.69) |
| Would half of the samples give the same? | Stability selection on 50 halves | 1 of 8 return in at least 60%. Expected false ones: at most 0.03 |
| Is it better than luck? | 300 random lists of 8 | 70.2% against 50.7% (best random list 60.8%) |
| Is each one significant? | F-test, false discovery rate 5% | 8 of 8 |
| Does it work on untouched samples? | 100 locked samples, used once | 72.7% (63.6% to 80.9%), p = 0.0002 |

**All 8 of 8 are real.** Of the 20 real features, the 200 best of each method contain 12 to 14. The weakest ones cannot be found with 400 samples.

## 6. Limits

- Method and length were chosen with the same 20 splits, so those scores are slightly too kind. The locked samples are not affected.
- The bound on false features follows Meinshausen and Bühlmann (2010). Its assumptions cannot be checked.
- The five tumours come from five organs. Many genes simply show the organ.
- The results are not for medical use.

## 7. Repeat it

```bash
python scripts/prepare_data.py folder     # needs the public originals, see the script
python scripts/make_studies.py            # about five minutes
```
