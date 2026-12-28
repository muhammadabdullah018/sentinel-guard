| Item | Version 1.3 | Version 1.4 | Reason |
|---|---|---|---|
| Section 3.2, form | One table per requirement with source, rationale and dependencies | One table per module with requirement, acceptance, status and test ; dependencies are in the catalogue | Shorter, without losing a rule, a limit or an error code |
| Section 3.1, status | Confirmed, Revised, Derived, Proposed, TBD | Built, Partly built, Not met | The document now describes the built system |
| FR-07, FR-09 | Newest events and header | Missed events are loaded after a reconnect ; the header is counted by the database | Counters cannot drift |
| FR-08 | Preview length open (TBD-10) | 140 characters, plus the language | Decided by the team |
| FR-14 | Matches payload or verdict | Whole words in any supported language, and a verdict filter | Full-text search of the database |
| FR-15 | Shows comments of the event | No comments ; adds reasons and language | Comments were dropped (TBD-05) |
| FR-16 | No upper limit ; formula signs at the start of a cell | At most 50,000 records ; formula signs also after leading spaces | Protects memory ; closes a bypass |
| FR-17 | Storage of the key open (TBD-18) | Encrypted for display and hashed for the check | Decided by the team |
| FR-20 | One slider, step open (TBD-08) | Two sliders with step 0.01 and a control for the measured defaults | The Suspicious threshold was added (TBD-02) |
| FR-22, BR-01 | Default weights 0.5 and 0.5 | Released default weights 0.75 (text) and 0.25 (URLs) | Chosen on validation data for v2 |
| FR-23 | API calls of the reporting period | Stored scans of the current calendar month | Decided by the team (TBD-04) ; refused calls are not stored |
| FR-25 | Header name open (TBD-17) | X-API-Key | Decided by the team |
| FR-26, FR-52 | Limits proposed (TBD-07) | Limits fixed as proposed, checked before and after normalisation | Built with these values |
| FR-27 | Names the invalid entry | Names its position only | Submitted text must not come back (FR-61) |
| FR-28, FR-35, BR-14 | URLs taken from the payload | URLs are taken from the cleaned text ; only http, https and www. beginnings are recognised in text | A hidden character could hide a link |
| FR-32, FR-39 | No language fields | language, language_confidence, urls_truncated and indicators added | Four languages and explanations |
| FR-53 | Behaviour after a failed database write open (TBD-09) | 503 storage_unavailable and no verdict | A verdict that is not logged is never given |
| FR-58 | Non-executable formats where available | States that the language detector is a joblib file and is opened only after its hash matched | True description of the release |
| FR-62 | Ready when both models are loaded | Also needs complete settings and scoring that is not stuck | A service that cannot score must not look ready |
| FR-33, FR-54, FR-64 | English only | English, Urdu, Roman Urdu and Arabic ; other languages give low confidence | Four languages, proposed to the supervisor |
| FR-34, BR-06 | Applies if a fixed-length model is selected | Applies: windows of 512 tokens, step 448 | TextCNN was selected |
| FR-57, acceptance | Log of an outgoing network connection and of a test domain | A test that blocks and records every network call | Can be repeated automatically |
| FR-64 | ISCX-URL2016, PhishTank and Kaggle examples | Actual label rules ; SMS spam stands in for phishing ; spam of the mail sets is not used | Actual data ; the supervisor's confirmation is open |
| FR-66 | Text stratified by label | Stratified by source and label, and grouped by translation and near copy | Prevents leakage between translations |
| FR-73 | Lowest threshold with a false-positive rate within NFR-07 | Weights and threshold by the written rule of BR-27 | v1 had 54.27% precision ; v2 has 92.13% |
| FR-77 | Requirement text | Text unchanged ; v2 is recorded as an exception and the approval is pending | Recall under tricks is 2.05 points lower ; 2.00 are allowed |
| FR-43 | HSTS on all HTTPS responses | Same, and never sent over plain HTTP | Correct behaviour behind a host |
| FR-46 | Counts failed keys | Counts failed keys and failed sign-ins, in the memory of one process | Protects the sign-in service |
| FR-50 | Size limit only | Adds a time limit of 15 seconds (408) | Slow bodies could block the service |
| FR-78 | None | Detect Message Language | Four languages |
| FR-79, FR-80 | None | Model Lab and Evasion Lab | Makes the AI work visible (comment C-2) |
| FR-81 | None | Live sender with true labels | Live test with fresh links |
| FR-82 | None | Chrome extension | A second API consumer |
| FR-83 to FR-86 | One operator login, details open (TBD-14) | Sign-in with email or GitHub, accounts without access, sign-up, password reset, public website | Needed before hosting |
| FR-87 to FR-98, module M11 | Automatic quarantine was out of scope | Mail Guard | Answers the question what happens if a mail is changed on the way |
| UC-01 to UC-11 | Long form | Short form, updated flows ; UC-06 and UC-07 no longer cite the retired FR-18 and FR-21 | Same content, matches the built system |
| Section 3.2.11 | Use cases | Module M11 ; the use cases are now Section 3.2.12 | The modules stay together |
| UC-12, UC-13 | None | Handle a Dangerous Mail ; Show an Attack on the Way | Mail Guard |
| BR-08, BR-19 | Limits proposed ; rule of the program | 20 failures fixed ; the database also refuses such a record | Built this way |
| BR-24 to BR-33 | None | Ten new rules for mail, storage, access, retention, default values and test content | They govern the new functions |
| NFR table | Targets and planned methods | Targets, measured values with source, and status | Results exist now |
| NFR-14 | Retention period open | 30 days | Decided by the team (TBD-01) |
| NFR-20 | Dark dashboard theme | Every dashboard screen, light and dark | The built design uses both |
| NFR-40, NFR-41 | None | Protection of the mailbox password ; hostile mail | Mail Guard |
| UI-1 | Four screens | Six screens | Mail Guard and Model Lab were added |
| UI-5, UI-8, UI-9, UI-10, UI-11 | Confirmation for the key ; English text ; flash limit ; mock-ups | Also for test mails and real mail ; own script and direction ; reduced motion ; built screens ; mailbox in words | Follows the built screens |
| SI-3, IF-3 | Insert through the Supabase API | Direct PostgreSQL connection with a limited role | Simpler and keeps row-level security |
| SI-6 | PyTorch in the service | PyTorch for training only ; the service uses numpy | Fits 512 MB of memory |
| SI-9 to SI-12, CI-6, CI-7, IF-7 to IF-9 | None | Supabase Auth, Gmail, OpenPhish, Chrome, own server for the browser | New external interfaces |
