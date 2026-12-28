# Workflow

How to install, run, connect, check and change Sentinel-Guard. `HANDOFF.md` lists what is left to do.

All commands are for Windows PowerShell, from the project folder, unless a step says otherwise.

## 1. How the parts connect

```
Browser ──> Dashboard (Next.js, port 3000) ──> API (FastAPI, port 8000) ──> models/ (v1)
                 │                                   │
                 │ sign-in, live feed                │ stores every scan
                 └──────────> Supabase <─────────────┘
                              or the local stand-in, port 54321

Chrome extension ─────────> API, with the API key
tools/live_stream.py ─────> API, with the API key (needs ml/data)
```

| Connection | How it is secured | Setting |
|---|---|---|
| Browser to dashboard | Operator sign-in | `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` |
| Dashboard to API, scans and events | The dashboard's server adds the API key. The browser never receives it with a scan | Set by the setup script |
| Dashboard to API, settings and keys | The operator's sign-in token, checked by Supabase | `SUPABASE_URL` |
| API to database | Its own user, `sentinel_api`, which sees one organisation only | `DATABASE_URL_API` |
| Live Dashboard to database | Read only, one organisation only | Supabase Realtime |
| Extension to API | API key, saved in the extension's options | Entered by hand |

Everything listens on this computer only.

## 2. Install (once per computer)

You need Git, [uv](https://docs.astral.sh/uv/), Node.js 24 and Chrome. Python 3.11 is installed by `uv`.

```powershell
git clone https://github.com/muhammadabdullah018/sentinel-guard.git
```

```powershell
cd sentinel-guard
```

```powershell
uv venv --python 3.11 .venv
```

```powershell
uv pip install --python .venv -r requirements.txt --index-strategy unsafe-best-match
```

The last option is required. PyTorch comes from its own package site, and without the option `uv` looks for the other packages there and fails.

The web packages are installed on the first start.

**Copy the data folder.** `ml/data` (584 MB) is not in the repository, because datasets are never published. Copy it from Abdullah's laptop with a USB drive.

| You want to | Copy |
|---|---|
| Scan messages, use the dashboard | Nothing |
| Run the live sender and all tests | `ml/data/raw/openphish_2026-12-28.txt`, `ml/data/clean/text.parquet`, `ml/data/clean/urls.parquet` |
| Train a new version | The whole `ml/data` folder |

## 3. Run it without Supabase

Close anything that uses port 3000, 8000 or 54321. Then:

```powershell
.\tools\start_demo.ps1 -Local
```

If Windows says that scripts are disabled, use this instead:

```powershell
powershell -ExecutionPolicy Bypass -File .\tools\start_demo.ps1 -Local
```

1. The first start installs the web packages and builds the dashboard. It needs internet and takes a few minutes. Later starts are faster.
2. The browser opens the public website. Go to `http://localhost:3000/login`.
3. Sign in with the email and password in the `OPERATOR` line near the top of `tools\local_supabase.py`.
4. Press **Ctrl+C** in the window to stop everything.

This is a small local copy of what Supabase does. Say so when you show it.

**Live sender,** in a second window:

```powershell
$env:SENTINEL_ENV_FILE='.env.local-demo'; .venv\Scripts\python tools\live_stream.py --minutes 5
```

## 4. Connect Supabase

**State on 2026-12-28:** the project `sentinel-guard` exists, its tables and rules are in place, and `.env` on Abdullah's laptop is filled in. Only the operator is missing.

### Add the operator

1. Open the `sentinel-guard` project on `supabase.com`.
2. In **Authentication > Users**, add a user with an email and a password, and confirm the user automatically. Keep the password to yourself.
3. Turn off public sign-ups in the authentication settings. Only the operator needs an account.
4. In the **SQL Editor**, run this with that email. It links the user to our organisation, and the answer must show one row:

   ```sql
   update auth.users
   set raw_app_meta_data = coalesce(raw_app_meta_data, '{}') ||
     jsonb_build_object('org_id', (select org_id from public.organizations limit 1))
   where lower(email) = lower('your@email')
   returning email;
   ```

5. Start with `.\tools\start_demo.ps1`, without `-Local`, and sign in with that user.
6. Go through "After the operator exists" in `HANDOFF.md`.

### Start again with a new project

Only if the project above is lost.

1. Sign in at `supabase.com` and create a **new, empty** project named `sentinel-guard`. Do not use a project that already has tables.
2. In **Authentication > Users**, add one user with an email and password. This is the operator.
3. Turn off public sign-ups in the authentication settings. Only the operator needs an account.
4. Copy the settings file:

   ```powershell
   Copy-Item .env.example .env
   ```

5. Open `.env` in an editor and fill in the first three values. Never paste them in a chat.

   | Name | Where to find it |
   |---|---|
   | `SUPABASE_URL` | Project settings, API |
   | `SUPABASE_PUBLISHABLE_KEY` | Project settings, API. The publishable key, **not** the secret one |
   | `DATABASE_URL_ADMIN` | **Connect**. Use the "Session pooler" address if the direct one does not connect. Put the database password in it |

6. Run the setup with the operator's email. It is safe to run again.

   ```powershell
   .venv\Scripts\python tools\setup_db.py your@email
   ```

   It creates the tables and access rules, the organisation, the first API key and the remaining `.env` values. It also links the operator to the organisation and adds the tables to the live feed.

7. Start without `-Local`:

   ```powershell
   .\tools\start_demo.ps1
   ```

8. Go through "After the operator exists" in `HANDOFF.md`.

Free projects pause when nobody uses them. Open the project in the browser on the morning of a demo.

**On a second computer,** use the same `.env`, handed over in person or through a password manager. Do not run the setup there with an empty `.env`: it would make a new `KEY_ENCRYPTION_SECRET`, which cannot read the saved API key.

## 5. Connect the Chrome extension

1. Start the project (section 3 or 4) and sign in.
2. Open `chrome://extensions` and switch on **Developer mode**.
3. Click **Load unpacked** and choose the `extension` folder.
4. In the dashboard, open **System Config**, click **Show key**, then **Copy key**.
5. On the extension's card, click **Details**, then **Extension options**. Paste the key and save.
6. Select text on any page, right-click it and choose **Scan with Sentinel-Guard**.

It is right when the side panel shows the same verdict as Threat Scan for the same text. If you change to another database or replace the key, save the new key here too.

## 6. Check your work

Run these before every commit that changes code.

| Changed | Command | Expected |
|---|---|---|
| Python | `.venv\Scripts\python -m pytest` | 267 passed. Without the data files of section 2, 2 tests fail |
| Dashboard or website | `cd web`, then `npm run check` and `npm test` | No type errors, 18 passed |
| Extension | `cd extension`, then `npm test` | 9 passed |
| Any screen | Look at it in the browser at 768, 1280 and 1920 px | Nothing cut off, no jumps |

Set this first, or Urdu and Arabic can break Python output on Windows:

```powershell
$env:PYTHONUTF8='1'
```

While you work on screens, start the local database and API as in `.claude/launch.json`, then use `npm run dev` in `web`. Close it before a demo.

## 7. Working together in Git

1. Get the newest version before you start:

   ```powershell
   git pull
   ```

2. Make a branch, for example:

   ```powershell
   git switch -c fix-padding
   ```

3. Make one small change, run the checks in section 6, and commit with a plain message.
4. Push the branch and open a pull request. The other person reads it before it is merged into `master`.
5. Tick `PHASE.md`, add a line to `vault/Timeline.md`, and write any choice with its reason in `vault/Decisions.md`.

Hammas needs to be added as a collaborator to push. Without that, use a fork and a pull request.

**Never commit:** `.env`, `ml/data`, real messages, names, phone numbers or account numbers. Check `git status` before every commit. If a secret is ever pushed, replace the secret itself. Deleting it from the code is not enough, because the history keeps it.

The tags `demo-min` and `demo-final` mark working versions. The website was added after `demo-final`.

## 8. Approve a released version (Hammas)

FR-77 wants the approval of someone who did not train the models.

1. Read `models/manifest.json`, `models/card_text.md`, `models/card_url.md`, `models/card_language.md` and `vault/Models.md`.
2. Decide whether the missed target and the known limits are acceptable.
3. In `models/manifest.json`, change only the value of `second_member_approval`, for example to `approved by Hammas Javed on 2026-12-29`. If you refuse, write that and the reason.
4. Update the results page:

   ```powershell
   .venv\Scripts\python tools\write_results.py
   ```

5. Commit `models/manifest.json` and `vault/Models.md` from your own account.

## 9. Train the models yourself

This repeats the whole training from the raw datasets in its own folder, `.local\my-training`. It cannot change the released models, so it is safe before a demo. You need the whole `ml/data` folder.

Close heavy programs, plug in the laptop, and switch off sleep. Then choose one:

```powershell
.venv\Scripts\python tools\train_myself.py --quick
```

```powershell
.venv\Scripts\python tools\train_myself.py
```

| | `--quick` | Everything |
|---|---|---|
| Trains | Language detector, simple text models, link models | The same, and the TextCNN neural network |
| Time on our laptop | 38 minutes | About 2 and a half hours. TextCNN alone took 1 hour 49 minutes for its 4 trials |

Press **Ctrl+C** to pause. Run the same command again to continue at the first unfinished step.

At the end it shows your scores beside those of `v1` and saves them in `.local\my-training\result.txt`. Both are **validation** scores. The test sets stay closed, because `v1` has already used its one try. To start again from nothing, delete the folder `.local\my-training`.

## 10. Make a new model version

Only after the evaluation, and only with the whole `ml/data` folder. The first version took 2.8 hours from the first model to the release.

1. Put new real messages in `ml/data/raw/real_roman_urdu.csv` with the columns `text,label,source_type`. Label 1 is a scam and 0 is normal. Remove names, numbers and account details. This file is for testing only and stays private.
2. Run the scripts from the project folder, one at a time. Start at the first one your change affects. `s1` is needed after any data change.

   | Script | What it does |
   |---|---|
   | `ml\s1_manifest.py` | Records every data file and its hash |
   | `ml\s2_translit.py` | Learns Roman Urdu spelling |
   | `ml\s3_clean_split.py` | Cleans and splits the data, and checks for leaks |
   | `ml\s4_langid.py` | Trains the language detector |
   | `ml\s5_text.py` | Trains the simple text models |
   | `ml\s6_url.py` | Trains the link models |
   | `ml\s7_textcnn.py` | Trains TextCNN, at most 4 hours. It can be restarted |
   | `ml\s8_select.py` | Picks the winner and sets the thresholds, on validation data only |

3. Rehearse the evaluation on validation data:

   ```powershell
   .venv\Scripts\python ml\s9_evaluate.py rehearsal
   ```

4. When nothing will change any more, open the test sets. **This works once per version.**

   ```powershell
   .venv\Scripts\python ml\s9_evaluate.py v2
   ```

5. Test the evasion tricks, then release:

   ```powershell
   .venv\Scripts\python ml\s10_robust.py v2
   ```

   ```powershell
   .venv\Scripts\python ml\s11_release.py v2
   ```

   This replaces the files in `models/`, so commit `v1` first. If a required limit is missed, the script stops. `--accept-missed` releases it anyway and records that.

6. Run `tools\write_results.py`, restart the API, run all tests, and ask the other person for the approval in section 8.

## 11. When something goes wrong

| You see | Do |
|---|---|
| `idna was found on https://download.pytorch.org...` | Use the full install command in section 2 |
| "Port ... is already in use" | Close the other copy, or the `npm run dev` in VS Code |
| "There is no .env file" | Use `-Local`, or finish section 4 |
| "Failed to find font override values" during a build | Ignore it. The build still works |
| `FileNotFoundError` for `openphish_2026-12-28.txt` or `urls.parquet` | Copy the data files in section 2 |
| "The scoring service is not running" | Read the messages in the start window, then start again |
| 503 `analysis_unavailable` | A model file is missing or changed. Run `git restore models` if you have no changes of your own there |
| "This database already has other tables" | The address belongs to another project. Use the new, empty one |
| "No user has that email" | Create the operator in Supabase, then run the setup again |
| "That email and password do not match" with `-Local` | Use the details in the `OPERATOR` line of `tools\local_supabase.py`, not your own email |
| "Supabase is not set up yet" | The dashboard was started with `npm run dev` alone. Close it and use `.\tools\start_demo.ps1 -Local` |
| "You are signed out" | Sign in again |
| "Too many scans" | Wait. The limit is 60 a minute for each key |
| Pages are very slow | Close VS Code and other heavy programs |
