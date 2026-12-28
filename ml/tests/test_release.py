"""The release gate (FR-77). It must stop before it touches the released files."""
import json

import pytest

import s11_release as r


def test_an_untested_version_cannot_replace_a_tested_one(tmp_path, monkeypatch):
    (tmp_path / "report.json").write_text(json.dumps({"evaluation": {"composite": {}}}), encoding="utf-8")
    monkeypatch.setattr(r, "MODELS", tmp_path)
    monkeypatch.setattr(r, "optional", lambda name: None)
    monkeypatch.setattr(r, "read_json", lambda path: json.loads(path.read_text(encoding="utf-8")) if path.parent == tmp_path else {"text": {"kind": "textcnn"}})
    monkeypatch.setattr(r, "model_files", lambda kind: [])
    with pytest.raises(SystemExit, match="test report is missing"):
        r.main("v9", accept_missed=True)
    assert [p.name for p in tmp_path.iterdir()] == ["report.json"]


def test_recall_under_tricks_may_fall_by_two_points_at_most():
    good = {"composite": {"accuracy": 0.9, "fpr": 0.05, "recall": 0.9}}
    before = {"robustness": {"overall_recall": 0.90}}
    assert all(r.gates(good, {"overall_recall": 0.881}, before).values())
    assert not all(r.gates(good, {"overall_recall": 0.879}, before).values())
