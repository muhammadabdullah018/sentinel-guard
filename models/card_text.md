# Text model text-v0

**Model:** TF-IDF with logistic regression, trained by the team from default or random values (seed 231154).

**Use:** gives the probability that a message is phishing, in English, Urdu, Roman Urdu or Arabic. It supports a person's decision. It is not a security boundary.

**Data:** English mail (Nazario, Nigerian fraud, Enron, SpamAssassin, Ling, CEAS 2008) and SMS in four languages. Urdu and Arabic are machine translations. Roman Urdu is converted from that Urdu.

## Test results

Not evaluated on the test sets yet. This is a development version.

## Complete verdict by language

Not evaluated on the test sets yet. This is a development version.

## Evasion tricks

Not evaluated on the test sets yet. This is a development version.

## Known limits

- SMS spam stands in for phishing, because no phishing SMS set exists in these languages.
- Translated text is cleaner than real messages, so real accuracy may be lower.
- The mail is mostly from 1998 to 2008.
- Attachments, pictures, sender details and the page behind a link are not seen.
