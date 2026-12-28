"""Train every model yourself, from the raw datasets, without touching the released models.

It copies the training code and the datasets to .local/my-training and works only there. At the end
it shows your scores beside those of the released version. Both are validation scores: the test sets
stay closed, because each released version may open them only once (BR-22).

Usage: .venv/Scripts/python tools/train_myself.py            everything, about 3 hours on our laptop
       .venv/Scripts/python tools/train_myself.py --quick    without TextCNN, the neural network
Stop it with Ctrl+C whenever you like. Run it again and it continues with the first unfinished step.
"""
import json
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MINE = ROOT / ".local" / "my-training"
STEPS = [
    ("s1_manifest", "Check every dataset file and record its hash"),
    ("s2_translit", "Learn how Urdu words are written in Roman Urdu"),
    ("s3_clean_split", "Clean the data and split it into training, validation and test"),
    ("s4_langid", "Train the language detector"),
    ("s5_text", "Train the simple text models: Naive Bayes and logistic regression"),
    ("s6_url", "Train the link model: XGBoost"),
    ("s7_textcnn", "Train the neural network: TextCNN. This is the longest step"),
    ("s8_select", "Compare the models, pick the winner and set the thresholds"),
]


def left_to_do(steps, finished):
    """Continue at the first unfinished step. Everything after it is run again, because it uses its output."""
    names = [name for name, _ in steps]
    first = next((i for i, name in enumerate(names) if name not in finished), len(names))
    return steps[first:]


def table(mine, released):
    rows = [("Text: " + kind, "text_candidates", kind) for kind in released["text_candidates"]]
    rows += [("Links: " + kind, "url_candidates", kind) for kind in released["url_candidates"]]
    lines = [f"{'Validation PR-AUC (1.0 is perfect)':<38}{'Yours':>10}{'Released':>10}"]
    for label, group, kind in rows:
        score = mine[group].get(kind)
        lines.append(f"{label:<38}{score['val_pr_auc'] if score else 'not run':>10}{released[group][kind]['val_pr_auc']:>10}")
    for label, key in (("Accuracy, complete verdict", "accuracy"), ("Malicious messages caught", "recall"), ("False alarms", "fpr")):
        lines.append(f"{label:<38}{mine['validation_composite'][key]:>10.1%}{released['validation_composite'][key]:>10.1%}")
    lines.append(f"{'Chosen text model':<38}{mine['text_selected']:>10}{released['text_selected']:>10}")
    return "\n".join(lines)


def main(quick):
    raw = ROOT / "ml" / "data" / "raw"
    if not (raw / "sms_multilingual.csv").exists():
        raise SystemExit("The datasets are not here. Copy the ml/data folder first (WORKFLOW.md, section 2).")
    (MINE / "ml" / "reports").mkdir(parents=True, exist_ok=True)
    (MINE / "ml" / "data").mkdir(exist_ok=True)
    for script in (ROOT / "ml").glob("*.py"):
        shutil.copyfile(script, MINE / "ml" / script.name)
    if not (MINE / "ml" / "data" / "raw").exists():
        print("Copying the datasets (about 500 MB)...", flush=True)
        shutil.copytree(raw, MINE / "ml" / "data" / "raw.part", dirs_exist_ok=True)
        (MINE / "ml" / "data" / "raw.part").rename(MINE / "ml" / "data" / "raw")

    done = MINE / "finished.json"
    finished = json.loads(done.read_text()) if done.exists() else []
    steps = [s for s in STEPS if not (quick and s[0] == "s7_textcnn")]
    todo = left_to_do(steps, finished)
    # Forget the later steps now, so an interruption cannot leave an out-of-date one marked as finished.
    finished = [name for name, _ in steps[:len(steps) - len(todo)]]
    done.write_text(json.dumps(finished))
    for name, what in todo:
        print(f"\n[{name}] {what}", flush=True)
        started = time.time()
        answer = subprocess.run([sys.executable, str(MINE / "ml" / f"{name}.py")], cwd=MINE, env={**os.environ, "PYTHONUTF8": "1"})
        if answer.returncode:
            raise SystemExit(f"{name} stopped with an error, shown above. Fix it and run this again: it continues here.")
        finished.append(name)
        done.write_text(json.dumps(finished))
        print(f"[{name}] finished in {(time.time() - started) / 60:.1f} minutes", flush=True)

    mine, released = (json.loads((folder / "ml" / "reports" / "selection.json").read_text(encoding="utf-8")) for folder in (MINE, ROOT))
    result = table(mine, released)
    (MINE / "result.txt").write_text(result + "\n", encoding="utf-8")
    print(f"\n{result}\n\nSaved in {MINE / 'result.txt'}. The released models were not changed.")


if __name__ == "__main__":
    if set(sys.argv[1:]) - {"--quick"}:
        raise SystemExit(__doc__)
    main("--quick" in sys.argv)
