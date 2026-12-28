# Language detector language-v2

**Model:** character 1 to 4-letter TF-IDF with logistic regression, trained by the team (seed 231154).

**Classes:** English, Urdu, Roman Urdu, Arabic, other.

## Test results

{
 "n": 47521,
 "accuracy_full_text": 0.9938,
 "accuracy_3_to_12_words": 0.9811,
 "recall_by_language": {
  "en": 0.9812,
  "ur": 0.9821,
  "roman_ur": 0.9886,
  "ar": 0.9948,
  "other": 0.992
 },
 "supported_flagged_unsure": 0.0516,
 "other_languages_flagged_unsure": 0.9977
}

## Known limits

- "Other" was learned from 17 languages. A language outside those may be misread.
- Very short messages and messages that mix languages are harder.
