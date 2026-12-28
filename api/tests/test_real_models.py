"""The released models, loaded as the service loads them. Skipped only when no release is present."""
import json
import shutil
import subprocess
import sys

import pytest

from api.scoring import ROOT, Scorer

MODELS = ROOT / "models"
pytestmark = pytest.mark.skipif(not (MODELS / "manifest.json").exists(), reason="no released models")


# Watches every socket call from the first line on, so a download while loading is seen too.
WATCHED = """
import json, sys
tried = []
def watch(event, args):
    if event in ("socket.connect", "socket.sendto", "socket.sendmsg", "socket.getaddrinfo", "socket.gethostbyname", "socket.gethostbyaddr"):
        tried.append(event)
        raise OSError("no network in this test")
sys.addaudithook(watch)
from api.scoring import Scorer
r = Scorer().score("Verify now at http://canary.team.test/login or www.canary.test/a",
                   ["http://169.254.169.254/latest/", "http://user@bit.ly/x", "http://xn--pple-43d.test/"])
seen = list(tried)
import socket
try:
    socket.getaddrinfo("canary.test", 80)
except OSError:
    pass
print(json.dumps({"tried": seen, "watching": len(tried) > len(seen), "urls": len(r["urls"]), "url": r["url_score"], "nlp": r["nlp_score"]}))
"""


def test_real_models_never_touch_the_network():
    """FR-57: loading and scoring make no lookup and no connection, not even for links into the network."""
    run = subprocess.run([sys.executable, "-c", WATCHED], cwd=ROOT, capture_output=True, text=True, timeout=300)
    assert run.returncode == 0, run.stderr[-2000:]
    r = json.loads(run.stdout.splitlines()[-1])
    assert r["tried"] == [] and r["watching"], r
    assert r["urls"] == 5 and 0 <= r["url"] <= 1 and 0 <= r["nlp"] <= 1


@pytest.mark.parametrize("name", ["textcnn.pt", "url.json", "langid.joblib"])
def test_a_changed_model_file_is_refused(tmp_path, name):
    """FR-58: one changed byte and nothing is loaded."""
    copy = tmp_path / "models"
    shutil.copytree(MODELS, copy)
    data = bytearray((copy / name).read_bytes())
    data[len(data) // 2] ^= 1
    (copy / name).write_bytes(data)
    with pytest.raises(ValueError, match=f"hash mismatch: {name}"):
        Scorer(copy)
