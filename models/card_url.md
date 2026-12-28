# URL model url-v0

**Model:** XGBoost on 20 features of the link's characters, trained by the team (seed 231154). The link is never opened.

**Data:** PhiUSIIL, Common Crawl page addresses, and links from legitimate training mail. OpenPhish of 2026-12-28 is used only for testing.

## Test results

Not evaluated on the test sets yet. This is a development version.

## Known limits

- Common Crawl pages are assumed safe. They were not checked one by one.
- A phishing page on a well-known website looks safe, because only the address is read.
- The target of a shortened link is unknown, because links are never opened.
