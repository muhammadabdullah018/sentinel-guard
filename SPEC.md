# Specification

Exact contracts for the build. IDs such as FR-31 point to SRS v1.3 in `docs/`. Items marked **[1.4]** are approved by the user but still need supervisor approval.

## 1. Structure

```
FYP Project/
  CLAUDE.md GOAL.md SPEC.md DESIGN.md PLAN.md PHASE.md
  requirements.txt  .env.example  .env (ignored)
  vault/                 Obsidian vault
  docs/                  SRS PDF, SRS-v1.4-changes.md
  ml/
    data/raw/            untouched downloads (ignored)
    data/clean/          cleaned and split parquet (ignored)
    data/manifest.json   written here, copied to models/ on release
    common.py            normalise, tokenise, URL extraction. Shared with the API
    urlfeat.py           17 URL features. Shared with the API
    s1_manifest.py  s2_translit.py  s3_clean_split.py
    s4_langid.py  s5_text.py  s6_url.py  s7_textcnn.py
    s8_select.py  s9_evaluate.py  s10_robust.py  s11_release.py
    reports/             logs, metrics JSON
  models/                manifest.json, model files, model cards
  api/                   app.py, scoring.py, db.py, security.py, tests/
  supabase/migrations/   database tables and rules, applied in order
  web/                   Next.js dashboard
  extension/             Chrome MV3
  tools/                 live_stream.py, start_demo.ps1
```

`ml/common.py` and `ml/urlfeat.py` are imported by both training and the API. Preprocessing must never be written twice: a mismatch silently ruins accuracy.

## 2. Text preprocessing (`ml/common.py`)

`normalise(text)` (FR-28), in order:
1. Unicode NFKC.
2. Remove zero-width and other format characters (category `Cf`), including U+200C and U+200D. Urdu uses these legitimately, so they must be removed in training and at run time alike.
3. Collapse repeated whitespace and trim.

Do **not** merge Arabic and Urdu letter variants (such as ي and ی): the language detector needs that difference.

`extract_urls(text)`: linear-time pattern, http/https and bare `www.`; 50,000 hostile characters in under 100 ms (FR-35).

`mask(text)`: replace URLs, emails and numbers with `<URL>`, `<EMAIL>`, `<NUM>` before the text model. Count Arabic-Indic and Urdu digits as numbers.

`tokens(text)`: lower-case, Unicode word pattern, keeps the three mask tokens. This is the team tokenizer.

Emails: body only, HTML to plain text, drop headers, quoted replies and signatures where detectable (R-12).

## 3. Data

### Labels

| Source | Use | Label |
|---|---|---|
| Zenodo: Nazario, Nigerian_Fraud | English | malicious 1 |
| Zenodo: Enron, SpamAssasin, Ling, CEAS_08 | English | **legitimate rows only**, 0. Their spam rows are excluded (Table 4.15) |
| SMS Spam Multilingual: `text`, `text_ur`, `text_ar` | English, Urdu, Arabic | spam 1, ham 0 (spam used as a stand-in for phishing, state this everywhere) |
| Roman Urdu made from `text_ur` | Roman Urdu | same label and same group id as its source row |
| Mendeley tri-class Arabic | Arabic | Phishing 1, Valid 0, Spam excluded. Only if its licence allows |
| `ml/data/raw/real_roman_urdu.csv` | Roman Urdu | **test only** |
| PhiUSIIL | URL | **its label 1 means legitimate and 0 means phishing: invert it** |
| OpenPhish | URL | malicious 1. Today's snapshot is the temporal test set, never training |

Confirm column names and label meanings from each file before use. English legitimate mail must not come from one source only, or the model learns the source.

### Splits
- Remove exact duplicates by SHA-256 of the normalised text or URL, across sources, before splitting.
- Text: 70/15/15, stratified by label and language, **grouped by source row** so all translations of one message share a split. Do the same for Mendeley's translated emails.
- URL: 70/15/15, stratified by label, **grouped by registered domain** using the Public Suffix List (`tldextract` with its bundled list, no network).
- Any URL that appears in a text validation or test message is removed from URL training.
- Reserve a `stream` split (about 2% of text) before training for the live sender. It is neither training nor test data.
- Seed `231154` everywhere, recorded in the manifest.

`s3_clean_split.py` must fail if any hash, group or registered domain appears in two splits (NFR-09).

### Manifest entry per file (FR-63)
`id, source_url, licence, access_date, files[{name, sha256, bytes}], rows_in, rows_removed_by_rule, rows_out`. Training refuses files that are not listed.

## 4. Models

All seeds, settings and validation scores are appended to `ml/reports/experiments.jsonl`.

### 4.1 Transliterator (data building only)
Learned from Roman-Urdu-Parl pairs: keep sentence pairs with equal word counts, align by position, keep the most frequent Roman form for each Urdu word. Unknown words use a character mapping learned from the same pairs. Report word accuracy on the held-out `rup_test.csv`.

### 4.2 Language detector [1.4]
- Classes: `en`, `ur`, `roman_ur`, `ar`, `other`.
- Model: character 1-4-gram TF-IDF with logistic regression, at most 100,000 features.
- Data: papluca for `en`, `ur`, `ar`. `other` is the remaining 17 languages, downsampled. `roman_ur` comes from Roman-Urdu-Parl.
- Add short snippets (3 to 12 words) cut from training rows, because scans are often short.
- Output: language and probability. `other`, or probability below the limit chosen on validation, means low confidence.

### 4.3 Text model
One model covers all four languages.

| Model | Role | Settings searched |
|---|---|---|
| Majority class | Reference | none |
| Multinomial Naive Bayes | Baseline | alpha 0.01, 0.1, 0.5, 1 |
| TF-IDF + logistic regression | Candidate A | C 0.01, 0.1, 1, 10; word n-grams (1,1) or (1,2); 50,000 or 100,000 character features (3-5-grams) |
| TextCNN | Candidate B | 4 trials from SRS Table 4.17 (SRS plans 30; log the reduction) |

- Class weight balanced, and languages weighted so English does not dominate.
- TextCNN: vocabulary 30,000 from training only, length 512, embedding 128, widths 3/4/5 with 100 filters, dropout 0.5, Adam, batch 64, early stopping on validation PR-AUC with patience 3, positive-class weight. PyTorch default random initialisation. Total time limit 4 hours.
- Long messages (TextCNN only): windows of 512, step 448, take the maximum (FR-34).

### 4.4 URL model
Features, in SRS Table 4.19 order: entropy, length, special-character count, special-character ratio, raw IP host (dotted, decimal, hex, IPv6), subdomain levels, TLD risk tier, HTTPS flag, estimated domain age, dot and hyphen counts in host, digit ratio, path and query size, `@` before host, Punycode host, explicit port, keyword count (list from training only), shortener host.

- Baseline: standardised logistic regression. Proposed: XGBoost, up to 30 random trials from Table 4.17, early stopping after 50 rounds.
- Features 10 to 17 stay only if they raise validation PR-AUC.
- **Shortcut check (R-14), required:** compare safe and phishing URLs on path presence, `www.` and HTTPS. Train length-only and HTTPS-only models. If either scores close to XGBoost, the safe URLs are too uniform: add safe URLs with paths from legitimate emails and Common Crawl, then repeat.

### 4.5 Calibration, selection, thresholds
- Calibrate with Platt or isotonic, whichever has the lower validation Brier score (FR-71).
- Select the highest validation PR-AUC. Within 0.01, take the faster model. It must beat the baseline, otherwise deploy the baseline (FR-72). Never change this rule after seeing results.
- Link weight and Malicious threshold, from `v2` (`choose_limits` in `ml/s8_select.py`): try link weights 0.05 to 0.5 and limits 0.05 to 0.9 on validation. Keep settings with at most 2% false alarms, at least 90% recall and at least 80% of bare phishing links called Malicious, then take the best F1 of the complete verdict, where plain malicious messages and the same messages hidden in harmless text count equally. The whole table goes to `ml/reports/limit_table.csv`. `v1` used equal weights and the lowest limit with at most 10% false alarms.
- Suspicious threshold: highest value that flags at least 95% of malicious validation items. If Suspicious is not below Malicious, set it just below and record it.
- Out-of-vocabulary limit: 99th percentile on validation (FR-73). Minimum known words: 3.

### 4.6 Evaluation (FR-74, once per version)
For the text branch, URL branch and composite: confusion matrix, precision, recall, F1, FPR, FNR, ROC-AUC, PR-AUC, accuracy, balanced accuracy, ECE, and 95% bootstrap intervals (1,000 resamples).

Report **per language**, plus the temporal URL set (recall only, since OpenPhish has no safe links) and the real Roman Urdu set with its sample size. Save error examples with personal details removed.

### 4.7 Robustness (FR-75, Table 6.12)
Look-alike letters, zero-width characters, l33t spelling, benign padding, `@` trick, encoded IP, extra subdomains, shortener, percent-encoding. The same functions power Evasion Lab.

### 4.8 Release (FR-76)
`models/manifest.json`: version, dataset ids, seed, settings, metrics, thresholds, limits, and SHA-256 of every file. XGBoost as JSON, TextCNN as `state_dict`, trained with PyTorch and read by the API with our own strict numpy reader (`ml/textcnn_numpy.py`), which gives the same scores to 4 decimals and refuses anything but plain weights, scikit-learn objects as joblib loaded only after the hash matches. One model card per model. All files under 200 MB.

## 5. API

FastAPI, one worker. Models load once at start-up after hash checks (FR-58).

### 5.1 `POST /scan`
Order of checks, first failure wins:

| Step | Failure |
|---|---|
| 100 requests open, or 20 bodies from one address at once | 503 `busy` + `Retry-After` |
| Body over 256 KB, by header or while reading | 413 |
| Body not complete after 15 s | 408 `body_too_slow` |
| Not `application/json`, or compressed | 415 |
| Client over 20 failed keys in 60 s | 429 + `Retry-After` |
| Missing, unknown or revoked key | 401 |
| Key over 60 requests in 60 s | 429 + `Retry-After` |
| Invalid JSON | 400 |
| Message not 1 to 50,000 characters, over 20 URLs, URL over 2,048 characters, malformed URL | 422, naming the problem |
| A model is missing, fails, or takes over 5 s | 503 `analysis_unavailable` |
| Event cannot be stored | 503 `storage_unavailable` |

Request: `{"message": "...", "urls": ["..."]}`

Response 200:
```json
{
  "event_id": "uuid",
  "verdict": "Safe | Suspicious | Malicious",
  "nlp_score": 0.0,
  "url_score": null,
  "composite_score": 0.0,
  "low_confidence": false,
  "urls_truncated": false,
  "language": "roman_ur",
  "language_confidence": 0.0,
  "indicators": {"text": ["..."], "url": ["..."]},
  "nlp_model_version": "text-v1",
  "url_model_version": "url-v1",
  "processing_time_ms": 0
}
```
`language` and `language_confidence` are **[1.4]** additions.

Rules:
- URLs analysed = `urls` plus those found in the message, first 20. More than 20 found in the message sets `urls_truncated`.
- With URLs: `composite = w_nlp * nlp + w_url * url`. Without: `composite = nlp` and `url_score` is null.
- `url_score` is the highest single-URL score. Scores have 4 decimals.
- Malicious if composite is **strictly greater** than the Malicious threshold. Otherwise Suspicious if composite is at least the Suspicious threshold, or `low_confidence`, or `urls_truncated`. Otherwise Safe.
- `low_confidence`: unknown-word rate over the limit, fewer than 3 known words, language `other`, or detector confidence below its limit.
- Text reasons: top 3 n-grams by coefficient times value. URL reasons: top 3 features from XGBoost `pred_contribs`.
- Both branches run at the same time in threads (FR-29). A thread cannot be killed, so a slow branch is abandoned and must not block the next request.

Errors are always `{"error_code": "...", "message": "..."}` and never contain paths, library names, SQL, keys or submitted text (FR-61).

### 5.2 Other endpoints

| Endpoint | Auth | Purpose |
|---|---|---|
| `GET /health` | none | 200 `ready` with model versions, or 503 `not_ready`. Nothing else |
| `GET /events?offset&limit&q&verdict&from&to` | API key | JSON array, newest first, limit at most 100, total in `X-Total-Count` |
| `GET /events/export` | API key | CSV of every matching row, formulas neutralised (FR-16) |
| `GET /settings`, `PUT /settings` | operator | Thresholds and weights. Weights must sum to 1, Suspicious below Malicious |
| `GET /keys/active`, `POST /keys/regenerate` | operator | Reveal and replace the key. The old one stops at once |
| `GET /usage` | operator | Calls this month and 14 daily counts |
| `GET /lab/report` | operator | Released metrics for Model Lab [1.4] |
| `POST /lab/evade` | operator | Message plus trick name; returns before and after scores. Not stored [1.4] |

Operator endpoints take the Supabase access token, checked with Supabase Auth, and read `org_id` from `app_metadata`.

### 5.3 Security and logs
- `X-Frame-Options: DENY` on all responses. HSTS on HTTPS responses (not visible on localhost, say so if asked).
- Client IP stored only as HMAC-SHA-256 with a secret from `.env`.
- `CLIENT_IP_HEADER` names the header with the visitor's address behind a host's proxy. Empty means the socket address.
- At most 2 scans, 2 exports and 4 pages of events at once. The others wait up to 10 s or get 503, never a verdict.
- The connection to a remote database is always encrypted.
- One JSON log line for each 401, 408, 413, 415, 422, 429 and 503: time, reason, endpoint, hashed IP. Never message text or keys.
- Rate limits live in memory. Mark with `shortcut: single worker only, move to a shared store when scaling`.

## 6. Database (Supabase PostgreSQL)

| Table | Columns |
|---|---|
| `organizations` | `org_id` PK, `name`, `created_at` |
| `api_keys` | `key_id` PK, `org_id` FK, `key_hash` unique, `key_encrypted`, `status` (`active`, `revoked`), `created_at`, `revoked_at`. One active key per organisation (partial unique index) |
| `detection_settings` | `org_id` PK, `malicious_threshold`, `suspicious_threshold`, `w_nlp`, `w_url`, `updated_at`, with CHECK constraints |
| `scan_events` | `event_id` PK, `org_id` FK, `created_at`, `payload_hash`, `payload_text` null, `nlp_score`, `url_score` null, `composite_score`, `verdict`, `low_confidence`, `urls_truncated`, `language`, `language_confidence`, `indicators` jsonb, `nlp_model_version`, `url_model_version`, `source_ip_hash` |
| `stream_truth` [1.4] | `event_id` PK FK, `org_id`, `is_malicious`, `source` |

Indexes: `(org_id, created_at desc)`, `(org_id, verdict)`, full text on `payload_text` with the `simple` configuration, because it must work for Urdu and Arabic.

Access:
- The API connects as its own role `sentinel_api`, which cannot bypass RLS, and runs `set local app.org_id` in each transaction. Policies compare `org_id` with that setting.
- A `security definer` function turns a key hash into an `org_id`, because the organisation is unknown before the key is checked.
- The dashboard reads as the logged-in operator. Policies compare `org_id` with `app_metadata.org_id` in the token.
- RLS is on for every table. The anonymous role gets nothing. The service-role key is not used by the running app.
- `scan_events` is added to the `supabase_realtime` publication.
- A daily `pg_cron` job sets `payload_text` to null after 30 days.

`.env.example`: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `DATABASE_URL_ADMIN` (migrations only), `DATABASE_URL_API`, `KEY_ENCRYPTION_SECRET`, `IP_HASH_SECRET`. This laptop may not reach the direct IPv6 database host; use the session pooler address if so.

## 7. Dashboard

Next.js 15 (15.5.29 or later, because version 14 has critical security notices), React 19, TypeScript, Tailwind 3, Framer Motion 12, Lenis 1.3.x for smooth scroll, Supabase client. The browser never receives the API key except on explicit reveal: scans go through a Next.js server route that adds it. On a host, `SENTINEL_API` is the https address of the API.

Sign-in: email and password, or GitHub through Supabase Auth. An account without `app_metadata.org_id` reaches only the public pages and `/no-access`.

CSP by middleware with a nonce per response: `script-src 'self' 'nonce-...'`, no `unsafe-inline` for scripts, `connect-src` limited to self and the Supabase project over https and wss.

### Screens

| Screen | Content |
|---|---|
| Login | One operator. Plain form |
| Threat Scan (SCR-1) | Message area, URL area (one per line), Initiate Scan, verdict banner, "NLP Threat Score" and "URL Risk Score" bars, detected language, reasons, four sample buttons |
| Malicious overlay | Full screen, closes only when dismissed (BR-13), traps focus, then the form resets |
| Live Dashboard (SCR-2) | Total scans, flagged, detection rate, composite risk score (current UTC day, BR-15), connection indicator, feed, verdict and date filters applied in the browser, running accuracy |
| Audit Log (SCR-3) | 25 per page, server-side search, detail pane, CSV download |
| System Config (SCR-4) | Masked key, reveal, regenerate with confirmation, threshold slider with plain explanation, weights, usage card with 14-day sparkline |
| Model Lab [1.4] | Data sources, baseline comparison, per-language results, confusion matrices, calibration chart, thresholds, limitations |
| Evasion Lab [1.4] | A section of Model Lab: pick a trick, see text and score before and after |

Every screen has loading, empty and error states. Each error states the cause and what to do. "No URL" replaces a missing URL score. A dropped connection recovers without reloading (NFR-17).

### Design
`DESIGN.md` is the design contract: "Forensic desk" with a UV-lamp signature, a lit world and a night world, measured colours, type, motion tokens, hover behaviour and Lenis smooth scroll. Put the tokens in one file, `web/app/tokens.css`, and expose them through the Tailwind theme.

## 8. Live sender (`tools/live_stream.py`) [1.4]

Downloads the OpenPhish list (the list only, never a listed site), mixes those links with `stream` messages, and posts at most 20 a minute to `/scan`. It writes the true label to `stream_truth`. The dashboard shows running recall on phishing links and the false-alarm rate on safe messages, with counts. Skip any URL whose hash is in the training data. If OpenPhish is unreachable, use the saved snapshot and say so in the output.

## 9. Chrome extension [1.4]

Manifest V3, plain JavaScript. Permissions: `contextMenus`, `storage`, `sidePanel`, host access to `http://localhost:8000/*`. For a hosted service the options page asks for permission for that one https address. Select text, right-click "Scan with Sentinel-Guard", see the verdict, scores and reasons in the side panel. The options page stores the key. Text is inserted with `textContent` only.

## 10. Tests

| Area | Must be proven |
|---|---|
| Preprocessing | Composed and decomposed text score the same; hidden characters do not change the score; `bücher.example` becomes `xn--bcher-kva.example` |
| URL features | Known values for fixed URLs, including decimal IP and `@` |
| Rules | Every column of SRS Appendix E; weights 0.7/0.3 with 0.8/0.2 give 0.62; a score equal to the threshold is not Malicious |
| API | Samples TD-01 to TD-15 in Appendix G; 61st request gets 429; 21st bad key gets 429 |
| Fail-safe | One changed byte in a model file gives 503; a 10 s delay ends within 5.5 s and the next request works |
| No fetching | Sockets blocked while scanning canary URLs: scoring still works and nothing is attempted |
| Data | No shared hash, group or domain across splits; vocabulary has no test-only token |
| Database | Key A cannot read or insert rows for organisation B; event count equals the number of 200 responses |
| Dashboard | Browser check of every screen, script text shown literally, CSV cell `=1+1` stays text |

Tests that need Supabase are skipped with a clear message when `.env` is missing. Never report a skipped test as passed.
