"""Load verified models, score a message in two parallel branches and decide the verdict."""
import hashlib
import math
import sys
import threading
import time
from concurrent.futures import Future
from concurrent.futures import TimeoutError as BranchTimeout
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "ml"))  # the same code that prepared the training data

from inference import MAX_URLS, LanguageDetector, TextBranch, UrlBranch, collect_urls, composite, decide, read_json  # noqa: E402,F401

BRANCH_SECONDS = 5.0
MAX_ABANDONED = 8


class AnalysisUnavailable(Exception):
    """A branch is missing, failed or was too slow. The caller must not give a verdict (BR-18).
    running holds the threads that were too slow and still use the processor."""

    def __init__(self, reason, running=()):
        super().__init__(reason)
        self.running = running


def composite_score(nlp, url, w_nlp, w_url):
    return float(composite([nlp], [url], w_nlp, w_url)[0])


class Scorer:
    def __init__(self, folder=ROOT / "models"):
        folder = Path(folder)
        manifest = read_json(folder / "manifest.json")
        # Check every file before opening any of them (FR-58).
        for name, expected in manifest["files"].items():
            if Path(name).name != name:
                raise ValueError("file name outside the model folder")
            if hashlib.sha256((folder / name).read_bytes()).hexdigest() != expected["sha256"]:
                raise ValueError(f"hash mismatch: {name}")
        needed = {"text.joblib"} if manifest["text"]["kind"] != "textcnn" else {"textcnn.pt", "textcnn.json"}
        if not needed | {"url.json", "langid.joblib", "report.json"} <= set(manifest["files"]):
            raise ValueError("a model file is not listed in the manifest")
        self.manifest = manifest
        self.versions = {"nlp_model_version": manifest["text_model_version"], "url_model_version": manifest["url_model_version"]}
        self.text = TextBranch(folder, manifest["text"])
        self.url = UrlBranch(folder, manifest["url"])
        self.language = LanguageDetector(folder, manifest["langid"])
        self.report = read_json(folder / "report.json")
        self.abandoned = []
        # Warm up without the 5 second limit: on a very small processor the first score can take longer.
        self._text_branch("warm up")
        self.url.score(["http://example.com/a"])

    def _text_branch(self, message):
        return self.text.score(message), self.language.score(message)

    def _start(self, work, *args):
        """Run in its own thread. A stuck thread cannot be stopped, so it is left behind and never reused."""
        future = Future()

        def run():
            try:
                future.set_result((work(*args), time.perf_counter()))
            except Exception as error:
                future.set_exception(error)

        thread = threading.Thread(target=run, daemon=True)
        future.started = time.perf_counter()
        thread.start()
        return future, thread

    def stuck(self):
        """Too many threads never came back, so no more work is taken on."""
        self.abandoned = [t for t in self.abandoned if t.is_alive()]
        return len(self.abandoned) >= MAX_ABANDONED

    def score(self, message, urls):
        """Both branches at the same time, 5 seconds each (FR-29, FR-52)."""
        if self.stuck():
            raise AnalysisUnavailable("too many stuck branches")
        checked, truncated = collect_urls(message, urls)
        jobs = {"text": self._start(self._text_branch, message), "url": self._start(self.url.score, checked)}
        deadline = time.monotonic() + BRANCH_SECONDS
        results, timing, problem, slow = {}, {}, None, []
        for name, (future, thread) in jobs.items():
            try:
                results[name], ended = future.result(timeout=max(0.0, deadline - time.monotonic()))
                timing[name] = (future.started, ended)
            except BranchTimeout:
                self.abandoned.append(thread)
                slow.append(thread)
                problem = problem or f"{name} branch timed out"
            except Exception as error:
                problem = problem or f"{name} branch failed: {type(error).__name__}"
        if problem:
            raise AnalysisUnavailable(problem, slow)
        (nlp, language), url = results["text"], results["url"]
        if not all(math.isfinite(s) for s in (nlp["score"], url["score"]) if s is not None) or nlp["score"] is None:
            raise AnalysisUnavailable("a score is not a number")
        return {"nlp_score": nlp["score"], "url_score": url["score"], "urls": checked, "urls_truncated": truncated,
                "low_confidence": bool(nlp["low_confidence"] or language["low_confidence"]),
                "language": language["language"], "language_confidence": language["confidence"],
                "indicators": {"text": nlp["reasons"], "url": url["reasons"]}, "timing": timing}
