---
tags:
  - sentinel-guard
---

# Decisions

The big decisions are in `GOAL.md`. This page lists the smaller ones made while building.

| Date | Decision | Why |
|---|---|---|
| 2026-12-28 | Work stays on the `master` branch | New repository with no earlier work to protect, and nothing is pushed |
| 2026-12-28 | PhiUSIIL comes from a Hugging Face mirror | UCI sent about 6 KB per second. The official file arrived later and all 235,795 rows matched the mirror |
| 2026-12-28 | Common Crawl page addresses added as safe links | SPEC 4.4 asks for safe links with paths when the shortcut check fails, and it did |
| 2026-12-28 | Safe homepages capped at 50,000 | They all look the same and would drown the others |
| 2026-12-28 | `www.`, a lone final `/` and needless percent codes are ignored in URL features | They do not change the page, and `www.` was a shortcut |
| 2026-12-28 | Messages that differ only in numbers or links, or share their first 30 words, share a split | Stricter than the exact-duplicate rule. It lowers template leakage but cannot rule it out |
| 2026-12-28 | The transliterator rejects spellings that belong to another word | The training corpus has systematic errors |
| 2026-12-28 | Mails are cut at 10,000 characters for training | Keeps memory low; few mails are longer |
| 2026-12-28 | Words that name a mail collection or its owners are removed | They were among the strongest features. The model was learning the corpus. TF-IDF reaches 0.976 PR-AUC on validation without them. An earlier run with them, no longer in the log, gave 0.978 |
| 2026-12-28 | Punctuation is dropped before the text models | Enron and Ling put spaces around punctuation, which gave the source away |
| 2026-12-28 | Every language and label pair has the same total weight in training | English has ten times more rows |
| 2026-12-28 | Platt and isotonic are compared by 5-fold cross-validation inside the validation split | Isotonic always wins on the rows it was fitted on |
| 2026-12-28 | TF-IDF uses the `lbfgs` solver | `liblinear` copies the matrix and ran out of memory |
| 2026-12-28 | `tools/local_supabase.py`: a local stand-in for sign-in, database and live feed | The Supabase project does not exist yet. It allows real tests now and is a fallback without internet. It is not Supabase and says so |
| 2026-12-28 | The live numbers come from `/usage`, then grow with each live event | Supabase returns at most 1,000 rows, so counting in the browser would be wrong on a busy day |
| 2026-12-28 | Long messages are scored in overlapping windows of 128 words, highest window wins, also for TF-IDF | The SRS asks for windows only in fixed-length models. A rehearsal on validation data showed that 2,000 harmless words cut recall from 94% to 48% (read from the screen, no report file was kept). With windows it stays at 82%. The cost is 0.006 PR-AUC |
| 2026-12-28 | `s9` and `s10` can be rehearsed on validation rows | A mistake in the evaluation script can no longer use up the one allowed test |
| 2026-12-28 | The data was not rebuilt after a stricter copy rule was added | The rule finds 1 of 42,450 training rows. Rebuilding would mean retraining everything |
| 2026-12-28 | In the live test only "Malicious" counts as caught | A link sent alone is always at least Suspicious, because there are no words to judge |
| 2026-12-28 | The live sender may follow one redirect, to OpenPhish's own GitHub list | openphish.com sends visitors there |
| 2026-12-28 | HTML is turned into text only when the training data is built | The app receives pasted text. Pasted HTML code is scored as it is |
| 2026-12-28 | The skill `review-animations` was not run | It only starts when a person types `/review-animations` |
| 2026-12-28 | **Early look at part of the newest-links test, to be disclosed** | A trial run of the live sender used the saved OpenPhish list, which is that test set. 43 of its 229 links were scored with the development version (38 called Malicious) before the official evaluation. No model, setting or threshold was changed because of it. The sender now refuses that list until a version is evaluated |
| 2026-12-28 | TextCNN is the released text model | The fixed rule chose it: best validation PR-AUC (0.9719) and also faster than TF-IDF |
| 2026-12-28 | `v1` stays, although made-up Roman Urdu phrases were missed afterwards | Changing the model after seeing results would break our own rule. The weakness is shown in the app |
| 2026-12-28 | The start script keeps the last working dashboard | If a new build fails, for example because another page is unfinished, the demo still starts |
| 2026-12-28 | The dashboard answers on this laptop only (`127.0.0.1`), and Next's image optimiser is off | Next.js 14 has open security notices that are fixed only from version 15.5.29. One allows an attacker to run code on Windows servers. The SRS fixes version 14, so other devices are kept out instead. Do not change this to `0.0.0.0`, above all on public Wi-Fi |
| 2026-12-28 | Public front page at `/welcome`, built by the reviewer session at the user's request (Apple-like, black, white and orange, Geist, glass logo intro) | Its files: `web/app/welcome/*`, `web/components/landing/*`, `web/components/ui/liquid-glass-logo-reveal.tsx`, `web/lib/{utils.ts,exhibits.json}`, `web/public/intro-gate.js`, plus the `[data-world="site"]` block in `tokens.css`. A signed-out visit to `/` now opens `/welcome` (middleware). Rules: skill `sentinel-guard-site-design` |
| 2026-12-28 | The dataset manifest is kept in `ml/reports/dataset_manifest.json` | SPEC puts a copy in `models/`. That folder is sealed by its own hashes since the release, so the copy sits beside the other reports |
| 2026-12-28 | Dependency audit: the open notices are accepted for the local demo | `npm audit`: Next.js 14 (critical) and the postcss inside it (high), see the row about `127.0.0.1`. `pip-audit`: `pillow` and `setuptools`, which the scoring service does not load. Nothing was found in the other packages |
| 2026-12-28 | Speed, feed and memory were measured on the local stand-in | There is no Supabase project yet. The figures are marked as early in [[Models]] |
| 2026-12-28 | The live sender may send links from the newest-links test set after the release | The public OpenPhish list was still the same as the saved test list (235 of 235). The test was already done and nothing is changed from what the demo shows, so the results stand. The sender prints the overlap |
| 2026-12-28 | NFR-03 and NFR-04 were measured by hand in the browser | There is no script for them. How it was done is written beside the figures in `ml/reports/service.json`. The 10,000 test rows were removed afterwards |
| 2026-12-28 | Public site rebuilt as a multi-page scroll story (paper palette, Newsreader + Geist, GSAP), plus a restyled sign-in page, by the reviewer session at the user's request. Replaces the first `/welcome` page | Pages: `/welcome`, `/how-it-works`, `/security`, `/research`, `/about`, `/privacy`, `/terms`, all public in `web/middleware.ts` (`PUBLIC` set). Files: `web/app/(site)/**`, `web/components/site/*`, `web/lib/site-data.ts`, `web/app/login/{page,form}.tsx` (sign-in logic in `actions.ts` unchanged). Every figure is read from `models/report.json` and `ml/reports/service.json`. The dashboard `(desk)` pages are untouched. Rules: skill `sentinel-guard-site-design` |
| 2026-12-28 | Design skills that were not used: `emil-design-eng`, `ux-and-animations`, `animate`, `interrupt-ui`, and the full Impeccable critique | Time. Used instead at the end: `fix-layout-shift`, the Impeccable detector (0 findings) and the `unslop-anything` detector (8 hits, 7 false alarms, 1 fixed) |
| 2026-12-28 | Layout shift on slow 4G was measured at 1280 px, five screens | Highest was System Config 0.052 and Live Dashboard 0.018. Space is now reserved, so they are 0 and 0.001. The usual limit is 0.1 |
| 2026-12-28 | The local stand-in closes a leftover database before it starts | After closing the demo window the old database stayed alive on Windows but could not open connections, and the next start failed |
| 2026-12-28 | The install command has `--index-strategy unsafe-best-match` | Without it, `uv` looks for `idna` on the PyTorch site only and a clean install fails. Both package sites are trusted. Found by installing a clean copy |
| 2026-12-28 | Claude created the free Supabase project `sentinel-guard` in Mumbai and applied `supabase/*.sql` to it, at the user's request | The plan had left this to the user. It costs nothing, Mumbai is the nearest region, and the older project in the account was not touched. The API password and keys were made on the laptop; only hashes and encrypted values were sent |
| 2026-12-28 | `tools/train_myself.py` trains in `.local/my-training`, not in `ml/data/work` | The team can repeat the training before the evaluation without any risk to `v1`. It stops before the evaluation scripts, so the test sets stay closed |
| 2026-12-28 | Found on validation data: 738 of 790 false alarms come from the link score. With a link weight of 0.2 and a limit of 0.222, precision is 87.8% instead of 54.6% and recall 94.9% instead of 93.0% | `v1` is **not** changed. The setting needs a new version, `v2`, with its own single test. The team decides. Details in `REPORT.md`, section 6 |
| 2026-12-29 | Next.js 15.5.31 and React 19 instead of 14 (SRS CON-1) | Version 14 has critical security notices without a fix. Asked for by the user to put the project online. The supervisor must be told |
| 2026-12-29 | Website on Vercel, scoring service on Render, database on Supabase | Vercel cannot run the Python models. Render has a free plan with 512 MB, so the API reads TextCNN with numpy instead of PyTorch. Scores are the same to 4 decimals on 2,718 validation messages |
| 2026-12-29 | GitHub sign-in, and accounts without an organisation see nothing | Easier sign-in without opening the data. Access is given by hand with `supabase/link_operator.sql` |
| 2026-12-29 | A scan that is too slow keeps its place until its thread ends | Otherwise slow scans pile up on a small processor and the host restarts the service. Found by review, with the processor limited to a tenth |
| 2026-12-29 | **`v2` is released as an exception to FR-77**, on Abdullah's decision | FR-77 (b) allows at most 2.00 points less recall under tricks. `v2` is 2.05 points below `v1` (87.69% against 89.74%). In return, false alarms fall from 9.87% to 0.99% and precision rises from 54.27% to 92.13%. Released with `--accept-missed`, so `models/manifest.json` shows the missed check. FR-77 (c), approval by the second team member, is still **pending**, and the supervisor has not been asked. `v2` was not changed after its test. To go back: restore `models/` from the commit before this one |
| 2026-12-29 | Hammas Javed approves `v2` (FR-77 c) | Abdullah reported it in the working session, where both were present. It is not a signature. A comment by Hammas on pull request 1 or 4, from their own GitHub account, would be stronger proof. FR-77 (b) stays missed by 0.05 points, and the supervisor has not been asked |
| 2026-12-29 | The first screen is an Overview. Scanning by hand moved into Model Lab, tab "Try it" | Asked for by Abdullah. SRS UI-1 names Threat Scan as a screen of its own, so this belongs in SRS 1.4. No function was removed. Live Dashboard, Audit Log and Overview follow Mail Guard without a reload |
| 2026-12-29 | The scoring service can run on Vercel beside the website, as a private container (`vercel.json`) | One account and one deployment instead of two. The API has no public address, so only our own server can call it. Both Vercel features are Beta. `render.yaml` stays as the other way |
| 2026-12-29 | `web/middleware.ts` runs on Node.js instead of Edge | The first Vercel build failed: "Edge Runtime is not supported in services". Next.js 15.5 can run it on Node.js with one setting. The checks for sign-in and access did not change |
| 2026-12-29 | The website can have a one-click "Open the dashboard" button (`tools/one_click.py`) | Asked for by Abdullah for showing the project. It signs everybody in to one shared account, so all scans on the website are public while it is on. That account cannot see the API key or change settings. Off without `ONE_CLICK_PASSWORD` |
