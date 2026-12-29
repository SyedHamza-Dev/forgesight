"""Score retrieval on the question set (backend/knowledge/questions.json, docs/plans/m4.md).

From backend/, after `python -m app.cli import-documents`:
    uv run python scripts/evaluate_retrieval.py                 # dev split, every method
    uv run python scripts/evaluate_retrieval.py --output FILE   # also write the results as JSON
Embedding search needs Ollama with the configured model and passages embedded by the import.
The test split is scored once, at step 4.5, with --split test --final.

Reads the database named in .env with the application role; it changes nothing.
"""

import argparse
import json
import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

from sqlalchemy import func, select  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.db import get_engine  # noqa: E402
from app.modules.knowledge import importer  # noqa: E402
from app.modules.knowledge.embeddings import EmbeddingUnavailable, OllamaEmbedder  # noqa: E402
from app.modules.knowledge.models import Document, Passage  # noqa: E402
from app.modules.knowledge.search import (  # noqa: E402
    KEYWORD_MODES,
    embedding_search,
    keyword_search,
)
from app.modules.knowledge.service import THRESHOLDS  # noqa: E402

QUESTIONS = BACKEND / "knowledge" / "questions.json"
TOP = 3  # a hit is an expected section among the first TOP passages
DEPTH = 10  # passages looked at to report the rank of the first expected one


def check_documents(db: Session) -> None:
    """Refuse to score unless the database holds exactly the demo documents on disk."""
    on_disk = {d.id: d.sha256 for d in importer.parse_folder(importer.DEMO_DIR)}
    stored = {row.id: row.sha256 for row in db.execute(select(Document.id, Document.sha256))}
    if stored != on_disk:
        raise SystemExit("Stored documents differ from knowledge/demo/: run import-documents.")


def score_question(db: Session, question: dict, search) -> dict:
    """search(db, question, role=..., limit=...) returns hits, best first."""
    expected = {tuple(e) for e in question["expected"]}
    role = "engineer" if question.get("audience") == "engineer" else "operator"
    hits = search(db, question["question"], role=role, limit=DEPTH)
    found = [(h.document_id, h.section) for h in hits]
    rank = next((i for i, f in enumerate(found, start=1) if f in expected), None)
    result = {
        "id": question["id"],
        "answerable": bool(expected),
        "role": role,
        "top_score": round(hits[0].score, 6) if hits else None,
        "top": [list(f) for f in found[:TOP]],
        "top_scores": [round(h.score, 6) for h in hits[:TOP]],
        "rank": rank,
        "hit": rank is not None and rank <= TOP,
    }
    if question.get("audience") == "engineer":
        as_operator = search(db, question["question"], role="operator", limit=DEPTH)
        result["operator_saw_restricted"] = any(h.document_id == "DOC-07" for h in as_operator)
    return result


def summarise(results: list[dict]) -> dict:
    answerable = [r for r in results if r["answerable"]]
    unanswerable = [r for r in results if not r["answerable"]]
    return {
        "answerable": len(answerable),
        "hits_at_3": sum(r["hit"] for r in answerable),
        "answerable_with_no_passage": sum(r["top_score"] is None for r in answerable),
        "unanswerable": len(unanswerable),
        "unanswerable_with_no_passage": sum(r["top_score"] is None for r in unanswerable),
        "restricted_leaks": sum(r.get("operator_saw_restricted", False) for r in results),
        # For choosing an insufficient-evidence threshold: do the two groups overlap?
        "lowest_answerable_top_score": min(
            (r["top_score"] for r in answerable if r["top_score"] is not None), default=None
        ),
        "highest_unanswerable_top_score": max(
            (r["top_score"] for r in unanswerable if r["top_score"] is not None), default=None
        ),
    }


def correct(result: dict, threshold: float) -> bool:
    """With passages below the threshold dropped: an answerable question needs an expected
    section among those left in the first TOP; an unanswerable one needs none left."""
    if not result["answerable"]:
        return result["top_score"] is None or result["top_score"] < threshold
    rank = result["rank"]
    return rank is not None and rank <= TOP and result["top_scores"][rank - 1] >= threshold


def choose_threshold(results: list[dict]) -> dict:
    """The rule fixed for step 4.5: of all thresholds, take those with the most correct
    decisions on the dev split; among them, the middle of the widest gap between two
    neighbouring scores, rounded to two decimals if that stays inside the gap."""
    scores = sorted({s for r in results for s in r["top_scores"]})
    gaps = list(zip([0.0, *scores], [*scores, 1.0], strict=True))
    best = None
    for low, high in gaps:
        middle = (low + high) / 2
        key = (sum(correct(r, middle) for r in results), high - low)
        if best is None or key > best[0]:
            best = (key, low, high, middle)
    (count, _), low, high, middle = best
    rounded = round(middle, 2)
    return {
        "correct": count,
        "of": len(results),
        "gap": [low, high],
        "threshold": rounded if low < rounded <= high else round(middle, 6),
    }


def methods(db: Session) -> dict:
    """Every method to compare. Embedding search is left out, with a note, when unavailable."""
    found = {
        f"keyword_{mode}": lambda db, q, role, limit, mode=mode: keyword_search(
            db, q, role=role, limit=limit, mode=mode
        )
        for mode in KEYWORD_MODES
    }
    embedder = OllamaEmbedder()
    embedded = db.scalar(
        select(func.count()).select_from(Passage).where(Passage.embedding_model == embedder.model)
    )
    total = db.scalar(select(func.count()).select_from(Passage))
    if embedded != total:
        print(
            f"Skipping embedding search: {embedded} of {total} passages embedded with "
            f"{embedder.model}; run import-documents with Ollama running."
        )
        return found
    try:
        embedder.query("check")
    except EmbeddingUnavailable as error:
        print(f"Skipping embedding search: {error}")
        return found
    found[f"embedding_{embedder.model}"] = lambda db, q, role, limit: embedding_search(
        db, q, role=role, limit=limit, embedder=embedder
    )
    return found


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--split", choices=("dev", "test"), default="dev")
    parser.add_argument("--final", action="store_true", help="required for the test split")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    if args.split == "test" and not args.final:
        parser.error("the test split is scored once, at step 4.5: add --final")

    questions = [
        q for q in json.loads(QUESTIONS.read_text("utf-8"))["questions"] if q["split"] == args.split
    ]
    report = {"split": args.split, "top": TOP, "methods": {}}
    with Session(get_engine()) as db:
        check_documents(db)
        for name, search in methods(db).items():
            results = [score_question(db, q, search) for q in questions]
            report["methods"][name] = {
                "summary": summarise(results),
                "questions": results,
            }
            if name.startswith("embedding_"):
                model = name.removeprefix("embedding_")
                entry = report["methods"][name]
                if args.split == "dev":
                    entry["threshold_rule"] = choose_threshold(results)
                if model in THRESHOLDS:
                    t = THRESHOLDS[model]
                    entry["summary"]["threshold"] = t
                    entry["summary"]["correct_decisions"] = sum(correct(r, t) for r in results)

    for method, data in report["methods"].items():
        print(f"\n{method}: {json.dumps(data['summary'])}")
        if "threshold_rule" in data:
            print(f"  threshold rule on this split: {json.dumps(data['threshold_rule'])}")
        for r in data["questions"]:
            kind = "answerable" if r["answerable"] else "no answer "
            print(
                f"  {r['id']} {kind} rank={r['rank']!s:4} top_score={r['top_score']!s:10}"
                f" top={r['top'][:1]}"
            )
    if args.output:
        args.output.write_text(json.dumps(report, indent=1) + "\n", encoding="utf-8")
        print(f"\nWritten to {args.output}")


if __name__ == "__main__":
    main()
