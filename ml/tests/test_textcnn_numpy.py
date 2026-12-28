"""The network that the API uses must score like the PyTorch network that was trained."""
import json
import pickle
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

import numpy as np
import pytest

import textcnn_numpy as n

ROOT = Path(__file__).parents[2]
MODELS, TEXT = ROOT / "models", ROOT / "ml" / "data" / "clean" / "text.parquet"
released = pytest.mark.skipif(not (MODELS / "textcnn.pt").exists(), reason="no released TextCNN")

# Raw probability and app score of model text-v1, computed with PyTorch 2.16. The messages are made up.
FIXED = [
    ("", 0.39888108, 0.2222, []),
    ("ok", 0.17004180, 0.1167, []),
    ("Please send the invoice", 0.51557451, 0.2222, ["please send the invoice"]),
    ("Your account will be closed today unless you confirm your password", 0.83260071, 0.2222,
     ["your account will", "you confirm your password", "account will be closed today"]),
    ("Congratulations! You won a prize, call now to claim it", 1.0, 1.0,
     ["prize call now to claim", "won a prize call now", "call now to claim it"]),
    ("Aap ka account band ho jaye ga, abhi apna pin bhejein", 0.00000219, 0.0024,
     ["aap ka account", "ka account band ho jaye", "ho jaye ga abhi apna"]),
    ("آپ کا اکاؤنٹ بند کر دیا جائے گا، ابھی تصدیق کریں", 0.98987657, 0.6786,
     ["کر دیا جائے گا ابھی", "کا اکاؤنٹ بند کر دیا", "اکاؤنٹ بند کر دیا جائے"]),
    ("تم إيقاف حسابك، يرجى تأكيد كلمة المرور الآن", 0.05185571, 0.0783,
     ["إيقاف حسابك يرجى تأكيد كلمة", "تم إيقاف حسابك يرجى تأكيد", "حسابك يرجى تأكيد كلمة المرور"]),
    ("meeting notes for monday " * 300 + "confirm your password now or your account will be closed", 0.76044905, 0.2222,
     ["password now or your account", "confirm your password now or", "your password now or your"]),
]

# The packages that are only installed for training are blocked, as in the deployed API.
WITHOUT_TRAINING_PACKAGES = """
import json, sys
class Missing:
    def find_spec(self, name, path=None, target=None):
        if name in ("torch", "pandas", "pyarrow", "matplotlib"):
            raise ModuleNotFoundError(name)
sys.meta_path.insert(0, Missing())
sys.path.insert(0, "ml")
from inference import TextBranch, read_json
text = TextBranch("models", read_json("models/manifest.json")["text"])
messages = json.loads(sys.stdin.read())
print(json.dumps([[text.model.probabilities([m])[0], text.score(m)] for m in messages]))
"""


@released
def test_fixed_messages_keep_their_scores_without_pytorch():
    if json.loads((MODELS / "manifest.json").read_text(encoding="utf-8"))["text_model_version"] not in ("text-v1", "text-v2"):  # the same model file
        pytest.skip("the expected scores belong to models text-v1 and text-v2")
    run = subprocess.run([sys.executable, "-c", WITHOUT_TRAINING_PACKAGES], cwd=ROOT, capture_output=True, text=True,
                         input=json.dumps([m for m, *_ in FIXED]), timeout=300)
    assert run.returncode == 0, run.stderr[-2000:]
    for (message, raw, score, reasons), (p, answer) in zip(FIXED, json.loads(run.stdout.splitlines()[-1]), strict=True):
        assert p == pytest.approx(raw, abs=1e-6), message[:70]
        assert (answer["score"], answer["reasons"]) == (score, reasons), message[:70]


@released
def test_real_validation_messages_score_like_pytorch():
    pytest.importorskip("torch", reason="PyTorch is only installed for training")
    pd = pytest.importorskip("pandas", reason="pandas is only installed for training")
    if not TEXT.exists():
        pytest.skip("the training data is not on this computer")
    import textcnn
    from common import prepare
    from evaluation import calibrate

    # Only validation rows are asked for: the test rows stay closed (BR-22).
    val = pd.read_parquet(TEXT, columns=["text", "lang", "split"], filters=[("split", "==", "val")])
    size = val.text.str.len()
    chosen = pd.concat([val.loc[size.nlargest(8).index], val.loc[size.nsmallest(12).index], val.groupby("lang").head(15)])
    assert set(val.split) == {"val"} and chosen.lang.nunique() == 4
    calibrator = json.loads((MODELS / "manifest.json").read_text(encoding="utf-8"))["text"]["calibrator"]
    (torch_net, index, _), (numpy_net, _, _) = textcnn.load(MODELS), n.load(MODELS)
    for text in map(prepare, chosen.text):
        a, b = (max(n.window_scores(net, index, text)) for net in (torch_net, numpy_net))
        assert a == pytest.approx(b, abs=1e-6)
        assert round(float(calibrate(calibrator, a)), 4) == round(float(calibrate(calibrator, b)), 4)
        assert n.top_ngrams(torch_net, index, text, 3) == n.top_ngrams(numpy_net, index, text, 3)


@released
def test_repeated_words_count_at_their_first_place():
    """So the reasons are the same on every processor."""
    net, index, _ = n.load(MODELS)
    ids = n.encode(index, "your account will be closed today " * 80)
    assert all(position < 6 for pushes in net.pushes(ids) for position, _ in pushes)


def changed(folder, name, change):
    """A copy of the released model in which one part of textcnn.pt is different."""
    shutil.copy(MODELS / "textcnn.json", folder)
    with zipfile.ZipFile(MODELS / "textcnn.pt") as old, zipfile.ZipFile(folder / "textcnn.pt", "w") as new:
        for part in old.namelist():
            data = old.read(part)
            if part == name:
                data, before = change(data), data
                assert data != before
            new.writestr(part, data)
    return folder


class RunsCode:
    def __reduce__(self):
        return exec, ("import builtins; builtins.model_file_ran_code = True",)


@released
@pytest.mark.parametrize("name, change, problem", [
    ("data.pkl", lambda b: pickle.dumps(RunsCode(), 2), "exec is not allowed"),
    ("data.pkl", lambda b: b.replace(b"torch\nFloatStorage", b"torch\nHalfStorage"), "HalfStorage is not allowed"),
    ("data.pkl", lambda b: b.replace(b"torch._utils\n_rebuild_tensor_v2", b"torch._utils\n_rebuild_tensor"), "is not allowed"),
    ("data.pkl", lambda b: b.replace(b"K\x00M0uK@", b"K\x01M0uK@"), "tensor layout"),  # starts one number later
    ("data.pkl", lambda b: b.replace(b"K@K\x01\x86", b"K\x01K@\x86"), "tensor layout"),  # other strides
    ("data.pkl", lambda b: b.replace(b"convs.0.bias", b"convs.7.bias"), "do not fit"),
    ("data.pkl", lambda b: b[:-40], None),
    ("data/0", lambda b: b[:-4], "unexpected storage"),
    ("data/0", lambda b: b + bytes(4), "unexpected storage"),
    ("data/7", lambda b: np.float32("nan").tobytes() + b[4:], "not a number"),
    ("byteorder", lambda b: b"big", "byte order"),
])
def test_a_malformed_model_file_is_refused(tmp_path, name, change, problem):
    import builtins
    with pytest.raises((ValueError, pickle.UnpicklingError, EOFError), match=problem):
        n.load(changed(tmp_path, f"textcnn/{name}", change))
    assert not hasattr(builtins, "model_file_ran_code")


@released
def test_word_numbers_outside_the_vocabulary_are_refused(tmp_path):
    config = json.loads((MODELS / "textcnn.json").read_text(encoding="utf-8"))
    config["index"]["the"] = -1
    (tmp_path / "textcnn.json").write_text(json.dumps(config), encoding="utf-8")
    shutil.copy(MODELS / "textcnn.pt", tmp_path)
    with pytest.raises(ValueError, match="vocabulary"):
        n.load(tmp_path)
