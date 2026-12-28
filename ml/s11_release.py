"""Write the released model files, their hashes and the model cards (FR-76).

Usage: python ml/s11_release.py v1 [--accept-missed]
"""
import json
import shutil
import sys

from common import SEED
from evaluation import log
from inference import read_json
from s1_manifest import ROOT, read, sha256
from s8_select import WORK, fingerprint, model_files

MODELS = ROOT.parent / "models"
MAX_BYTES = 200 * 1024 * 1024
TEXT_NAMES = {"tfidf_lr": "TF-IDF with logistic regression", "naive_bayes": "Multinomial Naive Bayes", "textcnn": "TextCNN"}


def optional(name):
    path = ROOT / "reports" / name
    return read_json(path) if path.exists() else None


def line(name, m):
    return (f"| {name} | {m['n']} | {m['accuracy']} | {m['precision']} | {m['recall']} | {m.get('fpr', '-')} | "
            f"{m.get('pr_auc', '-')} | {m['ece']} |")


TABLE = "| Set | Rows | Accuracy | Precision | Recall | False-positive rate | PR-AUC | Calibration error |\n|---|---|---|---|---|---|---|---|"


def cards(version, selection, evaluation, robustness):
    done = evaluation is not None
    pending = "Not evaluated on the test sets yet. This is a development version."
    text_metrics = "\n".join([TABLE] + [line(k, m) for k, m in evaluation["text"]["models"].items()]) if done else pending
    by_language = "\n".join([TABLE] + [line(k, m) for k, m in evaluation["by_language"].items()]) if done else pending
    url_metrics = "\n".join([TABLE] + [line(k, m) for k, m in evaluation["url"]["models"].items()]) if done else pending
    tricks = "\n".join(["| Trick | Recall on messages | Drop |", "|---|---|---|"] + [
        f"| {r['name']} | {r['messages']['malicious']} | {r['messages_drop']} |" for r in robustness["tricks"].values()]) if robustness else pending
    yield "text", f"""# Text model text-{version}

**Model:** {TEXT_NAMES[selection['text']['kind']]}, trained by the team from default or random values (seed {SEED}).

**Use:** gives the probability that a message is phishing, in English, Urdu, Roman Urdu or Arabic. It supports a person's decision. It is not a security boundary.

**Data:** English mail (Nazario, Nigerian fraud, Enron, SpamAssassin, Ling, CEAS 2008) and SMS in four languages. Urdu and Arabic are machine translations. Roman Urdu is converted from that Urdu.

## Test results

{text_metrics}

## Complete verdict by language

{by_language}

## Evasion tricks

{tricks}

## Known limits

- Scams written in everyday Roman Urdu can be missed, because the training text was converted from translated Urdu and not collected from people.
- One word or a bare number is too little to judge. Such messages are marked low confidence.
- SMS spam stands in for phishing, because no phishing SMS set exists in these languages.
- Translated text is cleaner than real messages, so real accuracy may be lower.
- The legitimate English mail is from 2008 or earlier, so newer styles of mail may be misjudged.
- Attachments, pictures, sender details and the page behind a link are not seen.
"""
    yield "url", f"""# URL model url-{version}

**Model:** XGBoost on {len(selection['url']['features'])} features of the link's characters, trained by the team (seed {SEED}). The link is never opened.

**Data:** PhiUSIIL, Common Crawl page addresses, and links from legitimate training mail. OpenPhish of 2026-12-28 is used only for testing.

## Test results

{url_metrics}

## Known limits

- Common Crawl pages are assumed safe. They were not checked one by one.
- On new phishing sites never seen before, recall is much lower than on the test links. See `newest_links` in the report.
- 43 of the 229 newest links were scored by a development version before the official evaluation. No model or setting was changed because of it.
- A phishing page on a well-known website looks safe, because only the address is read.
- The target of a shortened link is unknown, because links are never opened.
"""
    yield "language", f"""# Language detector language-{version}

**Model:** character 1 to 4-letter TF-IDF with logistic regression, trained by the team (seed {SEED}).

**Classes:** English, Urdu, Roman Urdu, Arabic, other.

## Test results

{json.dumps(evaluation['language_detector'], indent=1) if done else pending}

## Known limits

- "Other" was learned from 17 languages. A language outside those may be misread.
- Very short messages and messages that mix languages are harder.
"""


def gates(evaluation, robustness, deployed):
    """FR-77: what a new version must meet before it replaces the one in use."""
    c = evaluation["composite"]
    checks = {"accuracy at least 0.80 (NFR-05)": c["accuracy"] >= 0.80, "false positives at most 0.10 (NFR-07)": c["fpr"] <= 0.10,
              "recall at least 0.75 (NFR-28)": c["recall"] >= 0.75}
    before = (deployed or {}).get("robustness")
    if before:
        checks["robust recall not more than 2 points lower"] = robustness["overall_recall"] >= before["overall_recall"] - 0.02
    return checks


def main(version, accept_missed=False):
    selection = read_json(WORK / "selection.json")
    evaluation, robustness = optional(f"evaluation_{version}.json"), optional(f"robustness_{version}.json")
    for report in (evaluation, robustness):
        if report and report["fingerprint"] != fingerprint(selection):
            raise SystemExit("The models or settings changed after the evaluation. Evaluate a new version first.")
    kind = selection["text"]["kind"]
    sources = model_files(kind)
    if missing := [str(s) for s in sources if not s.exists()]:
        raise SystemExit(f"Missing model files: {missing}")
    deployed = read_json(MODELS / "report.json") if (MODELS / "report.json").exists() else None
    if deployed and deployed.get("evaluation") and not (evaluation and robustness):
        raise SystemExit("A test report is missing, so this version cannot replace a tested one (FR-77).")
    checks = gates(evaluation, robustness, deployed) if evaluation and robustness else {}
    if not all(checks.values()) and not accept_missed:
        raise SystemExit(f"Release gate missed: {[k for k, met in checks.items() if not met]}. Use --accept-missed to release anyway; it is recorded.")
    reports = {n: optional(f"{n}.json") for n in ("text", "url", "langid", "selection", "data", "translit")}

    MODELS.mkdir(exist_ok=True)
    for old in MODELS.glob("*"):
        if old.suffix in {".joblib", ".json", ".pt", ".md"}:
            old.unlink()
    for source in sources:
        shutil.copyfile(source, MODELS / source.name)
    for name, card in cards(version, selection, evaluation, robustness):
        (MODELS / f"card_{name}.md").write_text(card, encoding="utf-8", newline="\n")
    if kind == "textcnn":
        cnn = read_json(WORK / "textcnn" / "textcnn.json")
        settings = {k: cnn[k] for k in ("embedding", "filters", "dropout", "lr", "padded", "disguised", "epoch") if k in cnn}
        vocabulary = cnn["vocabulary_size"] - 2
    else:
        settings = reports["text"]["params" if kind == "tfidf_lr" else "naive_bayes_params"]
        vocabulary = reports["text"]["vocabulary"]
    lab = {"version": version, "text_model": {"kind": kind, "vocabulary": vocabulary, "settings": settings}, "evaluation": evaluation, "robustness": robustness, "reports": reports,
           "datasets": [{k: v for k, v in s.items() if k != "files"} for s in read()["sources"].values()]}
    # The file hashes, kept in the repository because ml/data is not (BR-23).
    shutil.copyfile(ROOT / "data" / "manifest.json", ROOT / "reports" / "dataset_manifest.json")
    (MODELS / "report.json").write_text(json.dumps(lab, ensure_ascii=False), encoding="utf-8")
    files = {p.name: {"sha256": sha256(p), "bytes": p.stat().st_size} for p in sorted(MODELS.glob("*"))
             if p.suffix in {".joblib", ".json", ".pt", ".md"} and p.name != "manifest.json"}
    if sum(f["bytes"] for f in files.values()) > MAX_BYTES:
        raise SystemExit("release is over 200 MB")
    manifest = {
        "version": version, "text_model_version": f"text-{version}", "url_model_version": f"url-{version}",
        "language_model_version": f"language-{version}", "seed": SEED, "initialisation": "random or default values; nothing pretrained",
        "datasets": list(read()["sources"]), "hyperparameters": {"text": settings, "url": reports["url"]["params"]},
        "text": selection["text"], "url": selection["url"], "langid": selection["langid"], "thresholds": selection["thresholds"],
        "metrics": {k: evaluation["composite"][k] for k in ("accuracy", "precision", "recall", "fpr", "f1", "pr_auc", "ece")} if evaluation else None,
        "release_checks": checks, "second_member_approval": "pending (FR-77 c)", "files": files,
    }
    (MODELS / "manifest.json").write_text(json.dumps(manifest, indent=1, ensure_ascii=False), encoding="utf-8")
    log(released=version, checks=checks, files={k: v["sha256"][:12] for k, v in files.items()})
    print(version, "released:", ", ".join(f"{k} ({v['bytes'] / 1e6:.1f} MB)" for k, v in files.items()))


if __name__ == "__main__":
    main(sys.argv[1], "--accept-missed" in sys.argv)
