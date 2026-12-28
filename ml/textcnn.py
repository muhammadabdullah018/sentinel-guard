"""TextCNN (SRS Table 4.18). Every weight starts random; nothing is downloaded.

This is the version that trains. The API scores with the same network in textcnn_numpy.py.
"""
import json
from collections import Counter
from pathlib import Path

import torch
from torch import nn

from textcnn_numpy import LENGTH, PAD, WIDTHS, encode, top_ngrams, window_scores, windows  # noqa: F401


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

    @torch.no_grad()
    def probabilities(self, rows):
        return [p for i in range(0, len(rows), 32) for p in torch.sigmoid(self(batch(rows[i: i + 32]))).tolist()]

    @torch.no_grad()
    def pushes(self, ids):
        """For each width, the max-pool position of every filter and what it adds to the output."""
        found = []
        for m, weights in zip(self.maps(batch([ids])), self.output.weight[0].reshape(len(WIDTHS), -1).tolist()):
            value, position = m[0].max(1)
            found.append([(p, v * w) for p, v, w in zip(position.tolist(), value.tolist(), weights)])
        return found


def build_vocabulary(prepared_texts, size=30_000):
    counts = Counter(t for text in prepared_texts for t in text.split())
    return {t: i + 2 for i, (t, _) in enumerate(counts.most_common(size - 2))}


def batch(rows):
    width = max(max(map(len, rows)), max(WIDTHS))
    return torch.tensor([r + [PAD] * (width - len(r)) for r in rows])


def load(folder):
    config = json.loads((Path(folder) / "textcnn.json").read_text(encoding="utf-8"))
    net = TextCNN(config["vocabulary_size"], config["embedding"], config["filters"], config["dropout"])
    net.load_state_dict(torch.load(Path(folder) / "textcnn.pt", map_location="cpu", weights_only=True))
    return net.eval(), config["index"], config
