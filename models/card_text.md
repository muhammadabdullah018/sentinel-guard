# Text model text-v2

**Model:** TextCNN, trained by the team from default or random values (seed 231154).

**Use:** gives the probability that a message is phishing, in English, Urdu, Roman Urdu or Arabic. It supports a person's decision. It is not a security boundary.

**Data:** English mail (Nazario, Nigerian fraud, Enron, SpamAssassin, Ling, CEAS 2008) and SMS in four languages. Urdu and Arabic are machine translations. Roman Urdu is converted from that Urdu.

## Test results

| Set | Rows | Accuracy | Precision | Recall | False-positive rate | PR-AUC | Calibration error |
|---|---|---|---|---|---|---|---|
| majority class | 9106 | 0.8877 | 0.0 | 0.0 | 0.0 | 0.1123 | 0.1123 |
| naive_bayes | 9106 | 0.9038 | 0.5414 | 0.9404 | 0.1008 | 0.9191 | 0.0362 |
| tfidf_lr | 9106 | 0.9043 | 0.5413 | 0.9726 | 0.1043 | 0.9677 | 0.0158 |
| textcnn | 9106 | 0.9386 | 0.6532 | 0.9668 | 0.065 | 0.9648 | 0.0032 |

## Complete verdict by language

| Set | Rows | Accuracy | Precision | Recall | False-positive rate | PR-AUC | Calibration error |
|---|---|---|---|---|---|---|---|
| en | 7152 | 0.9866 | 0.9233 | 0.9583 | 0.0099 | 0.9706 | 0.037 |
| ur | 649 | 0.963 | 0.9091 | 0.7692 | 0.0105 | 0.9227 | 0.0216 |
| roman_ur | 649 | 0.9676 | 0.9831 | 0.7436 | 0.0018 | 0.9265 | 0.0249 |
| ar | 656 | 0.9619 | 0.8592 | 0.8026 | 0.0172 | 0.8907 | 0.018 |

## Evasion tricks

| Trick | Recall on messages | Drop |
|---|---|---|
| Look-alike letters | 0.8446 | 0.0713 |
| Invisible characters | 0.9159 | 0.0 |
| Numbers as letters | 0.8514 | 0.0645 |
| Harmless padding | 0.7781 | 0.1378 |
| Look-alike site name | 0.9537 | 0.0 |
| @ before the real site | 0.9537 | 0.0 |
| Number instead of a name | 0.9537 | 0.0 |
| Extra subdomains | 0.9537 | 0.0 |
| Link shortener | 0.9575 | -0.0038 |
| Percent codes | 0.9537 | 0.0 |

## Known limits

- Scams written in everyday Roman Urdu can be missed, because the training text was converted from translated Urdu and not collected from people.
- One word or a bare number is too little to judge. Such messages are marked low confidence.
- SMS spam stands in for phishing, because no phishing SMS set exists in these languages.
- Translated text is cleaner than real messages, so real accuracy may be lower.
- The legitimate English mail is from 2008 or earlier, so newer styles of mail may be misjudged.
- Attachments, pictures, sender details and the page behind a link are not seen.
