---
tags:
  - sentinel-guard
---

# Datasets

Every file is listed with its hash in the dataset manifest. Training refuses a file that is not listed or has changed.

## Text, after cleaning

Rows per split. 1 is malicious, 0 is legitimate.

| Language | Label | Train | Validation | Test | Live sender |
|---|---|---|---|---|---|
| English | 0 | 29,715 | 6,362 | 6,348 | 862 |
| English | 1 | 3,688 | 795 | 788 | 110 |
| Urdu | 0 | 2,647 | 568 | 577 | 79 |
| Urdu | 1 | 361 | 75 | 78 | 9 |
| Roman Urdu | 0 | 2,647 | 568 | 577 | 79 |
| Roman Urdu | 1 | 360 | 75 | 78 | 9 |
| Arabic | 0 | 2,711 | 581 | 581 | 77 |
| Arabic | 1 | 359 | 74 | 79 | 10 |

> [!warning] What to admit about this data
> - Urdu and Arabic text is **machine translated** from English SMS. Roman Urdu is **converted from that Urdu** by our own transliterator. Real messages will look different.
> - For SMS, **spam is used as a stand-in for phishing**. English also has real phishing and fraud mail (Nazario, Nigerian fraud).
> - Each non-English test set has fewer than 80 malicious messages, so its results have wide error bars.

## Links, after cleaning

| Source | Label | Train | Validation | Test |
|---|---|---|---|---|
| PhiUSIIL phishing | 1 | 69,683 | 14,970 | 14,945 |
| PhiUSIIL safe homepages | 0 | 34,945 | 7,488 | 7,567 |
| Common Crawl pages | 0 | 30,941 | 6,755 | 6,722 |
| Links in legitimate training mail | 0 | 10,653 | 2,124 | 2,100 |

OpenPhish: 229 links from 2026-12-28, kept apart as the newest-attack test.

- **Labels:** in PhiUSIIL, 1 means legitimate. We invert it.
- **Shortcut found:** every safe PhiUSIIL link starts with `https://www.` and has no path. A model could learn that instead of phishing. We capped those at 50,000, added 44,418 Common Crawl pages with paths, and ignore `www.` when computing features.
- **Mirror:** UCI's server was too slow, so the PhiUSIIL file comes from a Hugging Face mirror. We compared 40,521 rows with the official file: none missing, no label differences.
- Common Crawl pages are assumed safe. Nobody checked them one by one.

## Transliterator

Learned from 1,035,981 Urdu and Roman Urdu sentence pairs.

- It gives the same word as the test file 90.4% of the time.
- **The corpus itself has mistakes.** For example, it writes the word for "this" as `ki` in most places, where people write `yeh`. We reject spellings that belong to a different word. On test words whose reference spelling is possible, agreement is 96.6%.
- So the 90.4% is agreement with a flawed reference, not true accuracy.

## Not used

- Mendeley Arabic: the site blocks downloads by script.
- Kaggle `malicious_phish.csv`: needs a Kaggle login.
- Spam rows from Enron, SpamAssassin, Ling and CEAS: spam is not phishing.

Related: [[Pipeline]], [[Risks]], [[Decisions]]
