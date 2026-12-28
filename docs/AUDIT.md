# Audit: what is done and what is not

Checked on 2026-12-29 against SRS v1.3, by opening the code and running the tests. Branch `mail-guard`, commit `09af78a`. Line numbers belong to that commit, because Mail Guard is being added now and moves lines in `api/app.py`, `api/db.py` and some web files.

## 1. Short summary

**The answer for the panel:** the working system is built. You can scan a message in four languages and get a verdict with reasons, from three models the team trained. The dashboard, database rules, evaluation and security checks exist and are tested. What is missing is mostly outside the code: nothing is hosted, no real user has tried it, and some measurements were made only on the laptop.

| Question | Answer |
|---|---|
| Requirements in the SRS | 137: 63 functional, 38 non-functional, 13 constraints, 23 business rules |
| Fully done | **100 of 136 that can be checked: 74%** |
| Partly done | 33 (24%) |
| Missing | 3 (2%) |
| With half credit for "partly" | 86% |
| Functional requirements only | 53 of 63 done (84%), 10 partly, 0 missing |
| Compared with the expected 60% | Above it, by this count |

**How this was counted.** Every requirement counts the same, whatever its size. "Done" means the code exists and a test, a report file or a check in this audit proves it. "Partly" means a named part is missing, or the proof the SRS asks for was not made. CON-11 is a date and is left out. The count is not a measure of effort: hosting is one or two rows but real work. Do not quote the 97% in `REPORT.md`: it counts the team's own task list, not the SRS.

**Say these before the panel finds them:**

1. Precision of the released version (`v1`) is 54.3%. Almost half of its "Malicious" answers on the test were wrong.
2. One target is missed: harmless padding costs 13.1 points of recall. The limit is 10.
3. `v2` is much more precise (92.1%) but is **not released**. It misses the SRS release rule by 0.05 points.
4. Urdu, Roman Urdu and Arabic data is machine translated or converted. No real Roman Urdu message was tested.
5. Hosting, automatic checks on GitHub, user tests and the sign-in on the real Supabase project have not happened yet.
6. The additions to the SRS (four languages, Model Lab, extension) are not yet approved by the supervisor.

## 2. Is it Supabase or PostgreSQL?

Both. **PostgreSQL is the database. Supabase is the company service that hosts it** and adds sign-in and the live feed.

| Part | What it uses | Where |
|---|---|---|
| Store and read scans, keys, settings | Plain PostgreSQL over an encrypted connection (`psycopg`), with its own limited role `sentinel_api` | `api/db.py:33-57` |
| Tables, indexes | Plain PostgreSQL SQL | `supabase/migrations/..._001_schema.sql` |
| Who may read which row | PostgreSQL row-level security. The dashboard rule reads the Supabase token (`auth.jwt()`) | `..._002_rls.sql:24-46` |
| Wipe message text after 30 days | PostgreSQL with the `pg_cron` add-on, which Supabase offers | `..._003_retention.sql:12-19` |
| Sign-in | Supabase Auth | `api/app.py:348-363`, `web/middleware.ts:32-55`, `web/lib/server.ts` |
| Live feed | Supabase Realtime | `web/components/live-feed.tsx:50-76`, `..._002_rls.sql:57-62` |
| Automatic tests | A real PostgreSQL started on the laptop (`pgserver`) | `api/tests/conftest.py`, `tools/tests/test_migrations.py:23` |
| Demo with `-Local` | Local PostgreSQL plus a small stand-in for Supabase Auth and Realtime | `tools/local_supabase.py` |

One difference from the SRS: SI-3 says the API writes "through the Supabase API". The code connects to PostgreSQL directly. The result is the same table.

## 3. Test results of this audit

| Part | Result line | Skipped |
|---|---|---|
| `api` | `162 passed, 1 warning in 234.38s (0:03:54)` | none |
| `ml` | `150 passed in 62.77s (0:01:02)` | none |
| `tools` | `39 passed in 225.09s (0:03:45)` | none |
| `web`, `npm test` | `tests 39, pass 39, fail 0` | none |
| `web`, `npm run check` | **Failed, exit 1**: `components/site/metal/scene.ts(5,8): error TS2307: Cannot find module 'three'` and 8 more lines of the same cause | |
| `extension`, `npm test` | `tests 15, pass 15, fail 0` | none |

Total: 405 tests passed. `api/tests/test_mail.py` did not exist yet.

The failed type check is an installation problem, not a code fault: `package.json` lists `three`, but this folder's `node_modules` does not contain it. The same site code in `.local/site/web`, where the package is installed, passes the check (exit 0). Run `npm ci` in `web/`, or let `tools/start_demo.ps1` do it.

On a computer without `ml/data`, some tests skip or fail, because the datasets are not in the repository.

## 4. Functional requirements

### M1 to M4: the dashboard

| ID | What | State | Proof |
|---|---|---|---|
| FR-01 | Scan form | Done | `web/components/scan-desk.tsx:61-93` |
| FR-02 | Send a scan, progress, empty check | Done | `scan-desk.tsx:34-53, 77, 84` |
| FR-03 | Verdict banner with text and colour | Done | `scan-desk.tsx:124-129` |
| FR-04 | Two score bars, "No URL" | Done | `web/components/parts.tsx:37-51` |
| FR-05 | Full-screen Malicious alert | Done | `scan-desk.tsx:171-205`. Closes only by the button |
| FR-06 | Clear error, never a verdict | Done | `web/lib/client.ts:3-48`; extension test "no failure ever carries a verdict" |
| FR-47 | Submitted text is plain text | Done | No raw HTML call anywhere in `web/` or `extension/`; test "script text stays literal" |
| FR-48 | Links cannot be clicked | Done | `web/lib/marks.ts:23-40`; copy button `parts.tsx:77-100` |
| FR-07 | Live feed with connection sign | **Partly** | `live-feed.tsx:58-82`. Works with the local stand-in. Never seen with the real Supabase, because no operator account is linked |
| FR-08 | Feed item details, Malicious highlight | Done | `live-feed.tsx:138-158` |
| FR-09 | Four summary figures | Done | `live-feed.tsx:106-111`, `api/db.py:154` |
| FR-10 | Filter without a new request | Done | `live-feed.tsx:93-95` |
| FR-13 | 25 rows a page, from the server | Done | `web/components/audit-log.tsx:9, 46-60` |
| FR-14 | Search on the server | Done | `api/db.py:90-105`; `test_paging_and_search_work_in_urdu`. Whole words only |
| FR-15 | Detail pane | **Partly** | `audit-log.tsx:163-197`. All fields except comments, which the team dropped (TBD-05). The supervisor has not confirmed it |
| FR-16 | CSV export, formulas made harmless | Done | `api/db.py:173-194`; `test_formula_cells_stay_text` |
| FR-17 | Masked key, reveal | Done | `web/components/config-desk.tsx:101-141` |
| FR-19 | Replace key with a question first | Done | `config-desk.tsx:143-150`; `test_replaced_key_works_and_the_old_one_stops` |
| FR-20 | Malicious slider with explanation | Done | `config-desk.tsx:65-67`; `test_settings_change_the_next_verdict` |
| FR-22 | Weights | Done | `config-desk.tsx:70`, `api/app.py:519-534` |
| FR-23 | Usage card and 14 days | Done | `config-desk.tsx:155-171`, `api/db.py:144-153`. It counts stored scans, not refused calls |

### M5 to M9: the service

| ID | What | State | Proof |
|---|---|---|---|
| FR-24 | One JSON scan endpoint, no files | Done | `api/app.py:235-248`; `test_files_text_and_compressed_bodies_get_415` |
| FR-25 | API key check | Done | `api/app.py:312-323`; `test_missing_or_wrong_key_gets_401` |
| FR-26 | Length and URL limits | Done | `api/app.py:256-282`; `test_links_inside_the_text_are_counted_and_capped` |
| FR-27 | URL format check | Done | `ml/urlfeat.py:137-155`; `test_malformed_url_names_the_entry_but_not_its_text` |
| FR-28 | Clean the characters | **Partly** | `ml/common.py:36-41` works for the text model. Links are searched **before** cleaning, see bug B1 |
| FR-29 | Both models at the same time | Done | `api/scoring.py:80-91`; `test_branches_overlap` |
| FR-30 | Composite score | Done | `ml/inference.py:197-201`; `test_composite_examples_from_the_srs` |
| FR-31 | Verdict rule | Done | `ml/inference.py:175-181`; `test_decision_table` |
| FR-32 | Response with model versions | Done | `api/app.py:413-440`; `test_scan_returns_the_documented_body_and_stores_it` |
| FR-52 | 5 second limit for each model | Done | `api/scoring.py:16, 86-95`; `test_slow_branch_ends_in_time_and_the_next_request_works` |
| FR-53 | Failure gives 503, no verdict | Done | `api/app.py:369-388`; `test_failed_branch_gives_no_verdict`, `test_missing_models_give_503_and_not_ready` |
| FR-56 | Reasons | Done | `ml/textcnn_numpy.py:34`, `ml/inference.py:133-142` |
| FR-62 | Health address | Done | `api/app.py:405-409`; `test_health_shows_versions_only` |
| FR-33 | Text score | Done | `ml/inference.py:68-103`; `test_fixed_messages_keep_their_scores_without_pytorch` |
| FR-34 | Long messages in windows of 512, step 448 | Done | `ml/textcnn_numpy.py:16-31`; `test_late_phishing_text_decides_the_score` |
| FR-54 | Low confidence | Done | `ml/inference.py:88-103`. Checked here: a Spanish sentence and random letters both give low confidence. Urdu and Arabic do not, on purpose (see CON-9) |
| FR-58 | Check model files at start | Done | `api/scoring.py:37-45`; `test_a_changed_model_file_is_refused` |
| FR-35 | Find links in the text | **Partly** | `ml/inference.py:163-172`. Bug B1. Links without `http` or `www` are also not found, see B2 |
| FR-36 | URL features | Done | `ml/urlfeat.py:16-24, 117-134`; `test_ip_login_example_from_the_srs` |
| FR-37 | URL probability | Done | `ml/inference.py:119-122` |
| FR-38 | Highest link score counts | Done | `ml/inference.py:133-142` |
| FR-57 | Never open a link | Done | `test_real_models_never_touch_the_network` watches every socket call. See section 9 |
| FR-39 | One record for each scan | Done | `api/app.py:430-440`, `api/db.py:81` |
| FR-40 | Publish new events | **Partly** | `..._002_rls.sql:57-62`; `test_new_events_are_published_for_the_live_feed`. Delivery by the real Supabase was not seen |
| FR-41 | Events in pages | Done | `api/app.py:461-476`; `test_bad_paging_gets_422` |
| FR-42 | Each organisation sees only its rows | Done | `..._002_rls.sql`; `test_organisation_a_cannot_read_rows_of_b`, `test_organisation_a_cannot_insert_a_row_for_b`, `test_a_stranger_reads_and_changes_nothing` |
| FR-43 | Security headers | Done | `web/middleware.ts:8-23, 63-66`, `web/next.config.mjs:32-42`, `api/app.py:181-183` |
| FR-46 | Speed limits | Done | `api/security.py:56-87`; `test_61st_request_in_a_minute_gets_429`, `test_21st_bad_key_gets_429_even_with_a_good_key`. Kept in memory, so for one server process only |
| FR-50 | 256 KB limit | Done | `api/app.py:208-232`; `test_body_limit_by_header_and_while_reading` |
| FR-61 | Clean errors | Done | `api/app.py:131-160`; `test_unexpected_error_is_plain_and_has_headers` |

### M10: training and evaluation

| ID | What | State | Proof |
|---|---|---|---|
| FR-63 | Dataset manifest | Done | `ml/s1_manifest.py:58-91`; `test_raw_refuses_unlisted_and_changed_files` |
| FR-64 | Label, clean, remove copies | **Partly** | `ml/s3_clean_split.py:213-243`, counts in `dataset_manifest.json`. The label table differs from SRS Table 4.15: safe mail of CEAS 2008 is used and SMS spam stands in for phishing. Listed for the supervisor, not confirmed |
| FR-66 | Split without leakage | **Partly** | `s3_clean_split.py:99-132`; 0 shared items. The test set of newer **messages** was not built. Only links have a newer test |
| FR-68 | Baselines and own models | Done | `ml/s5_text.py`, `s6_url.py`, `s7_textcnn.py`; results in `evaluation_v1.json` |
| FR-70 | Try settings on validation data | **Partly** | `ml/reports/experiments.jsonl`. TextCNN had 4 trials. The plan was 30 |
| FR-71 | Calibration | Done | `ml/s8_select.py:32-45` |
| FR-72 | Written rule for choosing | Done | `ml/s8_select.py:20-29`; `ml/tests/test_selection.py` |
| FR-73 | Default limits from validation data | Done | `ml/evaluation.py:135-144`; tests of both limits |
| FR-74 | One evaluation with all measures | **Partly** | `ml/s9_evaluate.py`, `evaluation_v1.json`. Complete for the standard test. The newer test has only recall, for links only |
| FR-75 | Evasion tricks | Done | `ml/s10_robust.py`, `robustness_v1.json`: all 9 changes of SRS Table 6.12 |
| FR-76 | Versioned release with cards | Done | `ml/s11_release.py:116-166`, `models/` |
| FR-77 | Gate for a new version | **Partly** | `ml/s11_release.py:105-113`. No check on GitHub reads it, it passes when no evaluation exists (bug B3), and approval of `v1` is still "pending" in `models/manifest.json` |

**FR total: 53 done, 10 partly, 0 missing.**

## 5. Non-functional requirements

| ID | Target | State | Proof or gap |
|---|---|---|---|
| NFR-01 | 95% of scans within 5 s, on the hosted service | **Partly** | 1.618 s on the laptop (`ml/reports/service.json`). Nothing is hosted |
| NFR-02 | 60 scans a minute for 5 minutes | **Partly** | 300 scans, 0 errors, at about 59 a minute, laptop only (`tools/measure.py:22-23`) |
| NFR-03 | New event visible within 5 s | **Partly** | 50 of 50 arrived, 90% within 1.11 s, but through the stand-in and not Supabase Realtime |
| NFR-04 | Audit page within 3 s with 10,000 rows | Done | 1.115 s with 10,347 rows, laptop |
| NFR-05 | Accuracy at least 80% | Done | 90.4% |
| NFR-06 | All measures, standard and newer test | **Partly** | Standard test complete. Newer test: recall of links only |
| NFR-07 | False alarms at most 10% | Done | 9.87%. The 95% range is 8.98% to 10.82%, so it is met narrowly |
| NFR-08 | Same input, same scores | Done | 10 repeated scans gave identical scores in this audit. No automatic test for it |
| NFR-09 | No leakage | Done | `check_no_leak`, 0 shared in `ml/reports/data.json` |
| NFR-10 | HTTPS everywhere | **Partly** | Code is ready. Only `http://localhost` exists today |
| NFR-11 | No secret in the repository | Done | History searched, see section 9 |
| NFR-12 | Resists web attacks, automatic scan | **Partly** | Many tests, no automatic web scanner was run |
| NFR-13 | No plain IP address stored | Done | `api/security.py:37-39` |
| NFR-14 | Message text kept for a limited time | Done | 30 days, `..._003_retention.sql`; `test_old_text_is_wiped_and_scores_stay` |
| NFR-15 | Every successful scan stored once | Done | Stored before the answer, `api/app.py:439`; `test_unlogged_verdict_is_never_returned` |
| NFR-16 | One failure does not stop the service | Done | `test_slow_branch_ends_in_time_and_the_next_request_works` |
| NFR-17 | Live feed recovers after a break | **Partly** | `live-feed.tsx:70-82`. No recorded test |
| NFR-18 | Availability | **Missing** | Not hosted, no target set, nothing to watch |
| NFR-19 | Not colour alone | Done | The verdict word is always shown, `parts.tsx:20-27` |
| NFR-20 | Readable contrast | Done | Calculated here from `web/app/tokens.css`: lowest text contrast is 5.5 to 1, target 4.5 |
| NFR-21 | 4 of 5 new users succeed alone | **Missing** | No user test |
| NFR-22 | Chrome, Firefox and Edge | **Partly** | Checked at three widths in one browser |
| NFR-24 | JSON, UTC, UUID | Done | `api/app.py:430-440`; `test_times_come_back_in_utc` |
| NFR-25 | Automatic checks and deployment | **Partly** | `.github/workflows/ci.yml` is written. It has run **0 times** on GitHub, because this branch is not pushed |
| NFR-26 | Swap a model without changing the gateway | Done | `ml/inference.py:80`, chosen by the manifest |
| NFR-27 | A test for every FR of M5 to M10 | **Partly** | None found for FR-70, FR-76 and FR-77 |
| NFR-28 | Recall at least 0.75 | Done | 0.9257 |
| NFR-29 | Better than the baselines | Done | Text 0.9648 against 0.9191, links 0.9511 against 0.8734 (test PR-AUC, ranges do not overlap) |
| NFR-30 | At most 10 points lost under tricks | **Partly** | Measured. **Target missed: 13.1 points** |
| NFR-31 | Calibration error at most 0.10 | Done | Text 0.0032, links 0.0076 |
| NFR-32 | A second person repeats the training within 0.5 points | **Partly** | A short run repeated Naive Bayes and XGBoost exactly. TF-IDF moved by 0.22 points. TextCNN was not repeated, and not by a second person |
| NFR-33 | Files under 200 MB, memory under 1 GB | Done | 702 MB, measured before the smaller TextCNN reader |
| NFR-34 | 5,000 broken requests, no crash | **Partly** | Hostile tests exist. The run of 5,000 was not made |
| NFR-35 | No internal details in errors | **Partly** | Tests pass. The same run of 5,000 is missing |
| NFR-36 | No known serious holes in packages | **Partly** | `npm audit`: `found 0 vulnerabilities` today. No `pip-audit` in the automatic checks |
| NFR-37 | Nothing pretrained | Done | See section 9 |
| NFR-38 | Training within 12 hours | Done | About 2.5 hours |
| NFR-39 | Security log without private data | Done | `api/security.py:90-93`; `test_security_log_has_no_message_or_key` |

**NFR total: 21 done, 15 partly, 2 missing.** NFR-23 was retired in the SRS.

## 6. Constraints

| ID | Rule | State | Proof or gap |
|---|---|---|---|
| CON-1 | Next.js 14, Tailwind 3, Framer Motion 10 | **Partly** | Next.js 15.5.31, Tailwind 3.4.19, Framer Motion 12.43 (`web/package.json`). Version 14 has critical holes. The Framer Motion change is not in the list for the supervisor |
| CON-2 | Python 3.11, FastAPI | Done | FastAPI 0.169.1 |
| CON-3 | Own text model, own XGBoost | Done | `models/manifest.json` |
| CON-4 | Supabase database and Realtime | **Partly** | Connected, 12 scans stored. Sign-in and live feed not yet used there |
| CON-5 | Netlify, GitHub Actions | **Missing** | Nothing is hosted. The plan is now Vercel and Render (`DEPLOY.md`), which also differs from the SRS |
| CON-6 | Load models once after the check | Done | `api/scoring.py:33-55` |
| CON-7 | 512 tokens, windows | Done | `ml/textcnn_numpy.py:16` |
| CON-8 | No lookups, no visits | Done | Section 9 |
| CON-9 | English only | **Partly** | Goes further on purpose: four languages. Needs the supervisor's approval |
| CON-10 | JSON over HTTPS, no uploads | **Partly** | All true except HTTPS, which needs hosting |
| CON-11 | Final submission May 2027 | Not testable | A date |
| CON-12 | Nothing pretrained | Done | Section 9 |
| CON-13 | Only data whose terms allow academic use | **Partly** | The language detector uses a dataset with "No licence stated on the dataset page" (`langid` in `dataset_manifest.json`) |

**Constraints: 6 done, 5 partly, 1 missing, 1 not testable.**

## 7. Business rules

| ID | Rule | State | Proof |
|---|---|---|---|
| BR-01 | Weighted score | Done | `ml/inference.py:197` |
| BR-02 | Malicious only above the limit | Done | `ml/inference.py:177`; `test_a_score_equal_to_the_threshold_is_not_flagged` |
| BR-03 | Suspicious limit | Done | `ml/inference.py:179` |
| BR-04 | No link: only the text counts | Done | `test_no_url_means_null_score` |
| BR-05 | Highest link counts | Done | `ml/inference.py:139` |
| BR-06 | Highest window counts | Done | `ml/inference.py:74` |
| BR-07 | Scores 0 to 1, four decimals | Done | `ml/inference.py:102, 142` |
| BR-08 | 60 scans a minute | Done | `api/app.py:418-421` |
| BR-09 | Old key stops at once | Done | `api/db.py:135-142` |
| BR-10 | Key sees own organisation only | Done | `..._002_rls.sql:35-46` |
| BR-11 | IP address only as keyed hash | Done | `api/security.py:37` |
| BR-12 | 25 rows | Done | `audit-log.tsx:9` |
| BR-13 | Alert closed only by the user | Done | `scan-desk.tsx:184-185` |
| BR-14 | Links from the text and the list | **Partly** | `ml/inference.py:163`. Bug B1 |
| BR-15 | Definitions of the figures | Done | `api/db.py:154-156` |
| BR-16 | UTC | Done | `api/db.py:53` |
| BR-17 | Submitted content is never run or opened | Done | FR-47, FR-57 |
| BR-18 | A failure never gives a verdict | Done | FR-53. No path from a failure to "Safe" was found |
| BR-19 | Low confidence is never Safe | Done | `ml/inference.py:179`, and the database refuses it too (`..._001_schema.sql:51`) |
| BR-20 | Nothing pretrained | Done | Section 9 |
| BR-21 | Registered data with known terms | **Partly** | All registered. One has no stated licence (CON-13) |
| BR-22 | Test sets once for each version | **Partly** | The log shows one opening for `v1` and one for `v2`. But 43 of the 229 newest links were scored by a trial version first. This is written in the model card |
| BR-23 | Links split by site | Done | `s3_clean_split.py:288-293` |

**Business rules: 20 done, 3 partly.**

## 8. The numbers

### Data (`ml/reports/data.json`)

| Set | Messages | Malicious | Links | Malicious links |
|---|---|---|---|---|
| Training | 42,450 | 4,765 | 145,870 | 69,747 |
| Validation | 9,085 | 1,020 | 31,259 | 14,962 |
| Test | 9,106 | 1,023 | 31,258 | 14,889 |
| Live sender | 1,240 | 140 | | |
| **Total** | **61,881** | **6,948 (11.2%)** | **208,387** | **99,598 (47.8%)** |

Another 229 newest OpenPhish links are only for testing. 107 of them are on a site that is also in the training links, so the figure for new sites is reported apart.

Messages by language: English 48,619, Arabic 4,473, Urdu 4,395, Roman Urdu 4,394. In each, 11% to 12% are malicious.

### Results on the same 9,106 test messages

| Measure | `v1`, released | `v2`, not released |
|---|---|---|
| Accuracy | 90.40% | 98.18% |
| Precision | 54.27% | 92.13% |
| Recall | 92.57% | 91.59% |
| False alarms | 9.87% (798 of 8,083) | 0.99% (80 of 8,083) |
| F1 | 0.6842 | 0.9186 |
| PR-AUC | 0.9405 | 0.9494 |
| Caught / missed | 947 / 76 | 937 / 86 |
| Recall English | 96.21% | 95.83% |
| Recall Arabic | 81.58% | 80.26% |
| Recall Urdu | 80.77% | 76.92% |
| Recall Roman Urdu | 78.21% | 74.36% |
| Worst loss under a trick (padding) | 13.10 points | 13.78 points |
| Recall over all tricks together | 0.8974 | 0.8769 |

A model that always says "safe" would have 88.8% accuracy. So never quote accuracy alone.

`v2` uses the same trained models as `v1`. Only the link weight and the limits changed. That is why the text and link rows are equal in both report files.

Models alone, `v1`: TextCNN 93.9% accuracy, 65.3% precision, 96.7% recall. XGBoost 90.6% accuracy, 91.1% precision, 89.0% recall. Newest links: 75.1% of 229 caught, 54.8% of the 115 on sites not seen before.

A question to expect: TF-IDF is slightly **better** than TextCNN on the test (PR-AUC 0.9677 against 0.9648, recall 97.3% against 96.7%). The ranges overlap. TextCNN was chosen on validation data: the two were within 0.01, so the written rule took the faster one (11.62 ms against 14.35 ms). Changing the choice after seeing the test would break the rule.

### Why `v2` is blocked

SRS FR-77, Table 3.64 "Gate Model Replacement", word for word:

> A new model version shall replace the deployed version only when (a) it meets NFR-05, NFR-07 and NFR-28 on the frozen standard test set, (b) its recall on the robustness set is not lower than that of the deployed version by more than 2 percentage points, and (c) a team member other than the trainer approves the release in the repository.

| Condition | Needed | `v2` | Met |
|---|---|---|---|
| (a) NFR-05 accuracy | at least 80% | 98.18% | Yes |
| (a) NFR-07 false alarms | at most 10% | 0.99% | Yes |
| (a) NFR-28 recall | at least 0.75 | 0.9159 | Yes |
| (b) Recall under tricks | at least 0.8974 - 0.02 = 0.8774 | 0.8769 | **No, by 0.0005** |
| (c) Approval by the other member | yes | not given | No |

`v2` loses 2.05 points and 2.00 are allowed. The SRS does not say how the tricks are added up. The code takes all changed messages of all tricks together (`ml/s10_robust.py:62`). That way was fixed before `v2`, so it must not be changed now to let `v2` pass.

### Wrong, outdated or unclear statements

The main results in `README.md`, `REPORT.md`, `HANDOFF.md`, `vault/Models.md` and `vault/Viva prep.md` agree with the report files. The public site reads its figures from the report files, so it shows no typed-in result. These need a correction:

| Where | It says | Correct |
|---|---|---|
| `REPORT.md:16` | "61 of the 63 tasks ... 97%" done | This is the team's own task list. By the SRS: 74% fully, 86% with half credit |
| `REPORT.md:24` | "look-alike letters are handled" | They are not replaced. This trick costs 6.8 points of recall |
| `REPORT.md:76-78` | TextCNN was chosen by PR-AUC | PR-AUC was a tie by the rule. Speed decided |
| `REPORT.md:132`, `:134` | A phishing link alone: 90.5% and 83.5% | The only stored figures are 90.1% and 83.2% (`v2` folder, `comparison_v2.json`) |
| `web/app/(site)/security/page.tsx:40` | "Characters without width are removed before scoring" | True for the words, not for finding links (bug B1) |
| `HANDOFF.md:16`, `:17`, `:20` | 122, 18 and 9 tests | 162, 39 and 15 |
| `WORKFLOW.md:170-172` | 267, 18 and 9 passed | 351, 39 and 15 |
| `docs/SRS-v1.4-changes.md:80-81` | GitHub Actions not built; Next.js 14.2.35 | The file is written but never ran; Next.js is 15.5.31. Vercel and Render in place of Netlify, and Framer Motion 12, are missing from the list |
| `HANDOFF.md:84`, `vault/Open items.md:32`, `CHANGES.md:50` | Still on Next.js 14 | Done in this branch |
| `ml/reports/robustness_v1.json`, "Invisible characters" 0.0 loss | Correct for words | The trick was never put into a link, so it does not show bug B1 |

## 9. Confirmed bugs and security

| # | Weight | Where | What happens | Fix |
|---|---|---|---|---|
| **B1** | **High** | `ml/inference.py:166` | One invisible character inside `http`, or a full-width letter, hides the link from the link model. Run with `v1`: a neutral sentence with a phishing link gives **Malicious 0.4578**. With a zero-width space in `http` the same message gives **Safe 0.0**, "No URL", no low-confidence note. | `extract_urls(normalise(message))`. Add one test for each form. This changes only messages with such characters, but say that the evaluation was made before it |
| B2 | Medium | `ml/common.py:26` | A link without `http` or `www` (`evil.example/login`), or with `ftp://`, is not seen as a link. The screen then says "The message has no link to check", which is false. The text model often still reacts, but a neutral text with an `ftp://` link gave Safe | Say it as a limit today. Later: also accept `name.ending/path` and use low confidence |
| B3 | Medium | `ml/s11_release.py:127-128` | The release gate is skipped when no evaluation file exists: the list of checks is empty, and an empty list counts as passed. Nothing on GitHub reads the gate, and `render.yaml` would host any changed model once the tests are green | Stop when a report is missing. Add a test that reads `release_checks` and the approval in `models/manifest.json` |
| B4 | Medium, process | `models/manifest.json` | `v1` is in use, but "second_member_approval" is "pending". SRS FR-77 (c) asks for it | Hammas reads the cards and records his decision |
| B5 | Low, this folder only | `web/node_modules` | `three` is not installed, so the type check and a build fail | `npm ci` in `web/` |

B1 is not a broken check that shows Safe. It is a link that is never checked, and the user is not told. For the panel this is the same promise, so fix it before the demo if there is time, or do not show that trick on a link.

**Searched and found clean:**

- **Visits to submitted links:** none. The API contacts only Supabase Auth and the database. The live sender downloads the OpenPhish list, not its links. A test blocks every network call while real models score a link to `169.254.169.254`.
- **A failure shown as Safe:** none found. Missing model, slow model, broken score, full service and lost database all give 503 without a verdict.
- **One organisation reading another's rows:** not possible through the API, the public key, a new account or a forged profile field. Tested on a real PostgreSQL. On the online project it was only checked by hand.
- **Secrets in Git history (the repository is public):** no real one in any branch. The only matches are made-up test addresses in `53bc2a1` (`api/tests/test_api.py`, `api/tests/test_db.py`) and `c1e5ea3` (`.github/workflows/ci.yml`). This was a search for known patterns, not a full scanner.
- **Raw data in Git history:** no dataset file. The model reports quote a few masked messages from the public SMS set.
- **Pretrained parts:** no such library, download or file. Hugging Face appears once, as an address for downloading **datasets** (`ml/s1_manifest.py:16`).

## 10. Mail Guard

**Being built now.** Judged only from `docs/MAIL-GUARD.md`; the lead updates this part.

- It watches one mailbox, scores new mail, moves dangerous mail to Spam or the Bin, and checks whether a mail was changed on the way.
- It is not in SRS v1.3 and is not in the counts above. It needs the supervisor's approval: `GOAL.md` lists Gmail plug-ins as out of scope, and SRS 6.9 says there is no email-client plug-in.
- The design keeps the main rules: a failed check is never Safe, no link is opened, nothing is erased for good.
- It finds links with the same function, so bug B1 affects it too.

## 11. What is missing, and how much it weighs

The weights are a judgement, not a measurement. They are points out of 100 for the whole project.

| Missing or unfinished | Weight | Who |
|---|---|---|
| Hosting with HTTPS, and speed and availability measured there (NFR-01, 02, 10, 18, CON-5) | 5 | Team, needs accounts |
| Tests with real users and other browsers, and the clinic questionnaire (NFR-21, 22) | 4 | Team |
| Real messages in Roman Urdu, Urdu and Arabic | 3 | Both |
| A better version that passes the gate: precision and padding (NFR-30, FR-77) | 3 | Team |
| Operator account on Supabase, then sign-in, live feed and recovery checks (FR-07, FR-40, NFR-03, 17) | 2 | Abdullah, minutes |
| Security runs: 5,000 broken requests, web scanner, `pip-audit` (NFR-12, 34, 35, 36) | 2 | Team |
| Automatic checks running on GitHub, with the release gate (NFR-25, 27) | 1 | Push the branch |
| Test set of newer messages (FR-66, FR-74, NFR-06) | 1 | Team |
| More TextCNN trials, and training repeated by the second member (FR-70, NFR-32) | 1 | Hammas |
| Approvals: SRS changes by the supervisor, `v1` by Hammas, licence of the language data | 1 | Both |
| Extension tried in a real Chrome; bugs B1 to B3 | 1 | Team |
| **Total still open** | **about 24** | |

By this judgement about three quarters of the whole project is finished, which agrees with the count of requirements.
