"""Pick the messages of the sample buttons in Model Lab, and one for each language on the website, from the 'stream' rows.

Those rows were set aside before training, so they are neither training nor test data.
"""
import json
from pathlib import Path

import pandas as pd

from make_test_mails import picked  # the same hand-picked messages as Mail Guard shows

ROOT = Path(__file__).resolve().parents[1]
# Chosen by a person from the set-aside rows: short, clear and fit to show in a presentation.
CHOSEN = [("en", "English", "Dear SSA Client"), ("ur", "Urdu", "آپ کو ایک گارنٹی"),
          ("roman_ur", "Roman Urdu", "aap ko jeet gaya hai! aik"), ("ar", "Arabic", "يمكنك الحصول على مكافأة نقدية")]


def save(name, messages):
    (ROOT / "web" / "lib" / name).write_text(json.dumps(messages, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def main():
    d = pd.read_parquet(ROOT / "ml" / "data" / "clean" / "text.parquet")
    names = {lang: name for lang, name, _ in CHOSEN}
    pool = sorted(({"language": m["lang"], "name": names[m["lang"]], "message": m["text"], "phishing": m["malicious"]} for m in picked(d)),
                  key=lambda m: list(names).index(m["language"]))
    save("sample-pool.json", pool)
    d = d[(d.split == "stream") & (d.label == 1)]
    out = []
    for lang, name, start in CHOSEN:
        found = d[(d.lang == lang) & d.text.str.startswith(start)].sort_values("hash")
        out.append({"language": lang, "name": name, "message": found.iloc[0].text})
    save("samples.json", out)


if __name__ == "__main__":
    main()
