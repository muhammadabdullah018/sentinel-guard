---
tags:
  - sentinel-guard
---

# Reviews

One fresh reviewer reads every new line at the end of each phase. Findings and fixes are listed here.

## Phases 0 and 1, 2026-12-28

No critical findings, 2 high, 10 medium, 8 low. All 20 were fixed or, where noted, stated as a limit.

| # | Severity | Finding | What we did |
|---|---|---|---|
| 1 | High | A link inside a link without `http` was read as the wrong site | Fixed, with a test |
| 2 | High | "0 shared domains" was not true for the OpenPhish set | Text corrected. Results will be shown with and without shared domains |
| 3 | Medium | Long runs of accents made cleaning slow (1.5 s) | Runs are cut at 30, with a speed test |
| 4 | Medium | A dot at the end of a host changed the result | Fixed, with a test |
| 5 | Medium | Messages from one template were in two splits | Same first 30 words now means same split. Data split again, models retrained |
| 6 | Medium | Changed raw files were registered again silently | The script now stops, and raw files are read-only |
| 7 | Medium | Library versions not fixed | Exact versions in `requirements.txt` |
| 8 | Medium | Shortcut numbers not saved | Saved in `data.json` and `url.json` |
| 9 | Medium | Mirror check had no script behind it | `ml/check_mirror.py` and its report |
| 10 | Medium | The 96.6% transliteration figure judged itself | Removed from the vault |
| 11 | Medium | Joining spaced links swallowed the next sentence | Fixed, with a test |
| 12 | Medium | Missing tests for labels, held-out links and changed files | Added |
| 13 to 20 | Low | Arabic punctuation on links, HTML edge cases, placeholders, uncounted rows, `.env` variants, encoded hosts | Fixed. Links found inside a message that are not valid will be handled in the API |

**Second look at the fixes:** both high findings confirmed fixed. It found a gap in the accent fix (a character that splits into two accents) and two odd link forms. All fixed, with tests.
