"""Pick one message per language for the sample buttons, from the 'stream' rows.

Those rows were set aside before training, so they are neither training nor test data.
"""
import json
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
# Chosen by a person from the set-aside rows: short, clear and fit to show in a presentation.
CHOSEN = [("en", "English", "Dear SSA Client"), ("ur", "Urdu", "آپ کو ایک گارنٹی"),
          ("roman_ur", "Roman Urdu", "aap ko jeet gaya hai! aik"), ("ar", "Arabic", "يمكنك الحصول على مكافأة نقدية")]


def main():
    d = pd.read_parquet(ROOT / "ml" / "data" / "clean" / "text.parquet")
    d = d[(d.split == "stream") & (d.label == 1)]
    out = []
    for lang, name, start in CHOSEN:
        found = d[(d.lang == lang) & d.text.str.startswith(start)].sort_values("hash")
        out.append({"language": lang, "name": name, "message": found.iloc[0].text})
    (ROOT / "web" / "lib" / "samples.json").write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
