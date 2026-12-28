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
> 1. **Text model: TextCNN**, a small neural network. It turns each word into 64 numbers that start random, slides over the message looking for phrases of 3, 4 and 5 words, keeps the strongest match of each of its 300 detectors, and adds them up. About 2 million weights, all learned here.
> 2. **Link model:** XGBoost, many small decision trees. It reads 20 facts about the link, such as length, dots and https. It never opens the link.
> 3. **Language detector:** looks at groups of 1 to 4 letters. If it is unsure, the message cannot be called Safe.

> [!question] What did you compare the text model with?
> With "always say safe", Naive Bayes, and TF-IDF with logistic regression, all on the same data. TF-IDF counts how special a word is to a message, then logistic regression adds up the evidence.

> [!question] Why was this text model selected?
> We wrote the rule before seeing results (SRS FR-72): the best validation PR-AUC wins, a tie within 0.01 goes to the faster model, and the winner must beat Naive Bayes. TextCNN had 0.9719 and TF-IDF 0.9698, which is a tie, and TextCNN was faster (11.6 ms against 14.4 ms).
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

- **Padding:** 2,000 harmless words after a scam cut recall by 13.1 points. The target was at most 10. This target was missed.
- **Everyday Roman Urdu:** made-up phrases such as "Aap ka account block ho gaya hai, foran apna PIN bhejen" were missed in our own trials. The training text was converted, not collected. Real messages are the next step.
- **Urdu, Roman Urdu and Arabic recall** is 78% to 82%, against 96% in English, and each test has fewer than 80 scams, so the true value could be about 9 points higher or lower.
- **New phishing sites:** the link model catches 75% of the newest links, but only 55% on sites it has never seen.
- **Precision is 54%:** of the messages called Malicious, about half are. The line is set by the 10% false-alarm limit and most messages are safe. An operator can move it.
- **Old normal mail:** 34% of links from old legitimate mail look suspicious, because they use `http`, as phishing links do.
- **Links without http:** inside a message, only links that start with `http` or `www` are checked as links. `site.com/login` is read as words. In the links box every form is checked. The message rule avoids treating every "word.word" as a link.
- **CEAS 2008 mail:** the SRS left it out unless decided otherwise. We use its normal mail as safe examples. It causes 466 of the 798 false alarms, largely because it is the biggest group of normal mail in the test.
- **Early look:** 43 of the 229 newest links were scored in a trial run before the official evaluation. We changed nothing because of it, and we say so.
- One word, such as "hello", or a bare number is too little to judge. It is marked low confidence.

> [!question] Why is the text model better alone than the complete verdict?
> Alone it has 6.5% false alarms, together 9.9%. The link score raises some normal old mail. But a scam with innocent words and a bad link is only caught by the link model, so both are needed. Learning the weights is a good next step.

> [!question] Did you use AI tools to write the code?
> Follow the department's rule and answer truthfully. What matters is that you can explain every part. This page and [[Decisions]] are for that.

Related: [[Demo script]], [[Glossary]], [[Datasets]]
