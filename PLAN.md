# Plan

How to build what `SPEC.md` describes. Progress is tracked in `PHASE.md`. Approved by the user on 2026-12-28.

## Pipeline

```
OFFLINE (this laptop)
datasets > manifest > clean > split > train > calibrate > select > test once > release
                                                                                  |
ONLINE                                                                            v
Dashboard ----+                                                          models/ (hash checked)
Extension ----+--> FastAPI: size/type > key > rate limit > validate > normalise
Live sender --+        |
                       +-- language detector (unknown = low confidence)
                       +-- text model  --+  in parallel, 5 s limit each
                       +-- URL XGBoost --+
                       v
        weighted score > verdict > Supabase > Realtime > live feed
```

## Order and why

| Phase | Result | Depends on |
|---|---|---|
| 0 Setup | Vault, environment, first commit | nothing |
| 1 Data | Clean, leak-free splits | 0 |
| 2 Fast models | Working AI: detector, TF-IDF, XGBoost | 1 |
| 3 API | `/scan` works and is tested | 2 |
| 4 Database | Events stored, private, live | 3 and the user's Supabase project |
| 5 Dashboard | Four SRS screens. **Minimum demo complete** | 3, 4 |
| 6 TextCNN and evaluation | Final models and real numbers | 2 |
| 7 Live sender, Model Lab, Evasion Lab | The AI is visible | 4, 5, 6 |
| 8 Chrome extension | Scan from any page | 3 |
| 9 Documents, review, rehearsal | Ready to present | all |

**Do at the same time:** start TextCNN training (phase 6) in the background as soon as phase 2 finishes, then build the API and dashboard while it runs. If Supabase keys are missing, build phase 5 screens and phase 8 first.

**If time runs short, cut in this order:** extension, transliteration quality work, TextCNN extra trials, Evasion Lab, live sender. Never cut: the test-once evaluation, the baseline table, fail-safe behaviour, rehearsal.

## Data commands

Run in Git Bash from `ml/data/raw`. Run downloads together and check every file size and type afterwards.

| File | Source | State on 2026-12-28 |
|---|---|---|
| `sms_multilingual.csv` | `https://huggingface.co/datasets/dbarbedillo/SMS_Spam_Multilingual_Collection_Dataset/resolve/main/data-augmented.csv` | Downloaded, 14,234,243 bytes |
| `langid_train.csv`, `langid_valid.csv`, `langid_test.csv` | `https://huggingface.co/datasets/papluca/language-identification/resolve/main/train.csv` (also `valid.csv`, `test.csv`) | Downloaded. 20 languages, 3,500 training rows each |
| `rup_train_part.csv` | First 120 MB of `https://huggingface.co/datasets/Mavkif/Roman-Urdu-Parl-split/resolve/main/train_set.csv` (use `curl -r 0-120000000`) | Downloaded. The last line is cut: drop it |
| `rup_test.csv` | Same repository, `test_set.csv` | Downloaded |
| `openphish_2026-12-28.txt` | `https://openphish.com/feed.txt` | Downloaded, about 235 URLs |
| `phiusiil.zip` | `https://archive.ics.uci.edu/static/public/967/phiusiil+phishing+url+dataset.zip` | **Incomplete. Download again** |
| `Nazario.csv`, `Nigerian_Fraud.csv`, `SpamAssasin.csv`, `Enron.csv`, `Ling.csv`, `CEAS_08.csv` | `https://zenodo.org/api/records/8339691/files/<name>/content` | **Not downloaded.** About 160 MB in total |
| `mendeley_arabic.zip` | `https://data.mendeley.com/datasets/6yv6nhk92n` | **Bad file: it is a web page, not a zip.** The site blocks scripts. Optional; the user can download it in a browser |

Licences seen: Zenodo CC BY 4.0, PhiUSIIL CC BY 4.0, Roman-Urdu-Parl-split Apache-2.0, SMS Multilingual tagged GPL, OpenPhish free for non-commercial academic use. Not confirmed: papluca and Mendeley. Read each page and record the terms in the manifest (FR-63).

Optional: Kaggle `malicious_phish.csv`, named in the SRS, needs the user's Kaggle login.

Checked and rejected:
- `hamza-amin/urdu-spam-dataset`: rows labelled spam are ordinary chat.
- SpamShield: needs a login, and its author says about 20% is synthetic.
- No public Roman Urdu phishing dataset was found.

## Machine limits

- 16 GB RAM: read large CSV files in chunks, keep sparse matrices sparse, never train two large models together. Cap English at about 60,000 emails.
- CPU training: TF-IDF and XGBoost first. TextCNN stops at 4 hours in total and saves its best state after every epoch.
- Keep the laptop plugged in and awake during training.

## What the user must do

| When | Task |
|---|---|
| Before phase 4 | Create a free Supabase project named `sentinel-guard`, create one operator user, fill `.env` from `.env.example` |
| Before phase 6 evaluation | Give about 100 real Roman Urdu messages in `ml/data/raw/real_roman_urdu.csv` (`text,label,source_type`; label 1 scam, 0 normal). Remove names, numbers and account details. Hammas labels half independently |
| Before the evaluation | Tell the supervisor about the v1.4 additions, rehearse once, read `vault/Viva prep.md` |

If the real messages do not arrive before the final evaluation, evaluate without them and state the gap. They can be tested later as a new, separate test set.

## Risks

| Risk | Response |
|---|---|
| Urdu, Arabic and Roman Urdu data is translated or converted, so real accuracy may be lower | Report per language, test on real messages, show the limitation in Model Lab |
| Spam is not the same as phishing | State it; keep English phishing mail as the main positive class |
| Same message in several languages leaks across splits | Group by source row; the split script fails on overlap |
| Safe URLs are mostly plain homepages | Shortcut check in SPEC 4.4 before trusting any URL score |
| The model learns the email source, not phishing | Several legitimate sources, headers stripped, top features reviewed |
| TextCNN loses to TF-IDF | Expected and acceptable (R-15). Report the comparison |
| Supabase or venue internet fails | Phone hotspot, plus a recorded backup video |
| Free Supabase projects pause when unused | Open the project on the morning of the demo |
| Next.js 14 audit findings | SRS fixes version 14. Use the latest 14.x and record exceptions |
| Committee asks about AI-assisted coding | Follow the department's rule and be able to explain everything |

## Demo script (about 7 minutes)

1. **Problem and C-1:** open Model Lab, show the datasets and "no pretrained parts".
2. **Scan English** phishing with a link: stamp, two scores, reasons.
3. **Scan Roman Urdu, Urdu, Arabic:** the detected language changes.
4. **Scan a normal message:** Safe.
5. **Live Dashboard:** start the sender; fresh OpenPhish links arrive with running accuracy.
6. **Evasion Lab:** hide the attack, show what holds and what drops.
7. **C-3:** try a file upload and an internal address; show 415 and no connection.
8. **Audit Log:** search, open an event, export CSV.
9. **Honest close:** baseline table, per-language weak points, next steps.

## Viva questions to prepare

- What does "trained from scratch" mean here, and why is scikit-learn allowed?
- Why PR-AUC and not only accuracy?
- How do you know the test score is not leakage?
- Why was this text model selected?
- What is calibration, and why is it needed before adding two scores?
- How did you get Roman Urdu data, and why should we trust it?
- What happens if a model crashes?
- Why never open the link?
- Where does the system fail? Show an example.

## Kickoff prompt for the next chat

Open the chat in `C:\Users\THIS PC\Desktop\FYP Project` and paste:

```
Read CLAUDE.md, PHASE.md, GOAL.md, SPEC.md, DESIGN.md and PLAN.md in full. The design is
approved, so do not brainstorm or re-ask settled decisions. Start at the first
unchecked task in PHASE.md and work through every phase in order. After each
phase: use the skills CLAUDE.md lists for that step, run its checks, commit locally, tick PHASE.md and update the vault. If
something is blocked on me, note it in PHASE.md and continue with the next
unblocked task. Follow the limits in CLAUDE.md even though permission prompts
are off. Report real measured results only.
```
