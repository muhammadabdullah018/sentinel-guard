---
tags:
  - sentinel-guard
---

# Models

Released version: **v1**. The test sets were opened once for it. This page is written by `tools/write_results.py` from the released report. Do not edit the numbers by hand.

## Targets

| Measure | Measured on the test set (95% interval) | Target | Result | SRS |
|---|---|---|---|---|
| Accuracy, complete verdict | 90.4% (89.5% to 91.2%) | at least 80% | Met | NFR-05 |
| False alarms at the Malicious line | 9.9% (9.0% to 10.8%) | at most 10% | Met | NFR-07 |
| Recall, malicious | 92.6% (90.0% to 95.0%) | at least 75% | Met | NFR-28 |
| Calibration error, text | 0.0032 | at most 0.10 | Met | NFR-31 |
| Calibration error, links | 0.0076 | at most 0.10 | Met | NFR-31 |
| Largest recall loss from a trick | 13.1 points | at most 10 points | **Missed** | NFR-30 |
| Scan time, 95th percentile (local stand-in, 300 scans) | 1.618 s | at most 5 s | Met | NFR-01 |
| Server errors at the rate limit (300 scans in 5 minutes) | 0 | 0 | Met | NFR-02 |
| API memory, highest | 702 MB | at most 1,000 MB | Met | NFR-33 |
| New event on the Live Dashboard (50 of 50 arrived) | 90% within 1.11 s | 90% within 5 s | Met | NFR-03 |
| Audit Log page with 10,347 stored scans | 1.115 s | at most 3 s | Met | NFR-04 |
| All training and evaluation, first model to release | 2.8 hours | at most 12 hours | Met | NFR-38 |

Speed, feed, page and memory figures come from this laptop with the local stand-in database. They were **not** measured on Supabase or on a public server, as the SRS asks, so they are early figures.

**Not measured:** real Roman Urdu messages, the user test with five people (NFR-21), other browsers than Chrome (NFR-22), HTTPS on every page (NFR-10, nothing is hosted), and the API and database inside Supabase.

The test set has 9,106 messages, 1,023 of them malicious. Balanced accuracy is 91.3% and precision is 54.3%.

## Complete verdict by language

| Language | Messages | Recall (95% interval) | False alarms (95% interval) | PR-AUC |
|---|---|---|---|---|
| English | 7,152 | 96.2% (94.8% to 97.6%) | 12.3% (11.2% to 13.3%) | 0.9618 |
| Roman Urdu | 649 | 78.2% (69.1% to 86.5%) | 0.2% (0.0% to 0.5%) | 0.9278 |
| Urdu | 649 | 80.8% (72.2% to 89.0%) | 1.1% (0.3% to 2.0%) | 0.9274 |
| Arabic | 656 | 81.6% (73.0% to 90.5%) | 1.7% (0.7% to 2.9%) | 0.8949 |

## Text models on the test messages

| Model | Recall | Precision | False alarms | Accuracy | PR-AUC |
|---|---|---|---|---|---|
| Always say safe | 0.0% | – | 0.0% | 88.8% | 0.1123 |
| Naive Bayes (baseline) | 94.0% | 54.1% | 10.1% | 90.4% | 0.9191 |
| TF-IDF with logistic regression | 97.3% | 54.1% | 10.4% | 90.4% | 0.9677 |
| **TextCNN** (used) | 96.7% | 65.3% | 6.5% | 93.9% | 0.9648 |

How the model was chosen, on validation data. Best PR-AUC wins, a tie within 0.01 goes to the faster one:

| Model | Validation PR-AUC | Time, 95th percentile |
|---|---|---|
| TF-IDF with logistic regression | 0.9698 | 14.35 ms |
| Naive Bayes (baseline) | 0.9460 | 3.4 ms |
| TextCNN | 0.9719 | 11.62 ms |

## Link models on the test links

| Model | Recall | Precision | False alarms | Accuracy | PR-AUC |
|---|---|---|---|---|---|
| Always say safe | 0.0% | – | 0.0% | 52.4% | 0.4763 |
| Logistic regression (baseline) | 76.2% | 87.6% | 9.8% | 83.5% | 0.8734 |
| **XGBoost** (used) | 89.0% | 91.1% | 7.9% | 90.6% | 0.9511 |

- Newest phishing links (OpenPhish, 2026-12-28): caught 75.1% of 229. On sites never seen before: 54.8% of 115.
- To disclose: a trial run had scored 43 of these links with an earlier version before the evaluation. Nothing was changed because of it. See [[Decisions]].
- False alarms by kind of safe link: phiusiil 1.2%, commoncrawl 7.0%, safe mail 34.3%.

## Language detector

Right on 99.4% of full texts and 98.1% of pieces with 3 to 12 words. Languages we do not support were marked unsure 99.8% of the time.

## Evasion tricks

Recall on malicious messages is 92.6% without a trick, and 99.2% on the 259 that have a link.

| Trick | Changes | Recall after it | Change in points |
|---|---|---|---|
| Look-alike letters | text | 85.7% | -6.8 |
| Invisible characters | text | 92.6% | -0.0 |
| Numbers as letters | text | 86.3% | -6.3 |
| Harmless padding | text | 79.5% | -13.1 |
| Look-alike site name | link | 99.2% | -0.0 |
| @ before the real site | link | 99.2% | -0.0 |
| Number instead of a name | link | 100.0% | +0.8 |
| Extra subdomains | link | 99.6% | +0.4 |
| Link shortener | link | 100.0% | +0.8 |
| Percent codes | link | 99.2% | -0.0 |

## Real Roman Urdu messages

**Not measured.** No real messages were available for this version. They can be tested later as a new, separate test set.

## Settings

- Malicious above 0.2814, Suspicious from 0.2222, text weight 0.5, link weight 0.5.
- Text model settings: `{"embedding": 64, "filters": 100, "dropout": 0.3, "lr": 0.001, "epoch": 9}`
- Link model settings: `{"max_depth": 8, "learning_rate": 0.05, "subsample": 1.0, "colsample_bytree": 0.7, "min_child_weight": 1, "trees": 821}`
- Approval by the second team member (FR-77): pending (FR-77 c)

Related: [[Datasets]], [[Viva prep]], [[Decisions]]
