# Language detector language-v0

**Model:** character 1 to 4-letter TF-IDF with logistic regression, trained by the team (seed 231154).

**Classes:** English, Urdu, Roman Urdu, Arabic, other.

## Test results

Not evaluated on the test sets yet. This is a development version.

## Known limits

- "Other" was learned from 17 languages. A language outside those may be misread.
- Very short messages and messages that mix languages are harder.
