"""TextCNN scoring with numpy only, so the API does not need PyTorch. Training is in textcnn.py.

The windows and the phrase selection are here once and serve both versions of the network.
"""
import io
import json
import math
import pickle
import zipfile
from collections import Counter, OrderedDict, defaultdict
from pathlib import Path

import numpy as np

PAD, UNKNOWN = 0, 1
LENGTH, STEP, WIDTHS = 512, 448, (3, 4, 5)


def encode(index, prepared):
    return [index.get(t, UNKNOWN) for t in prepared.split()] or [UNKNOWN]


def windows(ids):
    if len(ids) <= LENGTH:
        return [ids]
    starts = [*range(0, len(ids) - LENGTH, STEP), len(ids) - LENGTH]
    return [ids[s: s + LENGTH] for s in starts]


def window_scores(net, index, prepared):
    return net.probabilities(windows(encode(index, prepared)))


def top_ngrams(net, index, prepared, count):
    """Phrases at the max-pool positions that add most to the output, in the best window. No two share a word, so each says something new."""
    words, scores = prepared.split(), window_scores(net, index, prepared)
    best = max(range(len(scores)), key=scores.__getitem__)
    start = min(best * STEP, max(len(words) - LENGTH, 0))
    piece = words[start: start + LENGTH]
    push, spots = Counter(), defaultdict(set)
    for width, pushes in zip(WIDTHS, net.pushes(encode(index, " ".join(piece)))):
        for position, value in pushes:
            phrase = " ".join(piece[position: position + width])
            push[phrase] += value
            spots[phrase].update(range(position, position + width))
    found, used = [], set()
    for phrase, value in push.most_common():
        if value <= 0 or len(found) == count:
            break
        if phrase and not used & spots[phrase] and not any(phrase in f or f in phrase for f in found):
            found.append(phrase)
            used |= spots[phrase]
    return found


class NumpyTextCNN:
    """The same network as textcnn.TextCNN, for scoring only."""

    def __init__(self, weights, config):
        size, filters = config["embedding"], config["filters"]
        shapes = {"embedding.weight": (config["vocabulary_size"], size),
                  "output.weight": (1, filters * len(WIDTHS)), "output.bias": (1,)}
        for i, width in enumerate(WIDTHS):
            shapes |= {f"convs.{i}.weight": (filters, size, width), f"convs.{i}.bias": (filters,)}
        if {name: w.shape for name, w in weights.items()} != shapes:
            raise ValueError("the weights do not fit the network")
        if not all(np.isfinite(w).all() for w in weights.values()):
            raise ValueError("a weight is not a number")
        self.embedding = weights["embedding.weight"]
        # [width, embedding, filters], so that each step of a filter is one matrix product.
        self.convs = [(np.ascontiguousarray(weights[f"convs.{i}.weight"].transpose(2, 1, 0)), weights[f"convs.{i}.bias"])
                      for i in range(len(WIDTHS))]
        self.weight, self.bias = weights["output.weight"][0], weights["output.bias"][0]

    def _maps(self, ids):
        """Filter outputs of one window, [positions, filters] for each width."""
        x = self.embedding[ids + [PAD] * (max(WIDTHS) - len(ids))]
        for width, (weight, bias) in zip(WIDTHS, self.convs):
            # Leave out positions that reach into the padding, except the first one.
            positions = max(len(ids) - width + 1, 1)
            yield np.maximum(sum(x[k: k + positions] @ weight[k] for k in range(width)) + bias, 0)

    def probabilities(self, rows):
        pooled = np.array([np.concatenate([m.max(0) for m in self._maps(ids)]) for ids in rows])
        return (1 / (1 + np.exp(-(pooled @ self.weight + self.bias)))).tolist()

    def pushes(self, ids):
        """For each width, the max-pool position of every filter and what it adds to the output."""
        weights = self.weight.reshape(len(WIDTHS), -1).tolist()
        # The same words can differ in the last digit at two places, depending on the processor. Take the first place.
        return [list(zip((m >= m.max(0) - 1e-5).argmax(0).tolist(), [v * w for v, w in zip(m.max(0).tolist(), row)]))
                for m, row in zip(self._maps(ids), weights)]


def _tensor(values, offset, shape, strides, requires_grad, hooks):
    """Stands in for torch._utils._rebuild_tensor_v2. Takes only whole arrays in the usual order,
    so a file cannot point outside its own numbers."""
    if offset or values.size != math.prod(shape) or strides != tuple(math.prod(shape[i + 1:]) for i in range(len(shape))):
        raise pickle.UnpicklingError("unexpected tensor layout")
    return values.reshape(shape)


class _Weights(pickle.Unpickler):
    """Reads the state_dict in a .pt file. A pickle can run code, so only three names are known
    here and every other one is refused, as with weights_only=True in PyTorch."""

    ALLOWED = {("collections", "OrderedDict"): OrderedDict, ("torch._utils", "_rebuild_tensor_v2"): _tensor,
               ("torch", "FloatStorage"): "float32"}

    def __init__(self, archive):
        super().__init__(io.BytesIO(archive.read("textcnn/data.pkl")))
        self.archive = archive

    def find_class(self, module, name):
        if (module, name) not in self.ALLOWED:
            raise pickle.UnpicklingError(f"{module}.{name} is not allowed in a model file")
        return self.ALLOWED[module, name]

    def persistent_load(self, saved):
        kind, dtype, key, _, count = saved
        values = np.frombuffer(self.archive.read(f"textcnn/data/{key}"), "<f4")
        if kind != "storage" or dtype != "float32" or values.size != count:
            raise pickle.UnpicklingError("unexpected storage")
        return values


def load(folder):
    config = json.loads((Path(folder) / "textcnn.json").read_text(encoding="utf-8"))
    # numpy would read a negative number from the end of the table instead of failing.
    if not all(PAD < i < config["vocabulary_size"] for i in config["index"].values()):
        raise ValueError("a word number is outside the vocabulary")
    with zipfile.ZipFile(Path(folder) / "textcnn.pt") as archive:
        if archive.read("textcnn/byteorder") != b"little":
            raise ValueError("unexpected byte order")
        weights = _Weights(archive).load()
    return NumpyTextCNN(weights, config), config["index"], config
