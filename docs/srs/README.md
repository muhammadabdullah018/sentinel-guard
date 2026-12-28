# How SRS & SDS version 1.4 is written

The Markdown files here are the source. `tools/build_srs.py` makes the Word file and the PDF. Do not edit those two by hand.

## Aim

The SRS must describe the system **as it is built**. Version 1.3 was the plan. Same chapters, same numbering, same academic form, but true and shorter where 1.3 repeats itself.

## Truth, in this order

1. The code on branch `mail-guard` and the report files (`models/report.json`, `models/manifest.json`, `ml/reports/*.json`).
2. `docs/MAIL-GUARD.md`, `docs/AUDIT.md` (its remarks about v1 being released are older than the release of v2), `docs/SRS-v1.4-changes.md`, `DEPLOY.md`, `vault/Decisions.md`.
3. `.v1.3.txt` for wording, structure and everything that did not change.

## Rules

- **Keep every ID that still applies** (FR, NFR, BR, CON, UC, TBD, ADR...). Never give an old ID a new meaning. New functional requirements start at **FR-78**, new business rules at **BR-24**, new constraints at **CON-14**, new use cases at **UC-12**, new non-functional ones at **NFR-40**.
- **Changed:** write what is built, and add the row to the change table (below).
- **Removed:** what is not built leaves the requirement tables. It goes to section 6.9 "Future work" and to the list of retired IDs, with the reason. Never remove something silently, and never remove a requirement because its target was missed: it stays, with the measured value and "Not met".
- **FR-77 keeps its text.** `v2` is released as a recorded exception: recall under tricks is 2.05 points lower than `v1`, 2.00 are allowed. The second member's approval is pending.
- **Never claim an approval.** The supervisor has not approved 1.4. Signature cells stay empty. Cover: "Version 1.4 (proposed)".
- Numbers only from report files, not rounded up. No invented test, user, date or result. Not measured means "Not measured".
- Status words for requirements: `Built`, `Partly built` (say what is missing), `Not met`.
- Plain academic English, present tense, no marketing. No code paths in the requirement texts; a "Verified by" row may name a test file.

New since 1.3, all of it built: four languages; language detector; Model Lab and Evasion Lab; live sender with `stream_truth`; Chrome extension; public website with sign-up and password reset; GitHub sign-in; accounts without an organisation see nothing; migrations closed by default; Mail Guard (mailbox watching, Spam and Bin, change-on-the-way checks, test sender, `mail_log`); numpy scorer without PyTorch; Next.js 15 and React 19; hosting plan Vercel + Render + Supabase instead of Netlify (not deployed yet); GitHub Actions checks; hidden links are found after cleaning.

## Form of the files

- `00-front.md`, `01.md` to `06.md`, `90-appendices.md`. `#` chapter, `##` section, `###` subsection. Tables are normal Markdown pipe tables with a line `Table 3.12. Title` just above. Figures: `![Figure 4.1. Title](figures/fig-4-1.png)`. No HTML. Line breaks inside a cell: ` ; `.
- **One table per functional requirement is too long.** Per module use one table: ID, Requirement, Acceptance, Status, Verified by.
- Each writer puts own changes in `changes-<n>.md` as rows `| Item | Version 1.3 | Version 1.4 | Reason |` and retired IDs in `retired-<n>.md` as `| ID | What it was | Why it left | Where it is now |`. The builder joins them into the appendix.
