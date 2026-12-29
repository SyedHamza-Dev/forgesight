"""Score retrieval on the question set (backend/knowledge/questions.json, docs/plans/m4.md).

From backend/, after `python -m app.cli import-documents`:
    uv run python scripts/evaluate_retrieval.py                 # dev split, both keyword modes
    uv run python scripts/evaluate_retrieval.py --output FILE   # also write the results as JSON
The test split is scored once, at step 4.5, with --split test --final.

Reads the database named in .env with the application role; it changes nothing.
"""

import argparse
import json
import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

from sqlalchemy import select  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.db import get_engine  # noqa: E402
from app.modules.knowledge import importer  # noqa: E402
from app.modules.knowledge.models import Document  # noqa: E402
from app.modules.knowledge.search import KEYWORD_MODES, keyword_search  # noqa: E402

QUESTIONS = BACKEND / "knowledge" / "questions.json"
TOP = 3  # a hit is an expected section among the first TOP passages
DEPTH = 10  # passages looked at to report the rank of the first expected one


def check_documents(db: Session) -> None:
    """Refuse to score unless the database holds exactly the demo documents on disk."""
    on_disk = {d.id: d.sha256 for d in importer.parse_folder(importer.DEMO_DIR)}
    stored = {row.id: row.sha256 for row in db.execute(select(Document.id, Document.sha256))}
    if stored != on_disk:
        raise SystemExit("Stored documents differ from knowledge/demo/: run import-documents.")


def score_question(db: Session, question: dict, mode: str) -> dict:
    expected = {tuple(e) for e in question["expected"]}
    role = "engineer" if question.get("audience") == "engineer" else "operator"
    hits = keyword_search(db, question["question"], role=role, limit=DEPTH, mode=mode)
    found = [(h.document_id, h.section) for h in hits]
    rank = next((i for i, f in enumerate(found, start=1) if f in expected), None)
    result = {
        "id": question["id"],
        "answerable": bool(expected),
        "role": role,
        "top_score": round(hits[0].score, 6) if hits else None,
        "top": [list(f) for f in found[:TOP]],
        "rank": rank,
        "hit": rank is not None and rank <= TOP,
    }
    if question.get("audience") == "engineer":
        as_operator = keyword_search(db, question["question"], role="operator", limit=DEPTH)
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
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--split", choices=("dev", "test"), default="dev")
    parser.add_argument("--final", action="store_true", help="required for the test split")
    parser.add_argument("--mode", choices=(*KEYWORD_MODES, "both"), default="both")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    if args.split == "test" and not args.final:
        parser.error("the test split is scored once, at step 4.5: add --final")

    questions = [
        q for q in json.loads(QUESTIONS.read_text("utf-8"))["questions"] if q["split"] == args.split
    ]
    modes = KEYWORD_MODES if args.mode == "both" else (args.mode,)
    report = {"split": args.split, "top": TOP, "methods": {}}
    with Session(get_engine()) as db:
        check_documents(db)
        for mode in modes:
            results = [score_question(db, q, mode) for q in questions]
            report["methods"][f"keyword_{mode}"] = {
                "summary": summarise(results),
                "questions": results,
            }

    for method, data in report["methods"].items():
        print(f"\n{method}: {json.dumps(data['summary'])}")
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
