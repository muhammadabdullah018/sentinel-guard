---
tags:
  - sentinel-guard
---

# Viva prep

Plain answers to likely questions. Learn the ideas, not the sentences. The measured numbers are in [[Models]]. Updated 2026-12-29 for `v2` and Mail Guard.

## Learn these six first

> [!question] How did you train and test? (five sentences)
> 1. We collected 61,881 messages and 208,387 links from public datasets, removed copies, and split them 70% training, 15% validation, 15% test.
> 2. We trained three models from zero on our laptop: TextCNN for words, XGBoost for links, and a language detector.
> 3. Validation data chose the models and the limits.
> 4. Then we opened the test once for each version: 9,106 messages the models had never seen, 1,023 of them malicious.
> 5. `v2` is right on 98.2%, catches 91.6% of the scams, has 1.0% false alarms, and 92.1% of its "Malicious" answers are correct. A model that always says "safe" would already get 88.8% accuracy, so look at the other three numbers.

> [!question] What is the difference between v1 and v2?
> The trained models are the same. Only the mixing changed: the text now counts 75% and the link 25% (before, 50% each), and Malicious starts above 0.28.
>
> | On the same test | `v1` | `v2`, in use |
> |---|---|---|
> | Accuracy | 90.4% | 98.2% |
> | Precision | 54.3% | 92.1% |
> | Scams caught | 92.6% | 91.6% |
> | False alarms | 9.9% (798) | 1.0% (80) |
> | Worst loss under a trick (padding) | 13.1 points | 13.8 points |

> [!question] Did v2 pass your own release rule? (FR-77)
> **No, and we say so.** FR-77 allows 2.00 points less recall under tricks. `v2` lost 2.05 points (87.69% against 89.74%), so it missed by 0.05. We released it as a written exception, because false alarms fell from 798 to 80. The rule also needs the approval of the second member: that is **still pending**. The supervisor has not been asked yet. We did not change `v2` after its test.

> [!question] A hacker changes the mail between sender and receiver and adds a link. What does your project do? (30 seconds)
> "Mail Guard reads every new mail before the user acts on it. Most mail carries a DKIM signature, which holds a fingerprint of the text. We compute the fingerprint again. If someone added a link on the way, it no longer fits, so the mail can never be called Safe. We also read Gmail's own signature check, compare the address a link shows with the address it opens, and score the link with our model. The mail then leaves the inbox."
>
> **Honest limits:**
> - A mail without a signature has no fingerprint to compare.
> - A hacker inside the sender's own account signs correctly. Then only our models can catch it.
> - We do not stop the change itself and we do not encrypt mail. We stop the changed mail from staying in the inbox.
> - Some mailing lists change mail for good reasons and can be flagged.
> - In `v2` a link alone adds at most 0.25, and Malicious starts above 0.28. So harmless words with a very bad link become **Suspicious**, not Malicious. With a link score below about 0.89 and a text score of 0 they can even be Safe, if there is no sign of a change.
> - The changed mail in the demo is made by our test sender. It is not a real attack on a real network.

> [!question] Is it Supabase or PostgreSQL?
> Both. PostgreSQL is the database. Supabase is the company that hosts it and adds sign-in and the live feed. Today with `-Local` we show a PostgreSQL on this laptop with a small stand-in for the Supabase parts. The tables and access rules are the same files.

> [!question] Why does a mail go to the Bin and is not erased?
> Because the models make mistakes: 80 of 8,083 safe test messages were called Malicious. Malicious mail goes to Spam, and after 8 seconds to the Bin, where Gmail keeps it for 30 days. "Put back" undoes it. Suspicious mail only goes to Spam. Only our own test mails are ever erased, with the clean-up button.

> [!question] Is the live demo a test result?
> No. The demo has a few messages, some of its links are also in our test set, and the public link list changes. It shows that the system runs. The result is the one test on 9,106 unseen messages.

## The models

> [!question] What does "trained from scratch" mean here, and why is scikit-learn allowed?
> Every number inside our models started from a random or default value and was learned from our own registered data. scikit-learn, XGBoost and PyTorch give us the *method* (the code), not *knowledge*. A pretrained model such as BERT brings knowledge learned by others. We use none, and no hosted AI.

> [!question] What are the three models?
> 1. **Text model: TextCNN**, a small neural network. It turns each word into 64 numbers that start random, slides over the message looking for phrases of 3, 4 and 5 words, keeps the strongest match of each of its 300 detectors, and adds them up. About 2 million weights, all learned here.
> 2. **Link model:** XGBoost, many small decision trees. It reads 20 facts about the link, such as length, dots and https. It never opens the link.
> 3. **Language detector:** looks at groups of 1 to 4 letters. If it is unsure, the message cannot be called Safe.

> [!question] What did you compare the text model with?
> With "always say safe", Naive Bayes, and TF-IDF with logistic regression, all on the same data. TF-IDF counts how special a word is to a message, then logistic regression adds up the evidence.

> [!question] Why was this text model selected?
> We wrote the rule before seeing results (SRS FR-72): the best validation PR-AUC wins, a tie within 0.01 goes to the faster model, and the winner must beat Naive Bayes. TextCNN had 0.9719 and TF-IDF 0.9698, which is a tie, and TextCNN was faster (11.6 ms against 14.4 ms when it was chosen, 7.3 against 9.6 ms when measured again for `v2`).
> **Be honest:** on the test set TF-IDF scored slightly higher (0.968 against 0.965). The difference is inside the error range. We did not switch, because choosing after seeing the test would be cheating.

> [!question] Why PR-AUC and not only accuracy?
> Only about 11 in 100 of our messages are malicious. A model that always says "safe" would be 89% accurate and useless. PR-AUC looks at how well the malicious ones are found.

> [!question] What is calibration, and why before adding two scores?
> A raw score of 0.8 may not mean 80%. Calibration fixes that on validation data. We add the two scores, so they must mean the same thing first.

## The data

> [!question] How do you know the test score is not leakage?
> - Exact copies were removed before splitting.
> - The four translations of one SMS always share a split. So do messages that differ only in numbers or links, or start with the same 30 words.
> - Links are split by site, so the same site is never in training and test.
> - The split script stops if anything overlaps.
> - The test was opened once per version. The program refuses a second time.

> [!question] Did the model learn the source instead of phishing?
> It started to. We checked its strongest words and found `enron` and the names of mailbox owners. We removed those words and dropped punctuation, because the old corpora space it differently. For links, every safe link in PhiUSIIL began with `https://www.` and had no path, so we added 44,418 Common Crawl links and ignore `www.`.
> **Be honest:** some topic words, such as "linguistics", still hint at the source.

> [!question] How did you get Roman Urdu data, and why trust it?
> No public Roman Urdu phishing set exists. We learned spelling from 1,035,981 Urdu and Roman Urdu sentence pairs and converted the Urdu messages. It is a stand-in, not real messages. That is why real messages from the team are needed as a separate test.

> [!question] Is spam the same as phishing?
> No. For SMS we use spam as a stand-in, because there is no phishing SMS set in these languages. English also has real phishing mail. We say so on the Model Lab screen.

## Safety (comment C-3)

> [!question] What happens with a virus file?
> The API accepts JSON text only. A file upload gets 415 and nothing is stored.

> [!question] Why never open the link?
> Opening it could download malware, tell the attacker we exist, or reach machines inside our network. A test watches every network call from the moment the program starts, loads the real models, scores links that point inside the network, and shows that no call was tried (`api/tests/test_real_models.py`).

> [!question] What happens if a model crashes or a file is changed?
> The answer is 503 and **no verdict**. A detector that says "Safe" when it is broken is worse than none. Each model file has a hash that is checked at start. One changed byte and the service refuses to start scoring. The same test file proves it by changing one byte in each model file.

> [!question] Could an attacker slow it down with a strange message?
> We tested this. Long runs of accents, 50,000 repeated letters and similar tricks all stay quick, because every pattern runs in linear time.

> [!question] Can one organisation see another's messages?
> The database itself blocks it (row-level security), not only our code. We tested reading and writing across organisations on a real PostgreSQL, and both were refused.

## Weak points to admit first

- **Padding:** 2,000 harmless words after a scam cut recall by 13.8 points (`v1`: 13.1). The target was at most 10. This target was missed.
- **Everyday Roman Urdu:** made-up phrases such as "Aap ka account block ho gaya hai, foran apna PIN bhejen" were missed in our own trials. The training text was converted, not collected. Real messages are the next step.
- **Urdu, Roman Urdu and Arabic recall** is 74% to 80%, against 96% in English, and each test has fewer than 80 scams, so the true value could be about 10 points higher or lower.
- **New phishing sites:** the link model catches 75% of the newest links, but only 55% on sites it has never seen.
- **Precision was 54% in `v1`** and is 92.1% in `v2`. The price is about 1 point of recall: 86 scams are missed instead of 76.
- **Old normal mail:** 34% of links from old legitimate mail look suspicious, because they use `http`, as phishing links do.
- **Links without http:** inside a message, only links that start with `http` or `www` are checked as links. `site.com/login` is read as words. In the links box every form is checked. The message rule avoids treating every "word.word" as a link. An `ftp://` link is also not checked.
- **CEAS 2008 mail:** the SRS left it out unless decided otherwise. We use its normal mail as safe examples. In `v2` 1.5% of it is wrongly called Malicious.
- **Early look:** 43 of the 229 newest links were scored in a trial run before the official evaluation. We changed nothing because of it, and we say so.
- One word, such as "hello", or a bare number is too little to judge. It is marked low confidence.

> [!question] Why do you need both models?
> Each has a job. Together they give far fewer false alarms than the text model alone (1.0% against 6.5%), but they catch fewer scams (91.6% against 96.7%). A link sent with no text can only be judged by the link model.

> [!question] Did you use AI tools to write the code?
> Follow the department's rule and answer truthfully. What matters is that you can explain every part. This page and [[Decisions]] are for that.

Related: [[Demo script]], [[Glossary]], [[Datasets]]
