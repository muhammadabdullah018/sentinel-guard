# Sentinel-Guard

Sentinel-Guard reads a message and its links and answers **Safe**, **Suspicious** or **Malicious**, with the reasons. It works in English, Urdu, Roman Urdu and Arabic.

Final-year project, BS Artificial Intelligence, Air University Islamabad, by Muhammad Abdullah Mushtaq and Hammas Javed. Supervisor: Ms. Umme Sadima.

- **Trained from scratch.** No pretrained model, embedding or AI service is used.
- **Links are never opened.** Only the characters of a link are read.
- **A failure is never "Safe".** If a model breaks, there is no verdict.

## Results of the released version, `v1`

Measured once, on 9,106 messages the models had never seen.

| Measure | Result | Target |
|---|---|---|
| Accuracy | 90.4% | at least 80% |
| Malicious messages caught (recall) | 92.6% | at least 75% |
| False alarms | 9.9% | at most 10% |
| Precision | 54.3% | none set |
| Largest loss from an evasion trick | 13.1 points, **missed** | at most 10 |

Known limits: the Urdu, Roman Urdu and Arabic training text is translated or converted, not collected from real users. No real Roman Urdu messages have been tested yet. `REPORT.md` explains all results in plain words.

## Parts

| Folder | What it is |
|---|---|
| `ml/` | Data cleaning, training and evaluation |
| `models/` | The released models, checked by hash when the API starts |
| `api/` | Scoring service (FastAPI) |
| `web/` | Dashboard and public website (Next.js) |
| `extension/` | Chrome extension |
| `supabase/` | Database tables and access rules |
| `tools/` | Start script, local database, live sender, training by hand |

## Start here

| You want to | Read |
|---|---|
| Run it on your computer | `WORKFLOW.md`, sections 2 and 3 |
| Put it online | `DEPLOY.md` |
| Train the models yourself | `WORKFLOW.md`, section 9 |
| Know what is left to do | `HANDOFF.md` |

The datasets are not in this repository. `ml/reports/dataset_manifest.json` lists each source, licence and hash.
