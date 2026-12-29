---
tags:
  - sentinel-guard
---

# Demo script

> [!important] The screens changed on 2026-12-29
> - The first screen is now **Overview**: counts, a chart, where the mails went, and the spam and deleted mail. Start the show here.
> - **Threat Scan** has moved: open **Model Lab**, tab **Try it**. Where this page says "Threat Scan", go there.
> - **Evasion Lab** is the tab **Fool it**. The tab **How good is it?** explains the results with 100 squares: use it when somebody asks about accuracy.
> - Open **Overview** in one window and **Mail Guard** in another. When Mail Guard moves a mail, the Overview, the Live Dashboard and the Audit Log change on their own.
> - A test mail now follows about 10 seconds after a safe one, even if nobody opens it.


About 8 minutes. The high point is **Mail Guard**. Practise it twice.

## Before the committee comes

- [ ] Charger in, sleep off, VS Code and other heavy programs closed
- [ ] **Close every older copy of the project.** Ports 3000, 8000 and 54321 must be free, or the start script stops
- [ ] Start once at home after the last code change. The first start builds the dashboard, takes some minutes and needs internet
- [ ] A screen recording of a full run, as a backup
- [ ] Both of you have read the first part of [[Viva prep]]

## Start

```powershell
cd "C:\Users\THIS PC\Desktop\FYP Project\.local\production"
```

```powershell
powershell -ExecutionPolicy Bypass -File .\tools\start_demo.ps1 -Local
```

1. Wait for "Dashboard is ready". Leave this window open.
2. Open `http://localhost:3000/login`. The email and password are in the `OPERATOR` line at the top of `tools\local_supabase.py`.
3. Say openly: "This is a local database on this laptop, not Supabase."

**Optional, for a real mailbox:** open **Mail Guard**, press **Connect Gmail**, and enter the address and the Google app password. Leave "Protect all new mail" off. Without Gmail the practice inbox is used.

## Steps

| Min | Show | Say |
|---|---|---|
| 0:00 | **Model Lab**, chapter Data | "We trained every model ourselves. Nothing is pretrained" |
| 0:45 | **Threat Scan**, sample *English* | The verdict, two scores and the words the model used. Links cannot be clicked |
| 1:30 | Samples *Urdu* and *Roman Urdu* | The language is detected. Urdu reads right to left |
| 2:15 | **Mail Guard**, press **Start** | "This watches a mailbox. The test mails are real messages kept out of training and testing" |
| 2:30 | The first test mail arrives | It is scored. A Malicious mail goes to Spam, and 8 seconds later to the Bin. Open it to show the steps |
| 3:30 | Close it. The next mail is normal | A Safe mail stays in the inbox. Press **Send next now** if you do not want to wait |
| 4:15 | **Send a changed mail** | "This was a harmless mail. A link was added after it was signed. The fingerprint no longer fits, so it cannot be Safe" |
| 5:00 | **Put back in the inbox** on one mail | "Models make mistakes, so nothing is erased. Every move can be undone" |
| 5:30 | **Stop**, then **Audit Log** | The same scans are stored. Search a word, open one |
| 6:15 | File upload in a second window (below) | "A file is refused with 415. A link is never opened" |
| 6:45 | **Model Lab**, Results and Where it fails | 98.2% accuracy, 91.6% caught, 92.1% precision. Then the missed ones: padding costs 13.8 points, and `v2` missed the release rule by 0.05 points |

The verdicts of the test mails come from the models. If one is wrong, say so and open "Where it fails". It is a live show, not a test result.

```powershell
curl.exe -s -i -F "file=@README.md" http://localhost:8000/scan
```

**If there is time,** the live link feed: open **Live Dashboard**, and in a second window in the same folder run:

```powershell
$env:SENTINEL_ENV_FILE='.env.local-demo'; .venv\Scripts\python tools\live_stream.py --minutes 3
```

## If something goes wrong

| You see | Do |
|---|---|
| Gmail does not connect, or the internet fails | Press **Stop**, then **Disconnect**, then **Start**. The **practice inbox** does the same steps without internet. Say that it is a practice inbox |
| "Port ... is already in use" | An older copy or an `npm run dev` is running. Close its window |
| "The service is not available" | Look at the start window. Press Ctrl+C and start again |
| "Not checked" on a mail | Good to show: a failure is never called Safe |
| "Too many scans" | Wait for the seconds shown. The limit is 60 a minute |
| "You are signed out" | Sign in again |

> [!warning] Use the sample buttons
> A typed Urdu or Roman Urdu scam can be missed, and one word such as "hello" can score high. If the committee types something and the answer is wrong, open **Where it fails** and explain.

> [!tip] Good to say out loud
> When a model fails, the app gives **no verdict**. It never shows "Safe" because something broke.

Related: [[Viva prep]], [[Models]], [[Open items]]
