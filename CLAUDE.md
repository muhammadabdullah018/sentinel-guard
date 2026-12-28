# Sentinel-Guard: instructions for Claude

Final-year project, BS Artificial Intelligence, Air University Islamabad. Team: Muhammad Abdullah Mushtaq (231154) and Hammas Javed (231150). Supervisor: Ms. Umme Sadima. The FYP-II evaluation is expected on 2026-12-29.

Sentinel-Guard scores message text and links for phishing, using only models the team trains itself.

## Read first, in this order

1. `PHASE.md`: current status and the next unchecked task. Start there.
2. `GOAL.md`: what success means and what is out of scope.
3. `SPEC.md`: exact contracts for models, API, database and screens.
4. `DESIGN.md`: colours, type, motion, smooth scroll. Read before any interface work.
5. `PLAN.md`: build order, data commands, risks, cut lines.
6. `docs/FYP_SRS_1.3.pdf`: the source of truth. Extract text with `pdftotext -layout docs/FYP_SRS_1.3.pdf -` (Git Bash). The Read tool cannot render this PDF here.

If files disagree: the user's latest message, then SRS v1.3 plus the approved changes in `GOAL.md`, then `SPEC.md`, then `PLAN.md`.

## The design is approved

The user approved this plan on 2026-12-28 after three rounds of questions. Do not brainstorm it again or re-ask settled decisions. Execute `PHASE.md` from the first unchecked task. If something small is unclear, choose the simplest option that fits the SRS, record it in `vault/Decisions.md`, and continue.

## Rules that must never be broken

1. **No pretrained anything** (SRS CON-12, BR-20): no pretrained weights, embeddings or tokenizers, no model hubs, no hosted AI or LLM service for scoring, labelling or generating training data. Downloading *datasets* is allowed. This includes you: do not write training or test messages yourself and present them as real data.
2. **Never open a submitted URL** (FR-57): no DNS lookup, HTTP request, redirect or preview, anywhere. URL analysis uses the string only.
3. **A failure is never "Safe"** (BR-18): a failed, timed-out or missing model returns 503 with no verdict.
4. **Submitted text is hostile data** (FR-47, FR-48): plain text only, URLs defanged and not clickable. Never use `dangerouslySetInnerHTML`.
5. **Test sets are opened once per released model version** (BR-22). Never tune, calibrate, select or set thresholds on them.
6. **Report real numbers.** Never invent, round up or hide a metric. If a target is missed, show the real value and say so.
7. **Secrets stay in `.env`.** Never print, log, commit or ask the user to paste them in chat.
8. **Raw datasets are never committed.** `ml/data/` is git-ignored.

## Working without permission prompts

The user plans to run this with permission prompts bypassed, so apply these limits yourself.

- Work only inside `C:\Users\THIS PC\Desktop\FYP Project`. Other folders on the Desktop belong to other projects: do not change them.
- Allowed without asking: create and edit project files, install packages into `.venv` and `web/node_modules`, download the datasets named in `PLAN.md`, run tests, start local servers, make local commits.
- Ask first: anything that costs money, creates an account or cloud project, publishes or pushes code, deletes something you did not create, or changes system or global settings.
- Supabase: use only the `sentinel-guard` project the user creates. Never touch the existing project in that account.
- Stop only processes you started, by process id.
- If one task is blocked, for example by missing Supabase keys, note it in `PHASE.md` and continue with the next unblocked task.

## Environment

| Item | Value |
|---|---|
| OS | Windows 11, PowerShell 5.1 and Git Bash |
| Hardware | i7-8550U (4 cores, 8 threads), 16 GB RAM, about 549 GB free, 930MX 2 GB (do not rely on it) |
| Python | 3.11 in `.venv` (made with `uv`). Run `.venv/Scripts/python` |
| Install | `uv pip install --python .venv -r requirements.txt --index-strategy unsafe-best-match` |
| Node | v24.19.0 |
| Missing | Docker, local PostgreSQL, Ollama |
| Encoding | Set `PYTHONUTF8=1`. The Windows console garbles Urdu and Arabic, so check text in a UTF-8 file, not in console output |

Ports: API `8000`, dashboard `3000`.

## How to work

- **Loop per phase:** tests first for logic, build, run, check, commit, tick `PHASE.md`, add a line to `vault/Timeline.md`.
- **Run independent slow work together** (downloads, installs, test groups, training of separate models), but keep memory under about 12 GB.
- **Long jobs** run in the background and write a log to `ml/reports/`. Training scripts save progress, so an interruption loses little.
- **Commits:** local only, small, plain messages, no attribution lines.
- **Python:** standard library and installed packages first. No new abstraction without a second user.
- **Frontend:** TypeScript, server components by default, client components only where interaction needs them.
- **Text in the interface:** short plain English. No marketing words.

## Skills

Required, not optional. Read `C:\Users\THIS PC\.claude\SKILLS_INDEX.md` first. Call each skill with the Skill tool **when its step starts**, read it, and follow it. Do not load them all at once: that fills the context and makes the work worse. If a name is missing, find the closest installed one and note it in `vault/Decisions.md`.

The user's loop is **Brainstorm > Plan > Work > Review > Debug**. Brainstorm and Plan are finished (these files). Every phase runs Work > Review > Debug.

### Engineering

| Step | Skill |
|---|---|
| Work through the plan | `superpowers:executing-plans` |
| Logic with rules or branches | `superpowers:test-driven-development`, with `mattpocock-skills:tdd` for test quality |
| Shape of modules | `mattpocock-skills:codebase-design` |
| A fact about a library or dataset is unclear | `mattpocock-skills:research` (primary sources) |
| Training code | `ecc:pytorch-patterns`, `ecc:mle-workflow` |
| API code | `ecc:fastapi-patterns` |
| Database | `supabase`, `supabase-postgres-best-practices` |
| A bug or failing test | `superpowers:systematic-debugging`, then `mattpocock-skills:diagnosing-bugs` if stuck |
| End of each phase | `mattpocock-skills:code-review`; `security-review` after phases 3 and 4 |
| Before saying "done" | `superpowers:verification-before-completion` |
| Always on | `ponytail` (small code), `caveman` (chat replies only, never in files), `andrej-karpathy-skills:karpathy-guidelines` |

### Design

Follow `DESIGN.md`. Skills improve the execution; they do not replace the palette, fonts or idea.

| Order | Step | Skill |
|---|---|---|
| 1 | Foundations: tokens, type, access | `ui-ux-pro-max:ui-ux-pro-max`, `better-typography` |
| 2 | Composition and art direction | `design-taste-frontend` (Taste Skill), `hallmark` |
| 3 | What moves and why | `genjutsu` (`cast` only) |
| 4 | Motion and hover craft | `emil-design-eng`, `ux-and-animations`, `animate`, `interrupt-ui` |
| 5 | Charts in Model Lab | `dataviz` |
| 6 | Review motion and layout jumps | `review-animations`, `fix-layout-shift` |
| 7 | Review and polish | `impeccable:impeccable` |
| 8 | Interface rules audit | `web-design-guidelines` |
| 9 | Remove the generated look | `unslop-anything` (`review`) |

Look at real screenshots after steps 2, 4 and 7, and fix what is wrong before moving on.

### Other

| Step | Skill |
|---|---|
| Chrome extension | `chrome-extension-builder:chrome-extension-builder-build` |
| Vault notes | `obsidian-markdown` |

### Named by the user, handled differently

- **GSD:** its idea is used, since `PHASE.md` works in phases with a check at each end. Do not run `gsd-*` commands: they create a second plan in `.planning/`, and the user's routing file allows one planning owner per project.
- **`grill-me`, `plan`:** done on 2026-12-28. Do not repeat.
- **`deep-research`:** needs a paid Gemini key. Use `mattpocock-skills:research` instead.
- **`genjutsu bunshin`:** never run it. It starts many agents and is very expensive.

## Obsidian vault

`vault/` is the project memory. At the start of a session read `vault/Home.md` once it exists. At the end of each phase update:

- `Timeline.md`: date, what was finished, what was measured.
- `Decisions.md`: any choice made, with the reason.
- `Open items.md`: what is blocked, and on whom.

Never edit `vault/My notes/`. It belongs to the user.

## Reporting to the user

They want plain, direct updates. Say what works, what was measured, what is missing and what they must do. They will defend this project in a viva, so whenever you add something non-obvious, also explain it in `vault/Viva prep.md` in simple words.
