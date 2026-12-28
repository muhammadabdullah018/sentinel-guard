# Sentinel-Guard SRS: changes proposed for version 1.4

**Status: Proposed, needs supervisor approval.** The user approved these on 2026-12-28. The supervisor, Ms. Umme Sadima, has not approved them yet. SRS v1.3 stays in force until then.

## Why

SRS v1.3 analyses English only. The team wants the tool to help people in Pakistan, who receive scam messages in Urdu, Roman Urdu and Arabic as well. The other additions make the AI work visible, which answers committee comment C-2.

## 1. Four languages

| Item | v1.3 text | Proposed v1.4 text |
|---|---|---|
| Table 1.1, out of scope | "Languages other than English for message analysis." | Remove. Add in scope: "Message analysis in English, Urdu, Roman Urdu and Arabic. Other languages are out of scope and are marked low confidence." |
| CON-9 | "Message analysis is limited to English-language text." | "Message analysis is limited to English, Urdu, Roman Urdu and Arabic." |
| AS-2 | "Submitted messages are mainly in English." | "Submitted messages are mainly in English, Urdu, Roman Urdu or Arabic." |
| FR-54, acceptance 1 | "A sample of non-English messages yields low_confidence = true." | "A sample of messages in unsupported languages yields low_confidence = true." |
| FR-54, requirement | Low confidence depends on the unknown-word rate and the number of known words. | Add: "or the detected language is not supported, or its probability is below the limit set on validation data." |
| FR-64 | Removes records that are "outside the analysed scope (non-English text, non-URL strings)" | "outside the analysed scope (text in unsupported languages, non-URL strings)" |
| UI-8 | "Interface text shall be in English; no localisation is in scope (CON-9)." | "Interface text shall be in English; no localisation is in scope. Submitted messages shall be shown in their own script and direction." |
| Section 6.9, limitation 1 | "Message analysis covers English only; other text is flagged low-confidence rather than analysed." | "Message analysis covers English, Urdu, Roman Urdu and Arabic. Urdu and Arabic training text is machine translated and Roman Urdu is converted from it, so real accuracy may be lower than the test shows." |
| Table 4.15 | No Urdu, Roman Urdu or Arabic source | Add: "SMS Spam Multilingual Collection: spam as malicious (1), ham as legitimate (0). Spam is used as a stand-in for phishing." |
| FR-66 | Text split "stratified by label" | "stratified by source and label, grouped so that translations and near copies of one message share a split" |

## 2. Language detector

| Item | v1.3 | Proposed v1.4 |
|---|---|---|
| M6, new requirement | None | "The system shall detect the language of each message with a classifier trained by the team from default values, and return `language` and `language_confidence`." |
| FR-32, FR-39 | Response and event fields | Add `language` and `language_confidence` |
| Table 4.13, models | Two trained models | Three: text model, URL model, language detector |

## 3. Model Lab and Evasion Lab

| Item | v1.3 | Proposed v1.4 |
|---|---|---|
| UI-1 | "All four screens shall share a persistent sidebar with the entries Threat Scan, Live Dashboard, Audit Log and System Config" | "All five screens shall share a persistent sidebar with the entries Threat Scan, Live Dashboard, Audit Log, System Config and Model Lab" |
| New requirement | None | "Model Lab shall show the datasets, baselines, test results by language, calibration, thresholds and limits of the released models. All numbers shall come from the released report." |
| New requirement | None | "Evasion Lab shall score a message before and after a chosen trick from Table 6.12. These scores shall not be stored." |
| Table 5.6 | API-1 to API-3 | Add `GET /lab/report` and `POST /lab/evade`, for the signed-in operator |

## 4. Live sender

| Item | v1.3 | Proposed v1.4 |
|---|---|---|
| New tool | None | "A demonstration tool shall send fresh OpenPhish links and set-aside messages to `/scan` at 20 a minute or fewer, and store the true answer in `stream_truth`. It shall download the OpenPhish list only and never open a listed link." |
| Section 4.4 | Tables in the data design | Add `stream_truth` (`event_id`, `org_id`, `is_malicious`, `source`) |

## 5. Chrome extension

| Item | v1.3 | Proposed v1.4 |
|---|---|---|
| Section 6.9, limitation 3 | "The system is used through its JSON API; there is no browser or email-client plug-in" | "The system is used through its JSON API. A Chrome extension acts as one API consumer (UC-02). There is no email-client plug-in." |

## Open decisions settled by the team

These were marked TBD in Appendix B. The full list is in `GOAL.md`.

| TBD | Decision |
|---|---|
| TBD-01 | Message text is stored and wiped after 30 days. The hash and scores stay |
| TBD-02 | A second, lower Suspicious threshold |
| TBD-03 | Offset and limit, 25 rows a page |
| TBD-04 | Current month |
| TBD-05 | Comments dropped |
| TBD-07 | Limits as proposed; one malformed URL rejects the whole request |
| TBD-09 | A failed database write returns 503 `storage_unavailable` |
| TBD-14 | One operator login through Supabase Auth |
| TBD-17 | `X-API-Key` |
| TBD-18 | Encrypted for reveal, hashed for lookup |

## Differences from v1.3 the supervisor should know about

| v1.3 says | What was built | Reason |
|---|---|---|
| 30 random trials for TextCNN | 4 trials, 4 hours at most | Training runs on a laptop CPU. The reduction is logged |
| ISCX-URL2016, PhishTank and Kaggle URL data | PhiUSIIL, Common Crawl and OpenPhish | PhiUSIIL already draws on PhishTank and OpenPhish. Kaggle needs a login |
| Table 4.15: CEAS 2008 left out unless TBD-12 decides otherwise | Its normal mail is used as safe text (16,999 messages). Its spam is not used | TBD-12 decision: spam is not phishing, so only the safe side is taken from the mail sets. **Please confirm.** Known cost: CEAS mail causes 466 of the 798 false alarms on the test set |
| Temporal text test set (newest Nazario year) | Not built. Only links have a temporal test | Left out of the build plan. The mail dates are there (2015 to 2022), so the newest year can be held back in the next version |
| URL length and symbols counted on the full link | Counted after removing `www.` and a lone final `/` | Every safe link in PhiUSIIL starts with `www.`, which would be a shortcut |
| Deployment on Netlify and GitHub Actions | Not built yet | Planned for MS-4 |
| CON-1: Next.js 14.x | Next.js 14.2.35, reachable from this laptop only | Version 14 has critical security notices that are fixed only from 15.5.29 (`npm audit`, 2026-12-28). **Proposed: allow Next.js 15.5.29 or later before any public deployment** |
