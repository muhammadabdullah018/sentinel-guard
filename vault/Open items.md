---
tags:
  - sentinel-guard
---

# Open items

## Waiting for a person

| # | Item | Who | What it unlocks |
|---|---|---|---|
| 1 | Add the operator user in Supabase and link it (`WORKFLOW.md`, section 4). The project and database are connected | Abdullah | Real database, sign-in and live feed. Then run the checks below |
| 2 | Load the extension in Chrome and scan one selected text | Abdullah | Phase 8 check |
| 3 | Show `docs/SRS-v1.4-changes.md` to the supervisor | Abdullah | Approval of the additions |
| 4 | Read `models/manifest.json` and the model cards, and approve `v1` | Hammas | FR-77: someone other than the trainer approves |
| 5 | Collect about 100 real Roman Urdu messages, without names or numbers | Both | The honest answer to "does it work on real messages?" |

## Checks to run once Supabase exists

- [ ] `tools/setup_db.py` finishes without an error (not used: the same steps were done through the Supabase connection)
- [ ] Sign in, scan a message, see it on the Live Dashboard without a reload
- [x] The Supabase security advisor shows no unexplained warning
- [x] `cron.job` lists `wipe-old-payloads`
- [ ] `show statement_timeout` inside a transaction of the API gives 5 seconds

## Known gaps

- Speed, feed and memory figures come from the local stand-in, not from Supabase.
- The reduced-motion view was not looked at on a screen.
- Padding lowers recall by 13.1 points. The target is 10.
- Everyday Roman Urdu scams can be missed.
- Next.js 14 has critical security notices that are fixed only from version 15.5.29, one of them for Windows servers. The SRS fixes version 14, so the dashboard answers on this laptop only. **Before any public hosting, move to a fixed version** and tell the supervisor why.
- Not built, as planned: public hosting, GitHub Actions, load tests, user tests.
- The public website in `web/` was made in another Claude session. It builds and passes the type check, but its text has not had a full review.
