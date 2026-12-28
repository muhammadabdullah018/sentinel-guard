---
tags:
  - sentinel-guard
---

# Pipeline

Run in this order from the project root. Each script writes to `ml/reports/`.

| Step | Script | What it does |
|---|---|---|
| 1 | `s1_manifest.py` | Records source, licence and hash of every file |
| 2 | `s2_translit.py` | Learns Urdu to Roman Urdu spelling |
| 3 | `s3_clean_split.py` | Cleans, removes duplicates, splits, checks for leaks |
| 4 | `s4_langid.py` | Language detector |
| 5 | `s5_text.py` | Naive Bayes and TF-IDF text models |
| 6 | `s6_url.py` | URL models |
| 7 | `s7_textcnn.py` | TextCNN |
| 8 | `s8_select.py` | Picks the winner by a fixed rule, calibrates, sets thresholds |
| 9 | `s9_evaluate.py` | Opens the test sets, once |
| 10 | `s10_robust.py` | Tries evasion tricks |
| 11 | `s11_release.py` | Writes the released files and their hashes |

Related: [[Datasets]], [[Models]]
