---
tags:
  - sentinel-guard
---

# Viva prep

Plain answers to likely questions. Learn the ideas, not the sentences. The measured numbers are in [[Models]].

## The models

> [!question] What does "trained from scratch" mean here, and why is scikit-learn allowed?
> Every number inside our models started from a random or default value and was learned from our own registered data. scikit-learn, XGBoost and PyTorch give us the *method* (the code), not *knowledge*. A pretrained model such as BERT brings knowledge learned by others. We use none, and no hosted AI.

> [!question] What are the three models?
> 1. **Text model:** TF-IDF turns a message into numbers. A word counts more when it is common in this message and rare elsewhere. Logistic regression adds up the evidence.
> 2. **Link model:** XGBoost, many small decision trees. It reads 20 facts about the link, such as length, dots and https. It never opens the link.
> 3. **Language detector:** looks at groups of 1 to 4 letters. If it is unsure, the message cannot be called Safe.

> [!question] Why pieces of words as well as words?
> Attackers misspell on purpose ("ver1fy"). Pieces of 3 to 5 letters still match. They also help with Urdu and Roman Urdu, where one word has many spellings.

> [!question] Why was this text model selected?
> We wrote the rule before seeing results (SRS FR-72): the best validation PR-AUC wins, a tie within 0.01 goes to the faster model, and the winner must beat Naive Bayes.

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
> Opening it could download malware, tell the attacker we exist, or reach machines inside our network. A test blocks all network sockets and shows that scoring still works.

> [!question] What happens if a model crashes or a file is changed?
> The answer is 503 and **no verdict**. A detector that says "Safe" when it is broken is worse than none. Each model file has a hash that is checked at start. One changed byte and the service refuses to start scoring.

> [!question] Could an attacker slow it down with a strange message?
> We tested this. Long runs of accents, 50,000 repeated letters and similar tricks all stay quick, because every pattern runs in linear time.

> [!question] Can one organisation see another's messages?
> The database itself blocks it (row-level security), not only our code. We tested reading and writing across organisations on a real PostgreSQL, and both were refused.

## Weak points to admit first

- A message that is only a number, such as `123`, can score very high. It is marked low confidence.
- Adding the link score sometimes makes results worse on old mail, because old normal links used `http` like phishing links do.
- The Malicious line is low because we set it by the 10% false-alarm limit. An operator can move it.
- A phishing page on a well-known site (for example a free website builder) can look safe.

> [!question] Did you use AI tools to write the code?
> Follow the department's rule and answer truthfully. What matters is that you can explain every part. This page and [[Decisions]] are for that.

Related: [[Demo script]], [[Glossary]], [[Datasets]]
