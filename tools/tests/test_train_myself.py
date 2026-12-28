import copy
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parents[1]))
import train_myself as t  # noqa: E402

STEPS = [("a", ""), ("b", ""), ("c", "")]


def test_it_continues_at_the_first_unfinished_step():
    names = lambda finished: [n for n, _ in t.left_to_do(STEPS, finished)]  # noqa: E731
    assert names([]) == ["a", "b", "c"] and names(["a"]) == ["b", "c"] and names(["a", "b", "c"]) == []


def test_steps_after_a_repeated_step_run_again():
    # TextCNN was skipped at first, so the choice of the winner is out of date.
    assert [n for n, _ in t.left_to_do(STEPS, ["a", "c"])] == ["b", "c"]


def test_a_model_that_was_not_trained_is_named_and_not_scored():
    released = {"text_candidates": {"tfidf_lr": {"val_pr_auc": 0.9}, "textcnn": {"val_pr_auc": 0.95}},
                "url_candidates": {"xgboost": {"val_pr_auc": 0.8}}, "text_selected": "textcnn",
                "validation_composite": {"accuracy": 0.9, "recall": 0.8, "fpr": 0.1}}
    mine = copy.deepcopy(released)
    del mine["text_candidates"]["textcnn"]
    lines = t.table(mine, released).splitlines()
    assert next(line for line in lines if "textcnn" in line).split()[-3:] == ["not", "run", "0.95"]


def test_the_test_sets_are_never_opened():
    assert not {"s9_evaluate", "s10_robust", "s11_release"} & {n for n, _ in t.STEPS}
