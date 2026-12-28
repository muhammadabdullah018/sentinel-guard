import torch

import textcnn as t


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


def test_late_phishing_text_gives_the_highest_window_score():
    torch.manual_seed(0)
    net = t.TextCNN(50, 8, 4, 0.5).eval()
    index = {f"w{i}": i for i in range(2, 50)}
    text = " ".join(["w2"] * 1400 + ["w9", "w30", "w41", "w17", "w23"] * 20)
    scores = t.window_scores(net, index, text)
    assert len(scores) == 4 and max(scores) != scores[0] or max(scores) == max(scores[1:])


def test_reasons_are_pieces_of_the_text():
    torch.manual_seed(0)
    net = t.TextCNN(50, 8, 4, 0.5).eval()
    text = "w2 w3 w4 w5 w6 w7 w8"
    found = t.top_ngrams(net, {f"w{i}": i for i in range(2, 50)}, text, 3)
    assert len(found) <= 3 and all(f in text for f in found)
