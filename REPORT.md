# Project report

Sentinel-Guard, 2026-12-28, evening. Written in plain words for Abdullah and Hammas.

## 1. The short answer

| Question | Answer |
|---|---|
| Do we have datasets? | **Yes.** They are downloaded in `ml/data/raw` on Abdullah's laptop |
| Are they cleaned? | **Yes.** The cleaned files are in `ml/data/clean` |
| Are the models trained? | **Yes.** Three models, trained on this laptop, released as `v1` |
| Are they tested? | **Yes, once,** on 9,106 messages the models had never seen |
| How accurate is it? | 90.4% correct. It catches 92.6% of scams |
| Main weakness? | Precision, 54.3%: almost half of its "Malicious" answers in the test were wrong |
| Can that be improved? | **Yes, without new training.** See section 6 |
| How much is done? | 61 of the 63 tasks in our build plan, 97% |

The 97% counts the tasks in `PHASE.md`. It does not include the later SRS work: public hosting, tests with real users, and automatic checks on GitHub.

## 2. How the system works, step by step

1. Someone pastes a message in the dashboard, or selects text in Chrome.
2. The API checks the request: size, format, key and speed limit. Bad requests stop here.
3. The text is cleaned: hidden characters are removed and look-alike letters are handled.
4. Three models work on it:
   - the **language detector** says English, Urdu, Roman Urdu, Arabic or other,
   - the **text model** (TextCNN, a small neural network) scores the wording from 0 to 1,
   - the **link model** (XGBoost) scores the characters of each link from 0 to 1. The link is never opened.
5. The two scores are combined. In `v1`, each counts for half. Without a link, only the text counts.
6. The result becomes a verdict: above 0.2814 is **Malicious**, from 0.2222 is **Suspicious**, below is **Safe**.
7. The scan is saved in the database, appears on the Live Dashboard, and can be found in the Audit Log.

If a model fails, the app gives an error. It never says "Safe" because something broke.

## 3. The data: what we have and how it was cleaned

You do not need to find or clean anything for `v1`. This is what was done.

### Messages

| Source | What it is | Rows at the start | Rows kept |
|---|---|---|---|
| SMS Spam Multilingual | Scam and normal SMS in 4 languages | 22,288 | 18,419 |
| Nazario | Real phishing emails | 1,565 | 1,481 |
| Nigerian Fraud | Real fraud emails | 3,332 | 3,259 |
| Enron, SpamAssassin, Ling, CEAS | Normal emails | 77,589 | 38,722 |

### Links

| Source | What it is | Kept |
|---|---|---|
| PhiUSIIL | Phishing links and safe homepages | 149,596 |
| Common Crawl | Ordinary web pages | 44,418 |
| Links in normal emails | Safe links | 14,373 |
| OpenPhish | The newest phishing links, for testing only | 229 |

Two more datasets were used for languages: one with Urdu and Roman Urdu sentence pairs, and one for language detection.

### Cleaning steps

`ml/s3_clean_split.py` does all of this in about 7 minutes:

1. Remove spam emails from the mail sets, because advertising is not phishing (37,994 rows).
2. Remove empty, broken and badly translated messages.
3. Remove exact copies.
4. Remove words that give away the source, such as "enron", so the model cannot cheat.
5. Write Urdu messages in Roman Urdu with spelling rules we learned ourselves.
6. Turn the PhiUSIIL labels around, because there 1 means safe.
7. Split into 70% training, 15% validation and 15% test, after setting 2% aside for the live sender.
8. Keep copies and translations of one message in the same part. The script stops if any message is shared. It found none.

**Weak point to admit:** the Urdu and Arabic text is machine translated, and the Roman Urdu is converted from it. No real Roman Urdu messages were collected yet.

## 4. The training: what was trained

| Model | Compared with | Score that decided (validation PR-AUC, 1.0 is perfect) |
|---|---|---|
| **TextCNN**, chosen for text | Logistic regression 0.9698, Naive Bayes 0.9460 | **0.9719** |
| **XGBoost**, chosen for links | Logistic regression 0.8545 | **0.9573** |
| **Language detector** | None | 99.1% (F1 score) |

- Training means the model studies the training part and corrects itself.
- Validation is used to compare models and set limits.
- The test part is opened once, at the end. That is why the result can be trusted.

To repeat it yourself, see `WORKFLOW.md`, section 9. The short form, without the neural network, took 38 minutes on this laptop. The neural network took 1 hour 49 minutes more, so everything takes about 2 and a half hours.

The short form was run from the raw files on 2026-12-28. Naive Bayes and both link models gave exactly the released scores. The TF-IDF model gave 0.9720 instead of 0.9698. The cause was not traced; the training code was changed after the released TF-IDF model was made. The released models were not touched.

## 5. The results

### What the numbers mean

| Measure | Plain meaning | `v1` on the test |
|---|---|---|
| Accuracy | Out of 100 messages, how many answers are right | 90.4% |
| Recall | Out of 100 scams, how many are caught | 92.6% |
| False alarms | Out of 100 safe messages, how many are called Malicious | 9.9% |
| **Precision** | Out of 100 "Malicious" answers, how many are really scams | **54.3%** |

In numbers: 1,023 scams, of which 947 were caught and 76 missed. 8,083 safe messages, of which 798 were wrongly called Malicious.

### By language

| Language | Scams caught | False alarms |
|---|---|---|
| English | 96.2% | 12.3% |
| Arabic | 81.6% | 1.7% |
| Urdu | 80.8% | 1.1% |
| Roman Urdu | 78.2% | 0.2% |

### Targets

11 of the 12 targets we measured are met. The missed one: when a scammer adds a lot of harmless text, the system catches 13.1 points fewer scams. The limit is 10. Speed was measured on the local database.

## 6. How to make precision and accuracy better

### Why precision is low

We looked at the 790 false alarms in the **validation** data:

- **738 of them (93%) come from the link score.** The text model alone thought those messages were fine.
- Most are normal emails with links. On the test, the link model wrongly flagged 34.3% of the links taken from normal emails, and in `v1` its score counts for half.
- The limit of 0.2814 was set as low as the 10% false-alarm rule allows, to catch as many scams as possible.

### What helps, measured on validation data

These are **not** test results. Validation results are usually a little better than test results.

| Setting | Accuracy | Precision | Scams caught | False alarms | Loss from padding | A phishing link sent alone is caught |
|---|---|---|---|---|---|---|
| `v1` now: link counts 50%, limit 0.2814 | 90.5% | 54.6% | 93.0% | 9.8% | 15.9 points | 90.5% |
| Link counts 50%, limit 0.50 | 98.3% | 93.0% | 92.2% | 0.9% | 18.3 points | 77.7% |
| **Link counts 20%, limit 0.222** | **98.0%** | **87.8%** | **94.9%** | **1.7%** | **10.2 points** | 83.5% |
| Link counts 20%, limit 0.40 | 98.6% | 95.3% | 92.4% | 0.6% | 19.1 points | 0.0% |

**Recommended: the third row.** It is better than `v1` in every column except one: a phishing link sent with no text is caught less often. The last row has the best precision, but it would never flag a link sent alone, so it is a trap.

### How to do it properly

It needs no new training, but it must become a new version, `v2`:

1. Set the new weight and limit from validation data only.
2. Rehearse, then open the test sets once for `v2`.
3. Release `v2`, whatever the result is, and report both versions.
4. Update the numbers on the website, in the notes and in the demo script. Hammas approves.

Two things to say openly if you do this: `v2` uses the same test messages as `v1`, and it changes the even split between text and links.

Do not only move the sliders in System Config and quote 98%. The tested figures belong to `v1` settings.

### Bigger improvements for later

| Improvement | Helps with |
|---|---|
| About 100 real Roman Urdu messages for testing, then many more for training | Roman Urdu, Urdu, and honesty about real use |
| Train the link model on more links from normal emails | The main cause of false alarms |
| Train on scams with harmless text added | The missed target |
| More real phishing in Urdu, Arabic and Roman Urdu | Recall of about 80% in those languages |
| 30 training trials instead of 4, as in the SRS | A small gain in the text model |

## 7. What is done and what is left

| Part | State |
|---|---|
| Datasets, cleaning, splitting | Done |
| Training and choosing models | Done |
| One honest test, and tests with evasion tricks | Done, 1 target missed |
| Scoring API and security checks | Done |
| Dashboard with 5 screens | Done, on the local database |
| Public website | Done, but its text needs one careful reading |
| GitHub, public | Done |
| Supabase database | Connected. Scans are stored |
| Supabase sign-in user | **Left.** Abdullah, 5 minutes |
| Database tests on Supabase | **Left.** After the user exists |
| Chrome extension in a real Chrome | **Left.** 10 minutes |
| Supervisor sees `docs/SRS-v1.4-changes.md` | **Left** |
| Hammas approves the models | **Left.** `WORKFLOW.md`, section 8 |
| Two demo rehearsals and viva reading | **Left.** Both |
| Better precision (`v2`) | **Optional.** Section 6 |
| Real Roman Urdu messages | **Later** |
| Public hosting, user tests, GitHub Actions | **Later,** SRS milestones MS-4 and MS-5 |

## 8. Files to read

| File | For |
|---|---|
| `WORKFLOW.md` | Every command: install, run, connect, train, fix problems |
| `HANDOFF.md` | What is left, and a prompt for another Claude chat |
| `CHANGES.md` | What was built and why |
| `vault/Viva prep.md` | Questions the committee may ask |
| `vault/Demo script.md` | What to click and say in the demo |
