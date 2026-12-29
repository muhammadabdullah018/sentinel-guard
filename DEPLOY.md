# Put Sentinel-Guard online

## The short way: everything on Vercel

`vercel.json` puts the website and the scoring service into **one Vercel project**. Render is then not needed. Vercel calls this "Services". It and running a Dockerfile are both marked Beta (checked on 2026-12-29).

| Service | What it is | Who can reach it |
|---|---|---|
| `web` | The website and dashboard (Next.js) | Everybody |
| `scoring` | The Python API with the models, from the `Dockerfile` | Only `web`, on Vercel's own network |

**Done on 2026-12-29:** the project `sentinel-guard` exists on Vercel, its public settings are filled in and the website is at https://sentinel-guard-orcin.vercel.app. Every merge into `master` puts a new version online. The steps below are for setting it up again.

1. Do section 1 (Supabase) first.
2. On vercel.com choose Add New > Project and import the repository. Leave **Root Directory** empty: `vercel.json` is in the top folder.
3. Add these environment variables for Production and Preview. The values are in the settings file of your laptop.

   | Name | Note |
   |---|---|
   | `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | |
   | `DATABASE_URL_API`, `KEY_ENCRYPTION_SECRET`, `IP_HASH_SECRET` | Secret. The database address must contain `pooler.supabase.com` |
   | `PORT` | `8000`, the port the container listens on |

   `tools/send_secrets.py` sends the three secret values from `.env` to Production without showing them. Preview versions get no secrets, so they show the website but cannot scan.

   Do **not** add `SENTINEL_API`, `SENTINEL_SERVICE`, `DATABASE_URL_ADMIN` or `MAIL_GUARD`.
4. Deploy, then add the address in Supabase (step 1.4) and do the checks in section 4.

What does not work this way: the Chrome extension and other programs with an API key, because the scoring service has no public address. Mail Guard stays on the team's computer in both ways.

The sections 2 and 3 below are the other way, with Render.

Three services, all with a free plan. Do the steps in this order. Values marked "secret" go only into the settings page of the service, never into a chat, a commit or a screenshot.

```
Browser ─> Vercel (website and dashboard) ─> Render (scoring service) ─> Supabase (sign-in, database, live feed)
```

| Service | Runs | Why there |
|---|---|---|
| Supabase | Accounts, database, live feed | Already set up |
| Render | The Python scoring service with the models | Vercel is made for websites; the models need a normal server |
| Vercel | Website and dashboard | Made for Next.js |

## 1. Supabase

1. **Operator:** Authentication > Users > Add user. Use the same email as your GitHub account and confirm it automatically.
2. **Access:** open the SQL Editor, paste `supabase/link_operator.sql`, replace the one email and run it. The result must say "Linked". An account without this step can sign in but sees nothing.
3. **GitHub sign-in (optional):**
   - On GitHub: Settings > Developer settings > OAuth Apps > New OAuth App. Callback: `https://<project>.supabase.co/auth/v1/callback`.
   - In Supabase: Authentication > Sign In / Providers > GitHub. Switch it on and paste the Client ID and the Client Secret (secret).
   - The button appears on our sign-in page within five minutes.
4. **Addresses:** Authentication > URL Configuration. Set the Site URL to the Vercel address once you have it. Add these redirect addresses:
   - `https://<your-site>.vercel.app/auth/callback` and `https://<your-site>.vercel.app/auth/confirm`
   - `http://localhost:3000/auth/callback` and `http://localhost:3000/auth/confirm`

   GitHub sign-in works only on addresses in this list, so not on Vercel's preview addresses.
5. **Sign-up:** new accounts have no access until you link them, so sign-up can stay open. To close it, switch off new users under Authentication. Supabase's own mail service sends only a few mails an hour, so add your own mail server before you invite many people.
6. **Database changes from GitHub:** Project Settings > Integrations > GitHub. Choose the repository, set the working directory to `.` and the production branch to `master`, and switch on "Deploy to production". From then on, a new file in `supabase/migrations/` is applied when it reaches `master`. Never change tables by hand after this.

## 2. Render

1. On render.com choose New > Blueprint and connect the GitHub repository. Render reads `render.yaml`.
2. Fill in the five values it asks for. They are in the settings file of your laptop: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `DATABASE_URL_API` (secret), `KEY_ENCRYPTION_SECRET` (secret), `IP_HASH_SECRET` (secret). Copy them exactly: with another `KEY_ENCRYPTION_SECRET` the stored API key cannot be read. `DATABASE_URL_API` must contain `pooler.supabase.com`, because Render cannot reach the direct address.
3. Wait for the build, then open `https://<service>.onrender.com/health`. It must say `ready`. This does not test the database; the first scan in section 4 does.

The free plan sleeps after 15 minutes without visitors. Waking up can take two minutes or more, because the free processor is very small. Open the health address before you show the project. Very long messages can be refused with an error there; a paid plan has more power.

## 3. Vercel

1. On vercel.com choose Add New > Project and import the GitHub repository.
2. Only if you use Render: set **Root Directory** to `web`, so that `vercel.json` in the top folder is not used. Keep "Include source files outside of the Root Directory" on.
3. Add three environment variables for Production **and** Preview:

   | Name | Value |
   |---|---|
   | `SUPABASE_URL` | the same as on Render |
   | `SUPABASE_PUBLISHABLE_KEY` | the same as on Render |
   | `SENTINEL_API` | `https://<service>.onrender.com` |

4. Deploy. If a value is missing, the build stops and says which one.
5. Go back to Supabase and enter the new address (step 1.4).

## 4. Check it

- [ ] The website opens without signing in.
- [ ] The operator can sign in, and a sample message gets a verdict.
- [ ] The scan appears on the Live Dashboard by itself.
- [ ] Another account lands on "waiting for approval" and sees no data.
- [ ] The Chrome extension works after you enter the Render address and the API key in its options.

## 5. Keep it safe

- GitHub checks every push. Render waits for the checks; merge into `master` only when they are green.
- If a secret ever leaks: replace the API key in System Config, change the `sentinel_api` password in Supabase, and update Render. Deleting it from Git is not enough.
- The free plans are fine for a demo. They have no backups and no promise of being available.
