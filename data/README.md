# Data

| File | What it is | Source |
|---|---|---|
| `tumours.npz` | RNA of 500 tumours: breast, colon, kidney, lung and prostate. 20,531 genes | TCGA Research Network, through the [UCI repository](https://archive.ics.uci.edu/dataset/401/gene+expression+cancer+rna+seq) (S. Fiorini, CC BY 4.0). A stratified sample of its 801 patients |
| `prostate.npz` | RNA of 497 prostate tumours, 20,530 genes. High: Gleason score 8 to 10. Low: 6 or 7 | TCGA-PRAD, through [UCSC Xena](https://xenabrowser.net/datapages/) |
| made at start | 500 invented samples with 10,000 features, 20 of them real | `invent()` in `backend/genesift/engine/data.py` |

Values are log₂(normalised count + 1), rounded to two decimals.

## The gene names

The UCI table hides the gene names behind `gene_0`, `gene_1` and so on, but says that the order is the original one. `scripts/prepare_data.py` puts the names of the original platform back and proves that they are right: all 136 prostate patients of the UCI table are found again in the original TCGA data, with the same values on 20,500 genes.

The names are those of 2012. Some genes have new names today, for example C15orf42 is now TICRR.

Not for medical use.
