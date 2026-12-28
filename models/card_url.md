# URL model url-v1

**Model:** XGBoost on 20 features of the link's characters, trained by the team (seed 231154). The link is never opened.

**Data:** PhiUSIIL, Common Crawl page addresses, and links from legitimate training mail. OpenPhish of 2026-12-28 is used only for testing.

## Test results

| Set | Rows | Accuracy | Precision | Recall | False-positive rate | PR-AUC | Calibration error |
|---|---|---|---|---|---|---|---|
| majority class | 31258 | 0.5237 | 0.0 | 0.0 | 0.0 | 0.4763 | 0.4763 |
| logistic_regression | 31258 | 0.8354 | 0.8761 | 0.7624 | 0.0981 | 0.8734 | 0.0911 |
| xgboost | 31258 | 0.9061 | 0.9111 | 0.8898 | 0.079 | 0.9511 | 0.0076 |

## Known limits

- Common Crawl pages are assumed safe. They were not checked one by one.
- On new phishing sites never seen before, recall is much lower than on the test links. See `newest_links` in the report.
- 43 of the 229 newest links were scored by a development version before the official evaluation. No model or setting was changed because of it.
- A phishing page on a well-known website looks safe, because only the address is read.
- The target of a shortened link is unknown, because links are never opened.
