---
tags:
  - sentinel-guard
---

# Timeline

| Date | Finished | Measured |
|---|---|---|
| 2026-12-28 | Phase 0: environment, vault, first commit | nothing yet |
| 2026-12-28 | Phase 1: data downloaded, cleaned and split | 61,930 messages and 208,387 links. 0 shared hashes and groups between train, validation and test |
| 2026-12-28 | Phase 2: language detector, text baselines, TF-IDF, link models | Validation PR-AUC: Naive Bayes 0.946, TF-IDF 0.976 (0.970 with windows), XGBoost 0.957 against 0.855 for its baseline |
| 2026-12-28 | Phase 3: API with hostile-input tests | 83 API tests and 35 database tests pass |
| 2026-12-28 | Phase 4: tables, access rules, retention, setup tool | Tested on a local PostgreSQL. **Not run on Supabase yet** |
| 2026-12-28 | Phase 5: dashboard, five screens | Checked at 768, 1280 and 1920 px, keyboard, script text, live feed. With the local stand-in |
| 2026-12-28 | Phase 6: TextCNN (4 trials, under 2 hours), selection, one test evaluation, release `v1` | Accuracy 90.4%, recall 92.6%, false alarms 9.9%. Padding target missed (13.1 points, limit 10) |
| 2026-12-28 | Phase 7: live sender, Model Lab, Evasion Lab, start script | 5 minutes, 75 messages, 0 errors |
| 2026-12-28 | Phase 8: Chrome extension | 7 tests pass. **Not loaded in a real Chrome yet** |
| 2026-12-28 | Phase 9: SRS change list, notes, reviews, full demo twice in a row | 95% of scans within 1.24 s, 586 MB memory |
