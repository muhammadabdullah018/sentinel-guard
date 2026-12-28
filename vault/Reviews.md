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

## Phase 2 and the evaluation scripts, 2026-12-28

No critical findings, 1 high, 9 medium, 11 low. Done before any test set was opened.

| Severity | Finding | What we did |
|---|---|---|
| High | A crash after the test was unlocked would have used up the one try | Everything is loaded and checked first. A rehearsal runs the same steps on validation rows |
| Medium | Scores were rounded in one script and not in another | One rounding rule, in one place |
| Medium | An old evaluation could be released with new models | A fingerprint of models and settings must match |
| Medium | Saved progress could come from older data | Older files are refused |
| Medium | "Suspicious or worse" ignored low confidence | The same rules as the app are used |
| Medium | Percent-encoding trick also added a path; look-alike site names were missing | Fixed and added |
| Medium | "Recall by source" was not recall for safe sources | Split into recall and false alarms |
| Medium | No release gate | Accuracy, false alarms, recall and robustness are checked. Approval by the second member is marked pending |
| Medium | One number had no source | Reworded |
| Low | Intervals too narrow, release details, weak tests | Fixed. Intervals now draw whole groups |

The rehearsal then found the padding weakness, which led to scoring in windows.

## Phases 3 and 4, 2026-12-28

No critical findings, 2 high, 5 medium, 9 low. All 16 fixed, each with a test where it can be tested.

| Severity | Finding | What we did |
|---|---|---|
| High | A very long foreign site name froze the service | Names over 253 characters are not converted |
| High | `PUT /settings` read any body before checking the sign-in | Size, type and sign-in are checked in order |
| Medium | Many bad keys sent at once slipped past the limit | Each attempt is counted before the check |
| Medium | CSV missed full-width formula signs, quotes and columns | Follows FR-16 now |
| Medium | Slow downloads could use up all database connections | Read in batches, no connection held between them |
| Medium | `setup_db.py` could save a password the database never accepted | `.env` is written after the database has accepted everything |
| Medium | A stalled database could hold requests | 10 second limit and keep-alive checks |
| Low | Sign-in service errors, echoed field names, forwarded addresses, time zone, stuck scoring still "ready", password in server logs, not-a-number scores | Fixed |

> [!note] A second session
> Another Claude session was open in this folder and made some of these fixes at the same time: counting failed sign-ins, streaming the export, a body limit in the dashboard server, and counting only Malicious in the live test. They were read and kept.

**Second look at the high fixes:** the API fixes hold. Two more points came up and were fixed: two language test files were still read after the unlock, and valid requests sent in parallel could be mistaken for failed ones.

## Phases 5, 7 and 8, 2026-12-28

No critical findings, 3 high, 9 medium, 12 low. All fixed.

| Severity | Finding | What we did |
|---|---|---|
| High | Model Lab would stop on a report from an older release | Error screen added, and a test checks the released report |
| High | Model Lab showed the wrong count of added safe links | Reads the Common Crawl count from the report |
| High | The live sender could send the newest-links test set before the evaluation, and did once | It refuses now. The early look is recorded in [[Decisions]] |
| Medium | Live feed could lose an event or count one twice | Events are merged by id, counters always come from the database |
| Medium | Indicator could stay "Disconnected" after a short break | Checks again when the network returns |
| Medium | "Low confidence" was missing in three places | Shown wherever a verdict is shown |
| Medium | Links without `http` were not defanged | Fixed for links sent beside the message |
| Medium | The lamp missed fully swapped words and Urdu letters | It compares with the original |
| Medium | Opening the extension panel scanned the last text again | Each selection is scanned once |
| Medium | Scrolling inside a long message, a demo step, clean-up of the start script | Fixed |
| Low | Slider range, cookies on redirect, time-outs, midnight reset, page limits, hover-only facts and others | Fixed |
