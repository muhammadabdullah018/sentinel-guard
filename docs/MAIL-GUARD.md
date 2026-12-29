# Mail Guard

Mail Guard watches one mailbox. It scores each new mail with the released models, moves dangerous mail out of the inbox and writes down every step. It also has a test sender, so the whole path can be shown live.

It runs only on the team's own computer. The mailbox password never goes to a host.

## What it does

1. A mail arrives. Mail Guard reads it without marking it as read.
2. It takes the subject, the text and **every link target**, including links hidden behind other words in HTML.
3. `/scan` scoring gives the verdict. The scan is in the Audit Log like any other.
4. It checks whether the mail was changed on its way (below).
5. It acts:

| Final verdict | Action |
|---|---|
| Malicious | Moved to Spam, then after 8 seconds to the Bin. Gmail keeps the Bin for 30 days |
| Suspicious | Moved to Spam |
| Safe | Stays in the inbox |

Nothing is erased for good, because the models make mistakes. Every move can be undone with "Put back". If scoring fails, the mail stays where it is, is shown as "Not checked", and is never called Safe (BR-18).

**Test mails only** is the default. Real mail is then not read at all. "Protect all new mail" must be switched on by the operator, and covers only mail that arrives after that.

## A link added on the way

This answers the question "what if a hacker changes the mail between sender and receiver?".

| Sign | How it is found |
|---|---|
| The body was changed after signing | The mail's DKIM signature holds a hash of the body (`bh=`). Mail Guard computes the hash again and compares |
| The signature or the sender does not check out | Gmail checks the signature with the sender's public key and writes the result in the top `Authentication-Results` header. Mail Guard reads `dkim=fail` and `dmarc=fail` |
| A link shows one site and opens another | The visible address and the real target have different registered domains |
| The added link itself is phishing | The link model scores every target |

Any of the first three makes a Safe mail at least Suspicious. The fourth is the normal score.

Limits, to be said openly: a mail without a signature has no hash to compare. An attacker inside the sender's own account signs correctly, so only the text and link models can catch it. Mail Guard does not encrypt mail and does not stop the interception. It stops the changed mail from reaching the user. Some mailing lists change mails for good reasons and can be flagged.

No submitted link is ever opened or looked up (FR-57).

## The test sender

It puts test mails straight into the user's **own** mailbox with IMAP `APPEND`. It cannot send to anyone else. Nothing is sent through SMTP, so Gmail's own filter does not take the mail first and the account is not reported for sending phishing.

- Texts are real messages from the `stream` set, which was kept out of training and testing. Links for the changed mails come from the OpenPhish list. No text is written by the team or by an AI.
- Three kinds, in the order phishing, safe, changed on the way, safe. The English ones are real mail (SpamAssassin, CEAS, Nazario, Nigerian fraud); Urdu, Roman Urdu and Arabic exist as SMS only. "Changed on the way" is a safe message with a signature hash, to which a phishing link was added afterwards.
- Every test mail has the sender `Sentinel-Guard test <test@sentinel-guard.invalid>` and the header `X-Sentinel-Test`.
- `tools/make_test_mails.py` writes the queue to `ml/data/work/test_mails.json`, which is not committed.
- The next mail comes when the current one is finished: Mail Guard removed it, the user opened it in Gmail, the user closed it on the dashboard, or nobody opened a safe mail for 10 seconds. "Send next now" skips the wait.

Without a Gmail account in `.env` the same screen works with a **practice inbox** in memory. The screen says which one is in use.

## Setup

1. Google account > Security > turn on 2-Step Verification.
2. https://myaccount.google.com/apppasswords > create one for "Sentinel-Guard".
3. On the Mail Guard screen press "Connect Gmail" and enter the address and the app password. They stay in memory only.

If Google says "The setting that you are looking for is not available for your account", 2-Step Verification is off, or it is a school or work account whose administrator blocks app passwords. Use a personal Gmail account.

To stay connected after a restart, set them in a file instead: in `.env` (or `.env.mail`, which works with both demo modes) set `MAIL_ADDRESS` and `MAIL_APP_PASSWORD`. Never paste them in a chat.

## Contract

Code: `api/mail.py` (mailbox, parsing, guard, router), table `mail_log` in migration `005`, screen `/mail`.

All endpoints need the signed-in operator, and the operator's organisation must equal `ORG_ID`. Otherwise 404. If `MAIL_GUARD` is not `on` the endpoints answer 404: `tools/start_demo.ps1` sets it, a host does not.

| Call | Body | Answer |
|---|---|---|
| `GET /mail` | | `State` |
| `POST /mail/connect` | `{"address", "app_password"}` | `State`. Signs in to Gmail at once and keeps the password **in memory only**, until the API stops. 422 `invalid_mailbox`, 503 `mailbox_unavailable`, 409 `running` (stop first). Attempts are limited like wrong keys |
| `POST /mail/disconnect` | `{}` | `State`. Forgets the password and goes back to the practice inbox. 409 `running` |
| `POST /mail/start` | `{"protect_all": false}` | `State`. 503 `mailbox_unavailable` if the sign-in fails, with a message that says what to do |
| `POST /mail/stop` | `{}` | `State` |
| `POST /mail/next` | `{"kind": null}` or `"phishing"`, `"safe"`, `"changed"` | `State`. 409 `not_running`, 503 `no_test_mails` |
| `POST /mail/closed` | `{"mail_id"}` | `State`. The user closed this mail on the dashboard: the next test mail may come |
| `POST /mail/restore` | `{"mail_id"}` | `State`. Back to the inbox. 409 `not_running`, 404 unknown |
| `POST /mail/cleanup` | `{}` | `State`. Erases the test mails, and only those, from inbox, Spam and Bin |

```ts
type MailState = {
  mailbox: "gmail" | "practice"; address: string | null;   // address only for gmail
  running: boolean; protect_all: boolean; problem: string | null;
  test_mails: number;          // ready to send; 0 = tools/make_test_mails.py was not run
  waiting_for: string | null;  // mail_id of the test mail that must be finished before the next one
  items: MailItem[];           // newest first, at most 50, from mail_log
};
type MailItem = {
  mail_id: string; event_id: string | null; created_at: string;
  sender: string; subject: string;
  test_kind: "phishing" | "safe" | "changed" | null;       // null = real mail
  verdict: "Safe" | "Suspicious" | "Malicious" | null;     // final; null = not checked
  place: "inbox" | "spam" | "bin" | "erased";
  warnings: ("body_changed" | "signature_failed" | "sender_failed" | "link_mismatch")[];
  steps: { at: string; step: "arrived" | "scored" | "checked" | "kept" | "spam" | "bin" | "opened" | "restored" | "erased" | "failed"; note: string }[];
  // from scan_events when event_id is set, else null:
  payload_text: string | null; nlp_score: number | null; url_score: number | null; composite_score: number | null;
  language: string | null; low_confidence: boolean | null; indicators: { text: string[]; url: string[] } | null;
};
```
