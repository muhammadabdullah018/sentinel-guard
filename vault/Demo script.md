---
tags:
  - sentinel-guard
---

# Demo script

About 7 minutes. Practise it twice in a row without a restart.

## Before you leave home

- [ ] Laptop charged, charger packed, sleep switched off
- [ ] Open the Supabase project in the browser once, because free projects pause when unused
- [ ] Phone hotspot tested
- [ ] A screen recording of a full run, as a backup
- [ ] Both of you have read [[Viva prep]]

## Start

With Supabase:

```powershell
.\tools\start_demo.ps1
```

If the internet or Supabase fails, use the local stand-in. Say openly that it is a local database and not Supabase:

```powershell
.\tools\start_demo.ps1 -Local
```

The sign-in for `-Local` is written at the top of `tools\local_supabase.py`.

## Steps

| Min | Show | Say |
|---|---|---|
| 0:00 | **Model Lab**, chapter Data | "Every model was trained by us, on this laptop. Nothing pretrained. This answers comment C-1" |
| 1:00 | **Threat Scan**, sample *English* | The stamp, two scores, and the words the model used. Links cannot be clicked |
| 1:45 | Samples *Roman Urdu*, *Urdu*, *Arabic* | The detected language changes. Urdu reads right to left |
| 2:30 | Type a normal message, for example about a meeting | Safe |
| 3:00 | **Live Dashboard**, then start the sender in a second window (below) | Fresh phishing links from today arrive on their own. The line above the feed counts right and wrong answers |
| 4:00 | **Model Lab**, Evasion Lab | Replace the message with `Verify your account now at http://login.test/verify or lose access`. Pick *Look-alike letters*, press *Try the trick*, switch on the lamp. Hidden letters glow |
| 5:00 | Comment C-3, in a third window (below) | A file gets 415. An internal address is scored as text and never opened |
| 5:45 | **Audit Log** | Search a word, open an event, download the CSV |
| 6:15 | **Model Lab**, Results and Where it fails | Read the real numbers, met and missed. End with the weak points |

Start the live sender (add `;` and the `-Local` settings file if you use the stand-in):

```powershell
.venv\Scripts\python tools\live_stream.py --minutes 5
```

With the stand-in:

```powershell
$env:SENTINEL_ENV_FILE='.env.local-demo'; .venv\Scripts\python tools\live_stream.py --minutes 5
```

Show the file upload being refused:

```powershell
curl.exe -s -i -F "file=@CLAUDE.md" http://localhost:8000/scan
```

For the internal address, press a sample button in Threat Scan, then paste `http://169.254.169.254/latest/` into the links box and scan.

## If something goes wrong

| You see | Do |
|---|---|
| "The service is not available" | Look at the window that started the demo. Start it again |
| "Disconnected" on the Live Dashboard | It reconnects on its own. Check the internet |
| "Too many scans" | Wait for the seconds shown. The limit is 60 a minute |
| "You are signed out" | Sign in again |
| Port already in use | Another copy is running. Close its window |

> [!warning] Use the sample buttons for the four languages
> Typed Roman Urdu scams can be missed, and one word such as "hello" can score high. If a committee member types something and it is wrong, open **Where it fails** in Model Lab and explain why.

> [!tip] Good to say out loud
> When a model fails, the app gives **no verdict**. It never shows "Safe" because something broke.

Related: [[Viva prep]], [[Models]], [[Open items]]
