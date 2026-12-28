"""Measure scan time, errors at the rate limit and API memory on the running service (NFR-01, NFR-02, NFR-33).

Sends 300 set-aside messages in 5 minutes, one a second, which is just under the limit of 60 a minute.
Usage: .venv/Scripts/python tools/measure.py     (start the demo first)
"""
import json
import os
import time
from pathlib import Path

import httpx
import numpy as np
import pandas as pd
import psutil
from dotenv import dotenv_values

import live_stream  # noqa: F401  (puts the project folders on the path)
from api.db import Store
from api.security import decrypt_key

ROOT = Path(__file__).resolve().parents[1]
COUNT = 300
PACE = 1.02  # seconds from one scan to the next


def main():
    name = os.environ.get("SENTINEL_ENV_FILE", ".env")
    env = dotenv_values(ROOT / name)
    store = Store(env["DATABASE_URL_API"])
    store.open()
    key = decrypt_key(store.active_key(env["ORG_ID"])["key_encrypted"], env["KEY_ENCRYPTION_SECRET"])
    store.close()
    d = pd.read_parquet(ROOT / "ml" / "data" / "clean" / "text.parquet")
    texts = d[d.split == "stream"].sample(COUNT, random_state=7).text
    times, refused = [], 0
    with httpx.Client(headers={"X-API-Key": key}, timeout=20) as client:
        for text in texts:
            start = time.perf_counter()
            answer = client.post("http://127.0.0.1:8000/scan", json={"message": text})
            if answer.status_code == 429:
                raise SystemExit("stopped: something else used the rate limit. Wait a minute and try again.")
            refused += answer.status_code != 200
            times.append(time.perf_counter() - start)
            time.sleep(max(0.0, PACE - times[-1]))
    owner = next(c.pid for c in psutil.net_connections("tcp") if c.laddr and c.laddr.port == 8000 and c.status == "LISTEN")
    now = psutil.Process(owner).memory_info()
    memory = getattr(now, "peak_wset", now.rss)  # Windows moves idle memory out, so the peak is the honest number
    report = {"measured": time.strftime("%Y-%m-%d"), "database": "local stand-in" if "local" in name else "Supabase",
              "scans": COUNT, "errors": refused, "median_seconds": round(float(np.median(times)), 3), "p95_seconds": round(float(np.percentile(times, 95)), 3),
              "slowest_seconds": round(max(times), 3), "api_memory_mb": round(memory / 1e6)}
    target = ROOT / "ml" / "reports" / "service.json"
    old = json.loads(target.read_text(encoding="utf-8")) if target.exists() else {}
    if old.get("database") != report["database"]:
        old = {}  # the browser timings in it belong to the other database
    target.write_text(json.dumps(old | report, indent=1) + "\n", encoding="utf-8")
    print(report)


if __name__ == "__main__":
    main()
