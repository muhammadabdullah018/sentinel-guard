"""Live sender: posts fresh phishing links and set-aside messages to the API (SPEC section 8).

It downloads the OpenPhish list from openphish.com or its GitHub copy (the list only, never a site on it), mixes those links with the
'stream' messages that were kept out of training and testing, and sends them to /scan at a set
pace. It stores the true answer in stream_truth, so the dashboard can show a running accuracy.

Usage: .venv/Scripts/python tools/live_stream.py [--minutes 5] [--per-minute 12] [--offline] [--api https://...]
"""
import argparse
import json
import os
import random
import sys
import time
from pathlib import Path

import httpx
import pandas as pd
from dotenv import dotenv_values

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / "ml")]
from api.db import StorageError, Store  # noqa: E402
from api.security import decrypt_key  # noqa: E402
from s3_clean_split import digest  # noqa: E402
from urlfeat import canonical, is_valid, split_url  # noqa: E402

FEED = "https://openphish.com/feed.txt"
# openphish.com sends visitors to its own list on GitHub. No other redirect is followed.
FEED_COPY = "https://raw.githubusercontent.com/openphish/public_feed/"
SNAPSHOT = ROOT / "ml" / "data" / "raw" / "openphish_2026-12-28.txt"
MAX_PER_MINUTE = 20
# A link needs a message around it. This neutral line adds no phishing words of its own.
LINK_TEXT = "{url}"


def fetch_feed(offline=False, client=httpx):
    if not offline:
        try:
            answer = client.get(FEED, timeout=15, follow_redirects=False)
            target = answer.headers.get("location", "")
            if answer.is_redirect and target.startswith(FEED_COPY):
                answer = client.get(target, timeout=15, follow_redirects=False)
            if answer.status_code == 200 and "http" in answer.text:
                return answer.text.split(), "the live OpenPhish list"
        except httpx.HTTPError:
            pass
    return SNAPSHOT.read_text(encoding="utf-8").split(), f"the saved OpenPhish list of {SNAPSHOT.stem[-10:]} (the live list was not used)"


def evaluated():
    """True once the released models have their test results."""
    report = ROOT / "models" / "report.json"
    return report.exists() and json.loads(report.read_text(encoding="utf-8")).get("evaluation") is not None


def off_limits(urls):
    """Links that must not be sent: training data always, and the newest-links test set until the
    released version has been evaluated (BR-22). The saved OpenPhish list is that test set."""
    return set(urls[urls.split.isin(["train", "val"] if evaluated() else ["train", "val", "test", "temporal"])].hash)


def build_queue(feed, known_hashes, messages, seed=None):
    """Half fresh links, half messages. Links that are in the training data are left out."""
    links = [u for u in dict.fromkeys(feed) if is_valid(u) and digest(canonical(split_url(u))) not in known_hashes]
    rng = random.Random(seed)
    rng.shuffle(links)
    rows = [(LINK_TEXT.format(url=u), True, "openphish") for u in links]
    texts = [(m.text, bool(m.label), f"stream {m.lang}") for m in messages.itertuples()]
    rng.shuffle(texts)
    return [item for pair in zip(texts, rows) for item in pair], len(feed) - len(links)


def api_address(value):
    """The API key travels with every request, so it goes over https or stays on this computer."""
    url = httpx.URL(value)
    if not (url.scheme == "https" and url.host or url.scheme == "http" and url.host in ("127.0.0.1", "localhost", "::1")):
        raise argparse.ArgumentTypeError("use an https:// address. Plain http is only allowed for this computer")
    return value


def wait_until_ready(client, seconds=300, pause=5):
    """A hosted service that was asleep can need some minutes to start. Until then it refuses or gives a waiting page."""
    end = time.time() + seconds
    while True:
        try:
            if client.get("/health", timeout=30).json().get("status") == "ready":
                return
        except (httpx.HTTPError, ValueError, AttributeError):  # the host's own waiting page is not JSON
            pass
        if time.time() >= end:
            raise SystemExit(f"The scoring service was not ready within {seconds} seconds.")
        time.sleep(pause)


def main():
    options = argparse.ArgumentParser()
    options.add_argument("--minutes", type=float, default=5)
    options.add_argument("--per-minute", type=int, default=12)
    options.add_argument("--offline", action="store_true")
    options.add_argument("--api", type=api_address, default="http://127.0.0.1:8000")
    args = options.parse_args()
    pace = min(max(args.per_minute, 1), MAX_PER_MINUTE)

    env = dotenv_values(ROOT / os.environ.get("SENTINEL_ENV_FILE", ".env"))
    org = env.get("ORG_ID")
    if not env.get("DATABASE_URL_API") or not org:
        raise SystemExit("The settings file is not complete. Run tools/setup_db.py first.")
    store = Store(env["DATABASE_URL_API"])
    store.open()
    row = store.active_key(org)
    key = row and decrypt_key(row["key_encrypted"], env["KEY_ENCRYPTION_SECRET"])
    if not key:
        raise SystemExit("There is no readable API key. Create one in System Config.")

    urls = pd.read_parquet(ROOT / "ml" / "data" / "clean" / "urls.parquet", columns=["hash", "split"])
    text = pd.read_parquet(ROOT / "ml" / "data" / "clean" / "text.parquet")
    feed, source = fetch_feed(args.offline)
    queue, skipped = build_queue(feed, off_limits(urls), text[text.split == "stream"])
    if not any(origin == "openphish" for *_, origin in queue):
        raise SystemExit("No link may be sent: the saved list is the test set, and these models are not evaluated yet.")
    print(f"Using {source}: {len(feed)} links, {skipped} left out (invalid, repeated or seen in training).", flush=True)
    old = len(set(feed) & set(SNAPSHOT.read_text(encoding="utf-8").split()))
    if old:
        print(f"{old} of them are also in the newest-links test set, so this run is a show and not a new test.", flush=True)

    sent = errors = 0
    tally = {True: [0, 0], False: [0, 0]}
    with httpx.Client(base_url=args.api, headers={"X-API-Key": key}, timeout=15) as client:
        wait_until_ready(client)
        end = time.time() + args.minutes * 60
        for message, malicious, origin in queue:
            if time.time() >= end:
                break
            started = time.time()
            try:
                answer = client.post("/scan", json={"message": message})
                if answer.status_code == 200:
                    result = answer.json()
                    store.add_truth(org, result["event_id"], malicious, origin)
                    sent += 1
                    tally[malicious][0] += 1
                    # Only Malicious counts: a link sent alone is always at least Suspicious.
                    tally[malicious][1] += result["verdict"] == "Malicious"
                else:
                    errors += 1
                    print(f"  {answer.status_code} {answer.json().get('error_code')}", flush=True)
                    time.sleep(min(int(answer.headers.get("Retry-After", 0)), 60))
            except (httpx.HTTPError, StorageError, ValueError) as error:  # ValueError: the host's own error page is not JSON
                errors += 1
                print(f"  not sent: {type(error).__name__}", flush=True)
            time.sleep(max(0.0, 60 / pace - (time.time() - started)))
    store.close()
    (bad, caught), (good, alarms) = tally[True], tally[False]
    print(f"Sent {sent}, errors {errors}. Called Malicious: {caught} of {bad} phishing items and {alarms} of {good} safe messages.")


if __name__ == "__main__":
    main()
