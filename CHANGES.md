# Changes

What was built and changed in Sentinel-Guard, for another Claude chat or a new team member. Everything here was done on 2026-12-28 (times are Pakistan time). Claude wrote the code and ran the training on Abdullah's laptop, following the plan Abdullah approved.

Read this for **what changed**, `HANDOFF.md` for **what is left**, and `WORKFLOW.md` for **how to run it**. If this file and the code disagree, the code is right.

## 1. In short

The day started with a plan and an empty project. It ended with three trained models, a scoring service, a dashboard, a public website, a Chrome extension, an online database and tests.

## 2. In order

| Time | Commit | What changed |
|---|---|---|
| 10:45 | `cc563b7` | Project, plan and notes set up |
| 10:59 to 11:10 | `9478532`, `0a00567` | Datasets cleaned and split so that copies of one message never land in both training and test |
| 11:26 | `b27ef91` | Scoring API, database tables and access rules |
| 11:58 to 12:04 | `98ba81f`, `806f38c` | Dashboard, the local stand-in for Supabase, first trial models |
| 12:13 | `1b9c661` | Model Lab, Evasion Lab, live sender, start script, Chrome extension |
| 12:37 to 13:41 | `ade47f0` to `0fadc49` | Review findings fixed, TextCNN trained and selected |
| 13:58 | `0091fb8` | **`v1` released.** Its test sets were opened once |
| 14:25 to 15:50 | `aea1e5b` to `6cdd3fb` | Final review fixed, speed measured, demo rehearsed twice. Tag `demo-final` |
| 19:39 | `57f8bef` | Public website and new sign-in page, made in another Claude chat |
| 19:54 | `d4df9ba` | `HANDOFF.md`, `WORKFLOW.md`, and a corrected install command |
| Evening | After `d4df9ba` | Published on GitHub, Supabase connected, `tools/train_myself.py` and this file added |

## 3. What each part is

| Folder | Contents |
|---|---|
| `ml/` | Data cleaning, training, model choice, evaluation. Scripts `s1` to `s11` run in order |
| `models/` | The released `v1` files, with a hash for each. The API refuses changed files |
| `api/` | FastAPI service on port 8000: scanning, history, settings, keys |
| `web/app/(desk)/` | Dashboard: Threat Scan, Live Dashboard, Audit Log, System Config, Model Lab |
| `web/app/(site)/` | Public website: `/welcome` and six more pages |
| `extension/` | Chrome extension |
| `supabase/` | Database tables, access rules, and the job that wipes message text after 30 days |
| `tools/` | Start script, local stand-in, live sender, measuring, training by hand |
| `vault/` | Notes, decisions, results, viva preparation |

## 4. Choices that look odd but are deliberate

Do not "fix" these without reading `vault/Decisions.md`.

- **TextCNN was chosen although TF-IDF scored slightly higher on the test.** The choice was made on validation data, before the test was opened. Changing it afterwards would be cheating.
- **`v1` was kept with one missed target.** The test sets may be opened once per version.
- **The Malicious limit is 0.2814, not 0.5.** It is set on validation data to keep false alarms at 10% or less.
- **A failed model gives an error, never "Safe".**
- **Links are never opened,** and are shown broken up, like `hxxp://site[.]com`.
- **Everything listens on this computer only.** Next.js 14 has open security notices, and the SRS fixes that version.
- **The API uses its own limited database user** and never the Supabase secret key.

## 5. Problems found and fixed

| Problem | Fix |
|---|---|
| The PhiUSIIL link labels are the other way round | Inverted when loading |
| Every safe link in that dataset looked the same, so a model could cheat | Those were capped, and 44,418 ordinary web pages were added |
| Long messages were cut off by the neural network | It now reads them in windows |
| A closed demo left the local database half running, and the next start failed | The stand-in closes it first |
| Two dashboard screens jumped while loading | Space is reserved |
| A clean install failed, because `uv` looked for a package on the wrong site | An option was added to the install command |

All review findings are in `vault/Reviews.md`.

## 6. Supabase, connected on the evening of 2026-12-28

- Free project `sentinel-guard` in Mumbai (`ap-south-1`), made for this project only.
- The three files in `supabase/` were applied unchanged.
- One organisation, its API key and the `v1` limits were stored. All secrets are in `.env` on Abdullah's laptop only.
- Checked with the real models: 12 scans were stored, a wrong key got 401, and another organisation could neither see nor add events. The scans took 2.7 seconds in the middle case and 3.2 at most, while a training run was using the laptop.
- The security advisor shows one note, no warnings: `organizations` has no access rule. That is intended, because nobody may read it through the app.
- **Not done:** the operator's sign-in user, and so the live feed and dashboard on Supabase are not tested.

## 7. Not checked by anyone yet

- The Chrome extension in a real Chrome
- The dashboard signed in through Supabase
- Real Roman Urdu messages
- The text of the public website, against the measured results
- Installation on a second computer

## 8. Rules for the next Claude

`CLAUDE.md` has all of them. The ones most easily broken:

1. No pretrained models and no AI service for scoring or training data.
2. Do not open the test sets again for `v1`, and do not tune on them.
3. Do not edit files in `models/`, except the approval line in `manifest.json`.
4. Never commit `.env`, `ml/data` or real messages. The repository is public.
5. Report only measured numbers.
