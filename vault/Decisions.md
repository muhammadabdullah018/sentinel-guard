---
tags:
  - sentinel-guard
---

# Decisions

The big decisions are in `GOAL.md`. This page lists the smaller ones made while building.

| Date | Decision | Why |
|---|---|---|
| 2026-12-28 | Work stays on the `master` branch | New repository with no earlier work to protect, and nothing is pushed |
| 2026-12-28 | PhiUSIIL comes from a Hugging Face mirror | UCI sent about 6 KB per second. The official file arrived later and all 235,795 rows matched the mirror |
| 2026-12-28 | Common Crawl page addresses added as safe links | SPEC 4.4 asks for safe links with paths when the shortcut check fails, and it did |
| 2026-12-28 | Safe homepages capped at 50,000 | They all look the same and would drown the others |
| 2026-12-28 | `www.`, a lone final `/` and needless percent codes are ignored in URL features | They do not change the page, and `www.` was a shortcut |
| 2026-12-28 | Messages that differ only in numbers or links, or share their first 30 words, share a split | Stricter than the exact-duplicate rule. It lowers template leakage but cannot rule it out |
| 2026-12-28 | The transliterator rejects spellings that belong to another word | The training corpus has systematic errors |
| 2026-12-28 | Mails are cut at 10,000 characters for training | Keeps memory low; few mails are longer |
