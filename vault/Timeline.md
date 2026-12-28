---
tags:
  - sentinel-guard
---

# Timeline

| Date | Finished | Measured |
|---|---|---|
| 2026-12-28 | Phase 0: environment, vault, first commit | nothing yet |
| 2026-12-28 | Phase 1: data downloaded, cleaned and split | 61,881 messages and 208,387 links. 0 shared hashes and groups between train, validation and test |
| 2026-12-28 | Phase 2: language detector, text baselines, TF-IDF, link models | Validation PR-AUC: Naive Bayes 0.946, TF-IDF 0.976 (0.970 with windows), XGBoost 0.957 against 0.855 for its baseline |
| 2026-12-28 | Phase 3: API with hostile-input tests | 83 API tests and 35 database tests pass |
| 2026-12-28 | Phase 4: tables, access rules, retention, setup tool | Tested on a local PostgreSQL. **Not run on Supabase yet** |
| 2026-12-28 | Phase 5: dashboard, five screens | Checked at 768, 1280 and 1920 px, keyboard, script text, live feed. With the local stand-in |
| 2026-12-28 | Phase 6: TextCNN (4 trials, under 2 hours), selection, one test evaluation, release `v1` | Accuracy 90.4%, recall 92.6%, false alarms 9.9%. Padding target missed (13.1 points, limit 10) |
| 2026-12-28 | Phase 7: live sender, Model Lab, Evasion Lab, start script | Trial run with the development version: 5 minutes, 75 messages, 0 errors. The run with `v1` is in the Phase 9 row |
| 2026-12-28 | Phase 8: Chrome extension | 7 tests pass. **Not loaded in a real Chrome yet** |
| 2026-12-28 | Phase 9: SRS change list, notes, final review, full demo twice in a row on the local stand-in without a restart (dashboard on port 3005, because another program had 3000) | Live sender with `v1`: 2 runs of 5 minutes, 120 messages, 0 errors. 300 scans at the rate limit: 0 errors, 95% within 1.62 s, at most 702 MB. New events on the feed: 90% within 1.11 s |
| 2026-12-28 | `HANDOFF.md` and `WORKFLOW.md` for the second team member. A clean copy of the repository was installed, tested, built and started | Python: 261 passed and 2 failed without `ml/data`; the 2 pass once three data files are copied. Web 18 and extension 9 passed. Live sender: 14 messages, 0 errors |
| 2026-12-28 | Published on GitHub. Supabase connected, except the operator user | 12 scans stored on Supabase: median 2.71 s, slowest 3.2 s, while a training run was using the laptop. Another organisation saw 0 events and could not add any |
| 2026-12-28 | `tools/train_myself.py --quick` run from the raw files to the end | 38 minutes. Validation PR-AUC: Naive Bayes 0.9460, XGBoost 0.9573 and its baseline 0.8545, all equal to the release; TF-IDF 0.9720 against 0.9698, cause not traced. `v1` unchanged |
