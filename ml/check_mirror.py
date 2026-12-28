"""Compare the PhiUSIIL mirror we train on with the official UCI file, even a partly downloaded one."""
import csv
import io
import json
import zlib

import pandas as pd

from s1_manifest import RAW, ROOT, raw


def official_rows(data):
    start = 30 + int.from_bytes(data[26:28], "little") + int.from_bytes(data[28:30], "little")
    text = zlib.decompressobj(-15).decompress(data[start:]).decode("utf-8-sig", "ignore")
    rows = list(csv.reader(io.StringIO(text)))
    width = len(rows[0])
    return [r for r in rows[1:] if len(r) == width]


def main():
    data = (RAW / "phiusiil.zip").read_bytes()
    official = official_rows(data)
    mirror = pd.read_parquet(raw("phiusiil_mirror.parquet"), columns=["phiusiil_url", "label_int"])
    labels = dict(zip(mirror.phiusiil_url, mirror.label_int))
    report = {
        "official_bytes_downloaded": len(data), "download_complete": b"PK\x05\x06" in data[-1000:],
        "official_rows_compared": len(official), "mirror_rows": len(mirror),
        "missing_from_mirror": sum(r[1] not in labels for r in official),
        "different_label": sum(r[1] in labels and int(r[-1]) != labels[r[1]] for r in official),
    }
    (ROOT / "reports" / "mirror_check.json").write_text(json.dumps(report, indent=1), encoding="utf-8")
    print(report)


if __name__ == "__main__":
    main()
