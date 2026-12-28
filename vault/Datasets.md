---
tags:
  - sentinel-guard
---

# Datasets

Every file is listed with its hash in the dataset manifest, `ml/reports/dataset_manifest.json`. The data itself is not in the repository. Training refuses a file that is not listed or has changed.

## Text, after cleaning

Rows per split, from `ml/reports/data.json`. 1 is malicious, 0 is legitimate.

| Language | Label | Train | Validation | Test | Live sender |
|---|---|---|---|---|---|
| English | 0 | 29,679 | 6,331 | 6,361 | 867 |
| English | 1 | 3,686 | 796 | 791 | 108 |
| Urdu | 0 | 2,649 | 574 | 571 | 78 |
| Urdu | 1 | 359 | 75 | 78 | 11 |
| Roman Urdu | 0 | 2,649 | 574 | 571 | 78 |
| Roman Urdu | 1 | 358 | 75 | 78 | 11 |
| Arabic | 0 | 2,708 | 586 | 580 | 77 |
| Arabic | 1 | 362 | 74 | 76 | 10 |

> [!warning] What to admit about this data
> - Urdu and Arabic text is **machine translated** from English SMS. Roman Urdu is **converted from that Urdu** by our own transliterator. Real messages will look different.
> - For SMS, **spam is used as a stand-in for phishing**. English also has real phishing and fraud mail (Nazario, Nigerian fraud).
> - Each non-English test set has fewer than 80 malicious messages, so its results have wide error bars.
> - Bad translations were removed (one word repeated, or not translated). More spam than normal messages was lost this way.
> - Long messages with the same first 30 words share a split. Templates that differ from the first words on can still appear in two splits.

## Links, after cleaning

| Source | Label | Train | Validation | Test |
|---|---|---|---|---|
| PhiUSIIL phishing | 1 | 69,747 | 14,962 | 14,889 |
| PhiUSIIL safe homepages | 0 | 34,972 | 7,506 | 7,520 |
| Common Crawl pages | 0 | 30,935 | 6,758 | 6,725 |
| Links in legitimate training mail | 0 | 10,216 | 2,033 | 2,124 |

OpenPhish: 229 links from 2026-12-28, kept apart as the newest-attack test. 107 of them use a domain that also appears in training (mostly free website hosts), so results will be reported with and without those.

- **Labels:** in PhiUSIIL, 1 means legitimate. We invert it.
- **Shortcut found:** every safe PhiUSIIL link starts with `https://www.` and has no path. A model could learn that instead of phishing. We capped those at 50,000, added 44,418 Common Crawl pages with paths, and ignore `www.` when computing features.
- **Mirror:** UCI's server was too slow, so the PhiUSIIL file comes from a Hugging Face mirror. `ml/check_mirror.py` compares it with the official file: 235,795 rows, none missing, no label differences. The mirror only lacks repeated links. The result is in `ml/reports/mirror_check.json`.
- Common Crawl pages are assumed safe. Nobody checked them one by one.

## Transliterator

Learned from 1,035,981 Urdu and Roman Urdu sentence pairs.

- It gives the same word as the test file 90.4% of the time.
- **The corpus itself has mistakes.** For example, it writes the word for "this" as `ki` in most places, where people write `yeh`. We reject spellings that belong to a different word.
- So the 90.4% is agreement with a flawed reference, not true accuracy.

## Not used

- Mendeley Arabic: the site blocks downloads by script.
- Kaggle `malicious_phish.csv`: needs a Kaggle login.
- Spam rows from Enron, SpamAssassin, Ling and CEAS: spam is not phishing.

Related: [[Pipeline]], [[Risks]], [[Decisions]]
