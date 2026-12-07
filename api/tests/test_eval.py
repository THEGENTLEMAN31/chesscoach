"""Tests du modèle d'évaluation, confrontés aux mêmes vecteurs que le frontend.

`web/src/lib/shared/eval-vectors.json` est la source de vérité partagée : si
le portage TypeScript (`web/src/lib/shared/eval.ts`) diverge, son test échoue
aussi.
"""
from __future__ import annotations

import json
from pathlib import Path

from app.eval import accuracy, acpl_from_losses, classify, win_prob
from app.schemas import EvalPoint

VECTORS = json.loads(
    (
        Path(__file__).resolve().parents[2]
        / "web"
        / "src"
        / "lib"
        / "shared"
        / "eval-vectors.json"
    ).read_text(encoding="utf-8")
)


def _point(raw: dict) -> EvalPoint:
    return EvalPoint(cp=raw["cp"], mate=raw["mate"])


def test_win_prob_vectors() -> None:
    for case in VECTORS["win_prob"]:
        got = round(win_prob(_point(case["eval"]), case["stm"], case["side"]), 6)
        assert got == case["expected"], (
            f"win_prob({case['eval']}, stm={case['stm']}, side={case['side']}) "
            f"= {got}, attendu {case['expected']}"
        )


def test_classify_vectors() -> None:
    for case in VECTORS["classify"]:
        cls, _, _, loss = classify(
            _point(case["before"]),
            _point(case["after"]),
            case["side"],
            case["wp_before"],
            case["wp_after"],
        )
        assert cls == case["expected"]["classification"], (
            f"classification={cls}, attendu {case['expected']['classification']} "
            f"(cas {case})"
        )
        assert round(loss, 6) == case["expected"]["loss"], (
            f"perte={loss}, attendu {case['expected']['loss']}"
        )


def test_accuracy_vectors() -> None:
    for case in VECTORS["accuracy"]:
        assert accuracy(case["scores"]) == case["expected"]


def test_acpl_vectors() -> None:
    for case in VECTORS["acpl"]:
        assert acpl_from_losses(case["losses"]) == case["expected"]
