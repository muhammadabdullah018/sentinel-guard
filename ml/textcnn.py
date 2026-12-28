"""TextCNN (SRS Table 4.18). Every weight starts random; nothing is downloaded."""
import json
from collections import Counter
from pathlib import Path

import torch
from torch import nn

PAD, UNKNOWN = 0, 1
LENGTH, STEP, WIDTHS = 512, 448, (3, 4, 5)


class TextCNN(nn.Module):
    def __init__(self, vocabulary, embedding, filters, dropout):
        super().__init__()
        self.embedding = nn.Embedding(vocabulary, embedding, padding_idx=PAD)
        self.convs = nn.ModuleList(nn.Conv1d(embedding, filters, w) for w in WIDTHS)
        self.dropout = nn.Dropout(dropout)
        self.output = nn.Linear(filters * len(WIDTHS), 1)

    def maps(self, ids):
        x = self.embedding(ids).transpose(1, 2)  # [batch, embedding, length]
        real = ids != PAD
        found = []
        for width, conv in zip(WIDTHS, self.convs):
            m = torch.relu(conv(x))  # [batch, filters, length - width + 1]
            # Ignore positions that start in the padding, except the first one.
            keep = real[:, : m.shape[2]].clone()
            keep[:, 0] = True
            keep[:, 1:] &= real[:, width: width + m.shape[2] - 1]
            found.append(m.masked_fill(~keep.unsqueeze(1), 0))
        return found

    def forward(self, ids):
        pooled = torch.cat([m.max(2).values for m in self.maps(ids)], 1)  # [batch, filters * 3]
        return self.output(self.dropout(pooled)).squeeze(1)


def encode(index, prepared):
    return [index.get(t, UNKNOWN) for t in prepared.split()] or [UNKNOWN]


def build_vocabulary(prepared_texts, size=30_000):
    counts = Counter(t for text in prepared_texts for t in text.split())
    return {t: i + 2 for i, (t, _) in enumerate(counts.most_common(size - 2))}


def batch(rows):
    width = max(max(map(len, rows)), max(WIDTHS))
    return torch.tensor([r + [PAD] * (width - len(r)) for r in rows])


def windows(ids):
    if len(ids) <= LENGTH:
        return [ids]
    starts = [*range(0, len(ids) - LENGTH, STEP), len(ids) - LENGTH]
    return [ids[s: s + LENGTH] for s in starts]


@torch.no_grad()
def window_scores(net, index, prepared):
    rows = windows(encode(index, prepared))
    return [p for i in range(0, len(rows), 32) for p in torch.sigmoid(net(batch(rows[i: i + 32]))).tolist()]


@torch.no_grad()
def top_ngrams(net, index, prepared, count):
    """Phrases at the max-pool positions that add most to the output, in the best window."""
    words, scores = prepared.split(), window_scores(net, index, prepared)
    best = max(range(len(scores)), key=scores.__getitem__)
    start = sum(len(words) > LENGTH and s for s in [min(best * STEP, max(len(words) - LENGTH, 0))])
    piece = words[start: start + LENGTH]
    push = Counter()
    weight = net.output.weight[0]
    for k, m in enumerate(net.maps(batch([encode(index, " ".join(piece))]))):
        value, position = m[0].max(1)
        filters = len(value)
        for v, p, w in zip(value.tolist(), position.tolist(), weight[k * filters: (k + 1) * filters].tolist()):
            push[" ".join(piece[p: p + WIDTHS[k]])] += v * w
    found = []
    for phrase, value in push.most_common():
        if value <= 0 or len(found) == count:
            break
        if phrase and not any(phrase in f or f in phrase for f in found):
            found.append(phrase)
    return found


def load(folder):
    config = json.loads((Path(folder) / "textcnn.json").read_text(encoding="utf-8"))
    net = TextCNN(config["vocabulary_size"], config["embedding"], config["filters"], config["dropout"])
    net.load_state_dict(torch.load(Path(folder) / "textcnn.pt", map_location="cpu", weights_only=True))
    return net.eval(), config["index"], config
