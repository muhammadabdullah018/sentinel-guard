# Phases

Work from the first unchecked task. Tick a task only after its check has passed. Details are in `SPEC.md`, `DESIGN.md` and `PLAN.md`. Use the skills listed in `CLAUDE.md` for each step.

## Status

| Item | State |
|---|---|
| Last updated | 2026-12-28 |
| Current phase | 9. Everything that does not need Abdullah is done |
| Code written | Data pipeline, training, API, database rules, dashboard, Model Lab, live sender, extension |
| Models trained | `v1` released, tested once. Results in `vault/Models.md` |
| Commits | On `master`. Published on GitHub from 2026-12-28, at the user's request |
| Handoff | `HANDOFF.md` (what is left) and `WORKFLOW.md` (how to run, connect and change it) |
| Blocked on the user | Supabase operator user (phase 4 live checks), real Roman Urdu messages, loading the extension in Chrome |

Already on disk: project folders, `.git`, `.gitignore`, `requirements.txt`, `docs/FYP_SRS_1.3.pdf`, an empty Python 3.11 `.venv` (package install was stopped), and some datasets (see the table in `PLAN.md`).

## Waiting for Abdullah

In this order. Details are in `vault/Open items.md`.

| # | Item | Needed for |
|---|---|---|
| 1 | Add the operator user in Supabase and link it (`WORKFLOW.md`, section 4). The project and database are connected | Phase 4 live checks. Until then the demo runs with `-Local` |
| 2 | Load the `extension` folder in Chrome (steps in `extension/README.md`) and scan one text | Phase 8 check |
| 3 | Tell the supervisor about `docs/SRS-v1.4-changes.md` | Approval |
| 4 | Hammas approves the release of `v1` | FR-77 |
| 5 | About 100 real messages in `ml/data/raw/real_roman_urdu.csv`, then a new version | Real Roman Urdu results. The test for `v1` is already used |
| 6 | Type `/review-animations` in a Claude chat if you want that review. It only starts when a person types it | Optional |

## Phase 0: Setup

- [x] Folders, git repository, `.gitignore`, SRS copied to `docs/`
- [x] Python 3.11 virtual environment
- [x] Add `cryptography` to `requirements.txt`, then install: `uv pip install --python .venv -r requirements.txt`
- [x] Install CPU PyTorch: `uv pip install --python .venv torch --index-url https://download.pytorch.org/whl/cpu`
- [x] Write `.env.example` (names in SPEC section 6) and tell the user to create the Supabase project now
- [x] Write the CSV template `ml/data/raw/real_roman_urdu.csv` (header only) and tell the user where it is
- [x] Create the vault pages: Home, Goal, Scope, Architecture, Pipeline, Datasets, Models, Decisions, Timeline, Open items, Risks, Glossary, Demo script, Viva prep. Leave `My notes/` alone
- [x] First commit

**Check:** torch, sklearn, xgboost, fastapi and psycopg import. `Home.md` links to every page.

## Phase 1: Data

- [x] Download the missing and incomplete files; verify size and type
- [x] `common.py` with tests (normalise, mask, tokens, URL extraction)
- [x] `s1_manifest.py`: hashes, sources, licences
- [x] `s2_translit.py`: learn the transliterator, report word accuracy, read 30 samples by eye
- [x] `s3_clean_split.py`: labels, deduplication, `stream` split, grouped splits, removal counts
- [x] Shortcut check on the URL data; add safe URLs with paths if needed
- [x] Update `vault/Datasets.md` with real counts

**Check:** the split script reports zero shared hashes, groups and domains. Every language has both classes in every split. The PhiUSIIL label was inverted.

## Phase 2: Fast models

- [x] `s4_langid.py`: detector, results per language, short-text results
- [x] `s5_text.py`: majority, Naive Bayes, TF-IDF + logistic regression
- [x] `urlfeat.py` with tests, then `s6_url.py`: logistic regression, XGBoost
- [x] Calibration, provisional thresholds and limits, on validation data only
- [x] Provisional release `v0` so the API can start
- [x] Read the top features of each model and look for shortcuts
- [x] Start `s7_textcnn.py` in the background (phase 6)

**Check:** each model beats its baseline on validation, or the result is recorded. No test set has been opened.

## Phase 3: API

- [x] Rule tests first: SRS Appendix E table, weights, thresholds
- [x] Model loader with hash checks, `/health`
- [x] Scoring in parallel with time-outs, reasons, low-confidence rule
- [x] `/scan` with every check in SPEC 5.1 order
- [x] Rate limits, body limit, clean errors, security log
- [x] `/events`, export, settings, keys, usage
- [x] Hostile-input tests, including blocked sockets and a changed model file

**Check:** `pytest api/tests ml` passes. Skipped database tests are listed as skipped.

## Phase 4: Database (needs the user's Supabase project)

- [x] `001_schema.sql`, `002_rls.sql`, `003_retention.sql` (tested on a local PostgreSQL, not on Supabase yet)
- [x] Apply to `sentinel-guard` only; create the organisation, first key and default settings
- [ ] Set `org_id` in the operator user's `app_metadata`
- [x] Enable Realtime on `scan_events` (switched on; the live feed needs the operator to be tested)
- [ ] Run the skipped database tests. Isolation between organisations was checked by hand on Supabase

**Check:** key A cannot read or insert organisation B's rows. One stored event per 200 response. The Supabase security advisor shows no unexplained warning.

## Phase 5: Dashboard

- [x] Read `DESIGN.md`; build `tokens.css`, Tailwind theme and fonts (Urdu and Arabic not clipped)
- [x] Lenis smooth scroll: one instance, inner areas excluded, off for reduced motion
- [x] App shell: sidebar, login, CSP nonce, security headers
- [x] Threat Scan with verdict, scores, language, reasons, overlay, all error states
- [x] Live Dashboard with Realtime, metrics, filters, connection indicator
- [x] Audit Log with paging, search, detail pane, CSV
- [x] System Config with key, threshold, weights, usage
- [x] Motion and hover pass from `DESIGN.md`, with reduced-motion fallback
- [x] Browser check of every screen at 768, 1280 and 1920 px, keyboard and contrast

**Check:** a scan in each language works in the browser and appears live. `<script>alert(1)</script>` shows as text. Smooth scroll works, and the feed, detail pane and text areas still scroll. **Minimum demo complete: commit and tag `demo-min`.**

## Phase 6: TextCNN and final evaluation

- [x] TextCNN finished or stopped at 4 hours; trials logged
- [x] `s8_select.py`: apply the FR-72 rule, final calibration and thresholds
- [x] Real Roman Urdu messages received, or the gap recorded
- [x] `s9_evaluate.py`: open the test sets **once** Opened for `v1` on 2026-12-28
- [x] `s10_robust.py`: recall for each evasion trick
- [x] `s11_release.py`: release `v1`, manifest, model cards
- [x] Put measured results in `vault/Models.md`, beside the targets

**Check:** the API starts with `v1`. Metrics recomputed from saved scores match the report. Missed targets are stated.

## Phase 7: Live sender, Model Lab, Evasion Lab

- [x] `tools/live_stream.py` and `stream_truth`; confirm only `openphish.com` and the local API are contacted It contacts openphish.com, OpenPhish's own list on GitHub, and the local API
- [x] Running accuracy on the Live Dashboard
- [x] Model Lab from the released report, no typed-in numbers
- [x] Evasion Lab with the UV lamp showing hidden characters
- [x] `tools/start_demo.ps1` starts the API and dashboard Add `-Local` to run without Supabase

**Check:** the sender runs for 5 minutes without errors. Every number in Model Lab matches the report file.

## Phase 8: Chrome extension

- [x] MV3 extension: context menu, side panel, options
- [x] Loading steps for the user in `extension/README.md`

**Check:** selected text on a normal web page returns the same verdict as the dashboard. This needs a manual load in Chrome, so say so if it was not tested there.

## Phase 9: Documents, review, rehearsal

- [x] `docs/SRS-v1.4-changes.md`: each changed row, old text and new text, marked "Proposed, needs supervisor approval"
- [x] Design review and the final check in `DESIGN.md`; fix what matters. Not all skills in the list were loaded, see `vault/Decisions.md`. Reduced motion is in the code but was not seen on screen
- [x] Code and security review; fix what matters
- [x] `vault/Viva prep.md` and `vault/Demo script.md` completed with real numbers
- [x] Full demo twice in a row without a restart; tag `demo-final`. On the local stand-in, not on Supabase
- [x] Tell the user: what works, measured results, known gaps, what to do on the day

**Check:** every "Must have" in `GOAL.md` is ticked, or listed to the user as missing.
