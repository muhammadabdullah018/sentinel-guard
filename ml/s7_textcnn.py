"""Train TextCNN from random weights: 4 trials, 4 hours at most (SPEC 4.3, SRS Table 4.18).

Saves the best network after every epoch and skips finished trials, so it can be restarted.
"""
import json
import sys
import time

import numpy as np
import pandas as pd
import torch
from sklearn.metrics import average_precision_score

from common import SEED, prepare
from evaluation import development, log
from s1_manifest import ROOT
from s5_text import by_language, cell_weights
from textcnn import LENGTH, TextCNN, batch, build_vocabulary, encode, windows

WORK = ROOT / "data" / "work" / "textcnn"
TEXT = ROOT / "data" / "clean" / "text.parquet"
TRIALS = [  # from SRS Table 4.17. The SRS plans 30 random trials; 4 fit the time limit.
    {"embedding": 128, "filters": 100, "dropout": 0.5, "lr": 1e-3},
    {"embedding": 128, "filters": 128, "dropout": 0.3, "lr": 5e-4},
    {"embedding": 64, "filters": 128, "dropout": 0.5, "lr": 1e-3},
    {"embedding": 64, "filters": 100, "dropout": 0.3, "lr": 1e-3},
]
HOURS, BATCH, EPOCHS, PATIENCE = 4, 64, 20, 3


def batches(lengths, rng):
    """Shuffle, then group rows of similar length so little time goes into padding."""
    order = np.argsort(np.asarray(lengths) + rng.integers(0, 24, len(lengths)), kind="stable")
    groups = [order[i: i + BATCH] for i in range(0, len(order), BATCH)]
    return [groups[i] for i in rng.permutation(len(groups))]


@torch.no_grad()
def score(net, rows):
    """Highest window probability of each message (FR-34)."""
    net.eval()
    parts = [(i, w) for i, r in enumerate(rows) for w in windows(r)]
    parts.sort(key=lambda p: len(p[1]))
    out = np.zeros(len(rows))
    for i in range(0, len(parts), 128):
        chunk = parts[i: i + 128]
        for (row, _), p in zip(chunk, torch.sigmoid(net(batch([w for _, w in chunk]))).tolist()):
            out[row] = max(out[row], p)
    return out


def main():
    deadline = time.time() + HOURS * 3600
    torch.set_num_threads(4)
    # Lowest priority: uses every idle core and stays out of the way of other work.
    if sys.platform == "win32":
        import ctypes
        ctypes.windll.kernel32.SetPriorityClass(ctypes.windll.kernel32.GetCurrentProcess(), 0x40)
    WORK.mkdir(parents=True, exist_ok=True)
    progress_file = WORK / "progress.json"
    # Progress from before the data was last rebuilt belongs to other splits, so it is not used.
    fresh = progress_file.exists() and progress_file.stat().st_mtime > TEXT.stat().st_mtime
    progress = json.loads(progress_file.read_text()) if fresh else {"best": 0, "done": []}
    d = development(pd.read_parquet(TEXT))
    train, val = d[d.split == "train"], d[d.split == "val"].reset_index(drop=True)
    ready = [prepare(t) for t in train.text]
    index = build_vocabulary(ready)
    rows = [encode(index, t)[:LENGTH] for t in ready]
    val_rows = [encode(index, prepare(t)) for t in val.text]
    y = torch.tensor(train.label.to_numpy(), dtype=torch.float32)
    # The weights cover both the rare positive class and the smaller languages.
    weight = torch.tensor(cell_weights(train), dtype=torch.float32)
    yv = val.label.to_numpy()

    for number, trial in enumerate(TRIALS):
        if number in progress["done"]:
            continue
        torch.manual_seed(SEED + number)
        rng = np.random.default_rng(SEED + number)
        net = TextCNN(len(index) + 2, trial["embedding"], trial["filters"], trial["dropout"])
        optimiser = torch.optim.Adam(net.parameters(), lr=trial["lr"])
        best, waited, start, epoch = 0.0, 0, time.time(), 0
        for epoch in range(1, EPOCHS + 1):
            net.train()
            total = 0.0
            for chosen in batches([len(r) for r in rows], rng):
                if time.time() > deadline:
                    break
                optimiser.zero_grad(set_to_none=True)
                loss = torch.nn.functional.binary_cross_entropy_with_logits(
                    net(batch([rows[i] for i in chosen])), y[chosen], weight=weight[chosen])
                loss.backward()
                optimiser.step()
                total += loss.item() * len(chosen)
            p = score(net, val_rows)
            result = float(average_precision_score(yv, p))
            print(f"trial {number} epoch {epoch} loss {total / len(rows):.4f} val PR-AUC {result:.4f} "
                  f"{by_language(val, p)} {time.time() - start:.0f} s", flush=True)
            if result > progress["best"]:
                progress["best"] = result
                torch.save(net.state_dict(), WORK / "textcnn.pt")
                np.save(WORK / "val.npy", p)
                (WORK / "textcnn.json").write_text(json.dumps(
                    {k: trial[k] for k in ("embedding", "filters", "dropout", "lr")}
                    | {"vocabulary_size": len(index) + 2, "epoch": epoch, "index": index}, ensure_ascii=False), encoding="utf-8")
                progress_file.write_text(json.dumps(progress))
            waited = 0 if result > best else waited + 1
            best = max(best, result)
            if waited >= PATIENCE or time.time() > deadline:
                break
        stopped = time.time() > deadline
        log(model="textcnn", params=trial, val_pr_auc=round(best, 4), epochs=epoch, stopped_by_time_limit=stopped,
            seconds=round(time.time() - start), trials_planned_in_srs=30, trials_run=len(TRIALS))
        if stopped:
            print("time limit reached", flush=True)
            sys.exit(0)
        progress["done"].append(number)
        progress_file.write_text(json.dumps(progress))
    print("best", progress, flush=True)


if __name__ == "__main__":
    main()
