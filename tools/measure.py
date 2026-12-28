"""Measure scan time and API memory on the running service (NFR-01, NFR-33).

Sends 55 set-aside messages, one after the other, which stays under the limit of 60 a minute.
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
COUNT = 55


def main():
    name = os.environ.get("SENTINEL_ENV_FILE", ".env")
    env = dotenv_values(ROOT / name)
    store = Store(env["DATABASE_URL_API"])
    store.open()
    key = decrypt_key(store.active_key(env["ORG_ID"])["key_encrypted"], env["KEY_ENCRYPTION_SECRET"])
    store.close()
    d = pd.read_parquet(ROOT / "ml" / "data" / "clean" / "text.parquet")
    texts = d[d.split == "stream"].sample(COUNT, random_state=7).text
    times = []
    with httpx.Client(headers={"X-API-Key": key}, timeout=20) as client:
        for text in texts:
            start = time.perf_counter()
            answer = client.post("http://127.0.0.1:8000/scan", json={"message": text})
            if answer.status_code != 200:
                raise SystemExit(f"stopped: {answer.status_code} {answer.json().get('error_code')}. Wait a minute and try again.")
            times.append(time.perf_counter() - start)
    owner = next(c.pid for c in psutil.net_connections("tcp") if c.laddr and c.laddr.port == 8000 and c.status == "LISTEN")
    memory = psutil.Process(owner).memory_info().rss
    report = {"measured": time.strftime("%Y-%m-%d"), "database": "local stand-in" if "local" in name else "Supabase",
              "scans": COUNT, "median_seconds": round(float(np.median(times)), 3), "p95_seconds": round(float(np.percentile(times, 95)), 3),
              "slowest_seconds": round(max(times), 3), "api_memory_mb": round(memory / 1e6)}
    (ROOT / "ml" / "reports" / "service.json").write_text(json.dumps(report, indent=1) + "\n", encoding="utf-8")
    print(report)


if __name__ == "__main__":
    main()
