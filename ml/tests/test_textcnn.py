import json

import pytest

torch = pytest.importorskip("torch", reason="PyTorch is only installed for training")
import textcnn as t  # noqa: E402


def test_parameter_count_matches_srs_table_4_18():
    net = t.TextCNN(30_000, embedding=128, filters=100, dropout=0.5)
    assert sum(p.numel() for p in net.parameters()) == 3_994_201


def test_windows_overlap_and_cover_the_end():
    spans = t.windows(list(range(1500)))
    assert [w[0] for w in spans] == [0, 448, 896, 988] and all(len(w) == 512 for w in spans)
    assert spans[-1][-1] == 1499
    assert t.windows([1, 2]) == [[1, 2]]


def test_padding_does_not_change_a_score():
    torch.manual_seed(0)
    net = t.TextCNN(50, 8, 4, 0.5).eval()
    short = t.batch([[3, 4, 5, 6, 7, 8]])
    padded = t.batch([[3, 4, 5, 6, 7, 8], list(range(1, 40))])
    assert torch.allclose(net(short)[0], net(padded)[0], atol=1e-6)


def test_late_phishing_text_decides_the_score(tmp_path):
    from inference import TextCNNText

    net, index = t.TextCNN(4, 1, 1, 0.0), {"calm": 2, "danger": 3}
    with torch.no_grad():  # a network that only reacts to the word "danger"
        for p in net.parameters():
            p.zero_()
        net.embedding.weight[3] = 1
        for conv in net.convs:
            conv.weight.fill_(1)
        net.output.weight.fill_(1)
    torch.save(net.state_dict(), tmp_path / "textcnn.pt")
    (tmp_path / "textcnn.json").write_text(json.dumps({"vocabulary_size": 4, "embedding": 1, "filters": 1, "dropout": 0.0, "index": index}))
    late, calm = "calm " * 1400 + "danger " * 9, "calm " * 1409
    windows = t.window_scores(net.eval(), index, late.strip())
    assert windows[-1] > windows[0] == 0.5
    model = TextCNNText(tmp_path)
    assert model.probabilities([late])[0] == pytest.approx(max(windows)) and model.probabilities([calm])[0] == 0.5
    assert model.probabilities([""])[0] == 0.5


def test_reasons_are_pieces_of_the_text():
    torch.manual_seed(0)
    net = t.TextCNN(50, 8, 4, 0.5).eval()
    text = "w2 w3 w4 w5 w6 w7 w8"
    found = t.top_ngrams(net, {f"w{i}": i for i in range(2, 50)}, text, 3)
    assert len(found) <= 3 and all(f in text for f in found)
    words = " ".join(found).split()
    assert len(words) == len(set(words))  # no reason repeats a word of another
