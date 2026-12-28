# Goal

## In one sentence

Build a working Sentinel-Guard: paste a message in English, Urdu, Roman Urdu or Arabic and get a Safe, Suspicious or Malicious verdict, with reasons, from models this team trained from scratch.

## Why

The FYP committee made three comments, and the evaluation will be judged against them.

| Comment | What they asked | How the project answers |
|---|---|---|
| C-1 | Do not rely on pretrained models | Every model starts from random or default values and is trained on this laptop |
| C-2 | Show how AI is actually used | Model Lab shows data, baselines, metrics and errors; every scan shows its reasons |
| C-3 | What happens with a virus, bad link or bad packet | No uploads, links never opened, strict limits, 503 instead of a false "Safe" |

SRS v1.3 already removed DistilBERT. The two SRS models are a **text classifier** (TF-IDF with logistic regression, or TextCNN) and **XGBoost** for links.

## Success at the evaluation

Must have:

- [ ] A scan in each of the four languages returns a verdict, two scores and reasons.
- [ ] The text model, URL model and language detector were trained here, with logs, seeds and a dataset manifest.
- [ ] Baselines are compared with the selected models on the same test set.
- [ ] Threat Scan, Live Dashboard, Audit Log and System Config work with Supabase.
- [ ] A new scan appears on the Live Dashboard without a refresh.
- [ ] Hostile input is handled: file upload, oversized body, bad key, script text, internal address.
- [ ] Both team members can explain every model and metric.

Should have:

- [ ] Live sender with fresh OpenPhish links and a running accuracy.
- [ ] Model Lab and Evasion Lab.
- [ ] Results on about 100 real Roman Urdu messages collected by the team.
- [ ] Chrome extension that scans selected text.

## Targets from SRS v1.3

Targets, not results. The app shows the measured number even when a target is missed.

| Measure | Target | SRS |
|---|---|---|
| Accuracy, composite, standard test set | at least 80% | NFR-05 |
| False-positive rate at the Malicious threshold | at most 10% | NFR-07 |
| Recall, malicious class | at least 0.75 | NFR-28 |
| Expected calibration error, each branch | at most 0.10 | NFR-31 |
| Recall loss under evasion tricks | at most 10 points | NFR-30 |
| Scan time, 95th percentile | at most 5 s | NFR-01 |
| Event reaches the live feed | within 5 s | NFR-03 |
| API memory with models loaded | at most 1 GB | NFR-33 |
| Full training run | at most 12 h | NFR-38 |

## Approved additions to the SRS

Approved by the user on 2026-12-28, **not yet by the supervisor**. They go into `docs/SRS-v1.4-changes.md` marked "Proposed, needs supervisor approval".

1. Urdu, Roman Urdu and Arabic messages. This changes CON-9, FR-54, FR-64, UI-8 wording, the scope table and the limitations.
2. A language detector as a third trained model.
3. A fifth screen, Model Lab, containing Evasion Lab. This changes UI-1.
4. A live sender tool for demonstration and fresh-data checks.
5. A Chrome extension acting as an API Consumer (UC-02). It is not an email-client plug-in.

## Settled decisions

| Topic | Decision |
|---|---|
| Demo | From the laptop, with Supabase online |
| Look | "Forensic desk" with a UV-lamp signature and Lenis smooth scroll. See `DESIGN.md` |
| Message text | Stored, wiped after 30 days; hash and scores remain (TBD-01) |
| Suspicious rule | Second, lower threshold (TBD-02) |
| Pagination | Offset and limit, 25 rows per page (TBD-03) |
| Usage period | Current month (TBD-04) |
| Event comments | Dropped (TBD-05) |
| Input limits | 1 to 50,000 characters, 256 KB body, 20 URLs of 2,048 characters, 20 failed keys per minute, 5 s per branch (TBD-07) |
| Database write fails | Return 503 `storage_unavailable`; never return an unlogged verdict (TBD-09) |
| Dashboard access | One operator login through Supabase Auth (TBD-14) |
| Key header | `X-API-Key` (TBD-17) |
| Key storage | Encrypted for reveal, hashed for lookup (TBD-18) |
| Git | Local commits. Published on GitHub from 2026-12-28, at the user's request |

## Out of scope

Pretrained models, LLMs, Gmail or Outlook plug-ins, MCP, a Windows app, file scanning, opening links, WHOIS or DNS, multi-user accounts, automatic blocking, network packet capture.

Left for later milestones (MS-4, MS-5): public deployment, GitHub Actions, the clinic questionnaire, usability tests with real operators, full load tests.

## What would make this a failure

- A number on screen that was not measured.
- A model or tokenizer that came from someone else.
- "Safe" shown when something actually broke.
- Test scores inflated by leakage between splits.
- A demo that cannot be explained by the two people presenting it.
