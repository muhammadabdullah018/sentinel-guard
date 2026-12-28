# Handoff

For Hammas Javed, and for any Claude chat that continues this project. Written on 2026-12-28. The FYP-II evaluation is expected on 2026-12-29.

This file says where the project stands and what is left. `WORKFLOW.md` says how to run it, connect it and change it. `CHANGES.md` says what was built and why.

## 1. What it is

Sentinel-Guard reads a message and its links and answers **Safe**, **Suspicious** or **Malicious**, with reasons. It works in English, Urdu, Roman Urdu and Arabic. The team trained every model itself. Nothing is pretrained, and the app never opens a link.

## 2. What works now

| Part | State | How it was checked |
|---|---|---|
| Text model (TextCNN), link model (XGBoost), language detector | Released as `v1` | Tested once on 9,106 messages |
| Scoring API (`api/`) | Works | 122 automated tests |
| Dashboard: Threat Scan, Live Dashboard, Audit Log, System Config, Model Lab | Works | 18 automated tests, and the full demo run twice in a row |
| Public website at `/welcome` and the sign-in page | Builds and opens | Type check and build. Its text has **not** had a full review |
| Live sender (`tools/live_stream.py`) | Works | 120 messages, 0 errors |
| Chrome extension (`extension/`) | Written | 9 automated tests. **Never loaded in a real Chrome** |
| Online database (Supabase) | Connected. Scans are stored | 12 real scans and an isolation check. **The dashboard has not been signed in through it yet** |

A clean copy of this repository was installed, tested, built and started on 2026-12-28 with the steps in `WORKFLOW.md`, on the laptop it was built on.

## 3. Measured results for `v1`

| Measure | Result | Target |
|---|---|---|
| Accuracy | 90.4% | at least 80% |
| Malicious messages caught (recall) | 92.6% | at least 75% |
| False alarms | 9.9% | at most 10% |
| Largest loss from an evasion trick (harmless padding) | **13.1 points, missed** | at most 10 |
| 95% of scans finish within | 1.62 s | 5 s |
| 90% of events reach the live feed within | 1.11 s | 5 s |

Speed and feed were measured on the local database, not on Supabase. All results are in `vault/Models.md`.

**Say these openly if asked:**

- Precision is 54.3%. Almost half of the test messages called Malicious were safe.
- Urdu and Arabic training text is machine translated, and Roman Urdu is converted from it. Real messages may do worse.
- No real Roman Urdu messages were tested. In informal tries, everyday Roman Urdu scams got through.
- Newest phishing links: 75.1% of 229 caught, but 54.8% of the 115 on sites not seen in training.
- One trial run scored 43 of those 229 links before the official test. Nothing was changed because of it.

## 4. What is left

### Must do before the evaluation

| # | Task | Who | Done when |
|---|---|---|---|
| 1 | Run `.\tools\start_demo.ps1 -Local` once on the demo laptop, with `npm run dev` and other heavy programs closed | Abdullah | The browser opens and a sample message gets a verdict |
| 2 | Practise `vault/Demo script.md` twice. Record the screen once as a backup | Both | Two clean runs in a row |
| 3 | Read `vault/Viva prep.md` | Both | Each person can explain every model and number |
| 4 | Show `docs/SRS-v1.4-changes.md` to the supervisor | Abdullah | Approved, or the objections are written down |
| 5 | Run the training yourself once: `WORKFLOW.md`, section 9. The `--quick` form is enough before the evaluation | Both | You have seen your own scores beside those of `v1` |
| 6 | Read `models/manifest.json` and the three `models/card_*.md` files, then approve or refuse `v1` (FR-77: not the person who trained it) | Hammas | Recorded as in `WORKFLOW.md`, section 8 |

If there is no time for Supabase, show the project with `-Local` and say that it is a local database.

### Must be connected

| # | Connection | Who | State |
|---|---|---|---|
| 7 | Supabase operator: the user who signs in to the dashboard | Abdullah | **Missing.** The database itself is connected. Steps in `WORKFLOW.md`, section 4 |
| 8 | Chrome extension to the local API | Either | **Not connected.** Needs a manual load and the API key. Section 5 |
| 9 | Dataset folder `ml/data` on the second laptop | Abdullah to Hammas | **Not in the repository**, on purpose. Needed for the live sender and for training. Section 2 |

### After the operator exists, check these

- [ ] Sign in, scan a message, and see it on the Live Dashboard without a reload
- [x] The Supabase security advisor shows no unexplained warning
- [x] The `cron.job` table lists `wipe-old-payloads`, which wipes message text after 30 days
- [ ] The API's database transactions stop after 5 seconds (`statement_timeout`)
- [ ] Speed, feed and memory are measured again with `tools\measure.py`, and Supabase is named beside the new figures

### Later work

| # | Task | Why |
|---|---|---|
| 10 | Collect about 100 real Roman Urdu messages, half of them labelled independently by Hammas, then make a new version | The biggest open question about the models |
| 11 | Reduce the loss from harmless padding below 10 points | The one missed target |
| 12 | Reduce false alarms on normal mail: a new weight and limit for `v2`, without new training | Precision. Measured options are in `REPORT.md`, section 6 |
| 13 | Move from Next.js 14 to 15.5.29 or later, with the supervisor's agreement | Version 14 has critical security notices. **Required before any public hosting** |
| 14 | Review the public website text against the measured results | It has not had a full review |
| 15 | Test with five people, in other browsers, and with reduced motion | NFR-21, NFR-22 and accessibility |
| 16 | Public hosting with HTTPS, GitHub Actions, load tests | Planned for MS-4 and MS-5 in the SRS |

## 5. Things that will surprise you

- **`ml/data` is missing after a clone.** Two tests in `tools/tests` fail and the live sender stops until you copy it. Scanning works without it.
- **The normal install command fails.** `uv` needs the extra option shown in `WORKFLOW.md`.
- **The first dashboard build needs internet**, because it downloads one Google font. `npm ci` needs it too.
- **Port 3000 must be free.** A `npm run dev` in VS Code holds it, and then the demo does not start.
- **Never edit the files in `models/` by hand**, except the approval line in `manifest.json`. If any other file there changes, the API refuses to give verdicts.
- **The live sender is a show, not a test.** Some of its links are also in our test set.
- **Never open the test sets again for `v1`.** They were used once, and that is what makes the results honest.

## 6. Where to look

| Question | File |
|---|---|
| How do I run, connect or change it? | `WORKFLOW.md` |
| How good is it, in plain words, and how can it improve? | `REPORT.md` |
| What was built and changed? | `CHANGES.md` |
| What is ticked and what is not? | `PHASE.md` |
| What must each part do exactly? | `SPEC.md` |
| How should it look? | `DESIGN.md` |
| Why was something decided? | `vault/Decisions.md` |
| Where did the data come from? | `vault/Datasets.md` |
| What will the committee ask? | `vault/Viva prep.md` |

## 7. Prompt for a new Claude chat

Open the project folder in Claude Code and paste this:

```
You are continuing Sentinel-Guard, our final-year project. It scores message text and links
for phishing with models we trained ourselves.

Read CLAUDE.md, CHANGES.md, HANDOFF.md, WORKFLOW.md and PHASE.md in full before you do anything. Read
SPEC.md before you change code and DESIGN.md before you change a screen. The design is
approved and v1 is released, so do not redesign, retrain or re-ask settled decisions.

CLAUDE.md names folders on Abdullah's laptop. On another computer, use this project folder and
ignore skills that are not installed.

First, tell me in a few lines what works, what is not connected, and which task in section 4
of HANDOFF.md comes next. Check the real state of the files instead of trusting the notes.
Then do that task.

Rules that never bend:
- Nothing pretrained, and no AI service for scoring, labels or training data.
- Never open a submitted link, not even a DNS lookup.
- A failure is never shown as Safe.
- The test sets were opened once for v1. Do not open them again for v1 or tune on them.
- Report only numbers you measured. If a target is missed, say so.
- Secrets stay in .env. Never print them, commit them or ask me to paste them in chat.
- Never commit ml/data or real messages. This repository is meant to be public.
- Ask before you spend money, create an account, publish, or delete something you did not make.

Work in small steps on a branch: test first, change, run the checks in WORKFLOW.md, commit.
Then update PHASE.md and vault/Timeline.md. When you finish, tell me what works, what you
measured, what failed and what you need from me.
```
