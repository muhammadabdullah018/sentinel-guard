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

## Whole project, 2026-12-28

No critical findings, 2 high, 8 medium, 7 low. The reviewer compared the released numbers and file hashes with the reports, and all matched. All findings fixed, except where it says so.

| Severity | Finding | What we did |
|---|---|---|
| High | A test for "a changed model file" was ticked but did not exist, and the network test used stand-in models | `api/tests/test_real_models.py` now loads the real models, blocks the network and changes one byte in three files. The behaviour was already right |
| High | The Timeline said the full demo had run twice. It had not been finished | Two complete passes done on the local stand-in, then written down |
| Medium | Wrong message count (61,930) | 61,881 |
| Medium | The live sender figure was from the development version | Said so, and run again with `v1` |
| Medium | The live sender can send the test list again after the release | The sender prints the overlap, and the demo script explains it |
| Medium | Model Lab listed real Roman Urdu messages that nobody has collected | Hidden until there are some |
| Medium | The use of CEAS 2008 mail was missing from the SRS change list | Added, for the supervisor to confirm |
| Medium | The dataset hashes were not in the repository | `ml/reports/dataset_manifest.json` |
| Medium | Several SRS targets were neither measured nor listed | NFR-01 to NFR-04 and NFR-38 measured on the stand-in, the rest listed as not measured in [[Models]] |
| Medium | A forged "Links submitted" part kept a working address on screen | Fixed, with a test |
| Low | Extension showed an old verdict after a failed scan | Fixed, with a test |
| Low | "Rise of 0.0 points", unclear baseline, "newly made" site name | Reworded |
| Low | Links without `http` in a message are not checked | Not changed. Listed under limits and in [[Viva prep]] |
| Low | Tests wrote into the real security log | They no longer do |
| Low | A badly pasted database address could be printed with its password | Fixed text instead |
| Low | One figure in Decisions had no saved report | Said so |

While checking, we also found that Next.js 15.5.0 is not enough for a safe public version. It has to be 15.5.29 or later. The documents were corrected.

**Second look at the high fixes:** most fixes hold. Six more points came up and were fixed: links hidden inside links were still readable as addresses, the Links list in the Audit Log used the old rule, the network test started watching too late (it now watches from the first line of the program), two ticks were not yet true, and one reason about CEAS mail was not supported by the numbers.
