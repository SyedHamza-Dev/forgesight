"""The evidence package of an investigation, collected by code (docs/plans/m5.md, ADR-0005).

Every item has an ID that an explanation must cite. The texts are plain English, for people and
for the language model; nothing here is a diagnosis. Readings and scores come from the replay
run that raised the alert only.
"""

from datetime import UTC, datetime, timedelta
from itertools import pairwise

from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.alerts import service as alerts
from app.modules.alerts.models import Alert
from app.modules.detection import model
from app.modules.knowledge.embeddings import Embedder, EmbeddingUnavailable
from app.modules.knowledge.search import Hit, embedding_search
from app.modules.knowledge.service import THRESHOLDS
from app.modules.telemetry import queries
from app.modules.telemetry.models import Reading
from app.modules.telemetry.queries import MEASUREMENTS, MIN_BUCKET

HISTORY = timedelta(days=7)  # earlier alerts on the machine shown as context
MAX_HISTORY = 5
LOW_COVERAGE = 0.9  # below this share of expected readings, the period has gaps
FROZEN = timedelta(minutes=30)  # every analog value unchanged this long
PASSAGES_PER_QUESTION = 2
MAX_PASSAGES = 4
# Everyone who may see the machine may open the investigation, so only documents for everyone
# are searched: a restricted passage must not reach an operator through it.
SEARCH_ROLE = "operator"

DETECTOR_TEXT = {
    model.RULE_BASELINE: "rule baseline (a score from fixed rules on the readings)",
    model.ISOLATION_FOREST: "Isolation Forest (a machine-learning anomaly score)",
}
# One search question per fact outside February's range.
QUESTIONS = {
    "long loading": "Why does the compressor run under load much longer than usual?",
    "high oil temperature": "What are possible causes of high oil temperature?",
    "low reservoir pressure": "Why is the reservoir pressure low and what should be checked?",
}
GENERAL_QUESTION = "What should be checked after a compressor alert?"
SEARCH_UNAVAILABLE = "Search by meaning was unavailable, so no document passages were collected."
NOT_EMBEDDED = "No document passages are prepared for search by meaning, so none were collected."


class Item(BaseModel):
    id: str
    text: str


class Fact(Item):
    outside_february: bool  # code found it outside February's range: an explanation must cite it


class Finding(Item):
    problem: bool  # a data problem: an explanation must cite it


class Source(Item):
    """A document passage; text is the passage itself."""

    passage_id: int
    document_id: str
    title: str
    label: str
    section: str
    score: float  # cosine similarity to the question that found it


class Search(BaseModel):
    model: str
    threshold: float
    questions: list[str]


class Package(BaseModel):
    alert: Item  # A1
    facts: list[Fact]  # F1, F2, ...
    history: list[Item]  # H1, ...: earlier alerts, newest first
    data_quality: list[Finding]  # Q1, Q2
    passages: list[Source]  # P1, ...
    search: Search | None  # None when search by meaning was unavailable
    missing: list[str]  # what is unknown or missing, in plain words
    required: list[str]  # the IDs an explanation must cite


def collect(db: Session, alert: Alert, embedder: Embedder) -> Package:
    missing: list[str] = []
    facts, topics = _facts(alert, alerts.evidence(db, alert), missing)
    quality = _data_quality(db, alert, missing)
    latest = queries.last_received(db, alert.machine_id)
    if latest is not None and latest.replay_run_id != alert.replay_run_id:
        missing.append(
            "The alert comes from an earlier replay run; the evidence uses that run's"
            " readings only."
        )
    passages, search = _passages(db, [QUESTIONS[t] for t in topics], embedder, missing)
    required = ["A1"]
    required += [f.id for f in facts if f.outside_february]
    required += [q.id for q in quality if q.problem]
    return Package(
        alert=Item(id="A1", text=_alert_text(alert)),
        facts=facts,
        history=_history(db, alert),
        data_quality=quality,
        passages=passages,
        search=search,
        missing=missing,
        required=required,
    )


def _time(moment: datetime) -> str:
    return f"{moment.astimezone(UTC):%Y-%m-%d %H:%M} UTC"


def _minutes(alert: Alert) -> int:
    return round((alert.ended_at - alert.started_at).total_seconds() / 60)


def _pct(share: float) -> str:
    return f"{round(share * 100)}%"


def _alert_text(alert: Alert) -> str:
    return (
        f"Alert from the {DETECTOR_TEXT[alert.detector]}, raised {_time(alert.raised_at)}"
        f" (dataset time). High windows from {_time(alert.started_at)} to"
        f" {_time(alert.ended_at)}, {_minutes(alert)} minutes. Peak score"
        f" {alert.peak_score:.3f}, threshold {alert.threshold:.3f}."
    )


def _facts(
    alert: Alert, found: alerts.Evidence, missing: list[str]
) -> tuple[list[Fact], list[str]]:
    """The facts, and a search topic for each one outside February's range."""
    rows: list[tuple[str, bool, str | None]] = []  # text, outside February's range, topic
    f = found.facts
    if f is None:
        missing.append("No readings of the alert period are stored, so nothing was measured.")
    elif (feb := f.february) is None:
        missing.append(
            f"February's reference values for model {alert.model_version} are not loaded,"
            " so the facts are not compared with February."
        )
        rows += [
            (f"Under load {_pct(f.load_share)} of the time during the alert.", False, None),
            (f"Highest oil temperature {f.oil_max_c:.1f} °C.", False, None),
            (f"Lowest reservoir pressure {f.reservoirs_min_bar:.2f} bar.", False, None),
        ]
    else:
        rows += [
            (
                f"Under load {_pct(f.load_share)} of the time during the alert; in February a"
                f" typical hour was under load {_pct(feb.load_share_median)} of the time and"
                f" almost every hour at most {_pct(feb.load_share_high)}.",
                f.load_share > feb.load_share_high,
                "long loading",
            ),
            (
                f"Highest oil temperature {f.oil_max_c:.1f} °C; in February the hottest reading"
                f" of a 5-minute window stayed at or below {feb.oil_max_high_c:.1f} °C.",
                f.oil_max_c > feb.oil_max_high_c,
                "high oil temperature",
            ),
            (
                f"Lowest reservoir pressure {f.reservoirs_min_bar:.2f} bar; in February the"
                " lowest reading of a 5-minute window stayed at or above"
                f" {feb.reservoirs_min_low_bar:.2f} bar.",
                f.reservoirs_min_bar < feb.reservoirs_min_low_bar,
                "low reservoir pressure",
            ),
        ]
    if f is not None:
        rows.append(
            (
                f"Motor running (current at or above the off level) {_pct(f.motor_on_share)}"
                " of the time during the alert.",
                False,
                None,
            )
        )
    if found.outside:
        names = ", ".join(o.feature for o in found.outside)
        rows.append(
            (
                "At the highest-scoring window, these features were outside February's range:"
                f" {names}.",
                False,
                None,
            )
        )
    facts = [
        Fact(id=f"F{i}", text=text, outside_february=outside)
        for i, (text, outside, _) in enumerate(rows, start=1)
    ]
    return facts, [topic for _, outside, topic in rows if outside and topic]


def _history(db: Session, alert: Alert) -> list[Item]:
    earlier = db.scalars(
        select(Alert)
        .where(
            Alert.machine_id == alert.machine_id,
            Alert.replay_run_id == alert.replay_run_id,
            Alert.id != alert.id,
            Alert.raised_at < alert.raised_at,
            Alert.raised_at >= alert.raised_at - HISTORY,
        )
        .order_by(Alert.raised_at.desc())
        .limit(MAX_HISTORY)
    )
    return [
        Item(
            id=f"H{i}",
            text=f"Earlier alert from the {a.detector.replace('_', ' ')}, raised"
            f" {_time(a.raised_at)}, {_minutes(a)} minutes.",
        )
        for i, a in enumerate(earlier, start=1)
    ]


def _data_quality(db: Session, alert: Alert, missing: list[str]) -> list[Finding]:
    """Gaps in the readings (Q1) and frozen readings (Q2) over the alert period."""
    rows = db.execute(
        select(Reading.event_time, *(getattr(Reading, name) for name in MEASUREMENTS))
        .where(
            Reading.machine_id == alert.machine_id,
            Reading.replay_run_id == alert.replay_run_id,
            Reading.event_time >= alert.started_at,
            Reading.event_time < alert.ended_at,
        )
        .order_by(Reading.event_time)
    ).all()
    expected = (alert.ended_at - alert.started_at) / MIN_BUCKET
    coverage = min(len(rows) / expected, 1.0) if expected else 1.0
    longest, since = timedelta(0), None
    for previous, row in pairwise(rows):
        if tuple(previous[1:]) == tuple(row[1:]):
            since = since or previous.event_time
            longest = max(longest, row.event_time - since)
        else:
            since = None
    minutes = round(longest.total_seconds() / 60)
    gaps, frozen = coverage < LOW_COVERAGE, longest >= FROZEN
    if gaps:
        missing.append("Readings are missing for part of the alert period (Q1).")
    if frozen:
        missing.append(
            f"Every analog value stayed unchanged for {minutes} minutes (Q2), so the readings"
            " may not reflect the machine."
        )
    return [
        Finding(
            id="Q1",
            text=f"Readings stored for {_pct(coverage)} of the alert period (one reading about"
            " every 10 s expected).",
            problem=gaps,
        ),
        Finding(
            id="Q2",
            text=f"Longest stretch with every analog value unchanged: {minutes} minutes.",
            problem=frozen,
        ),
    ]


def _passages(
    db: Session, questions: list[str], embedder: Embedder, missing: list[str]
) -> tuple[list[Source], Search | None]:
    """The best passage for every question first, then the second best, at most four, each at
    or above the search threshold chosen in M4."""
    questions = questions or [GENERAL_QUESTION]
    threshold = THRESHOLDS.get(embedder.model)
    if threshold is None:
        missing.append(SEARCH_UNAVAILABLE)
        return [], None
    try:
        found = [
            embedding_search(
                db, q, role=SEARCH_ROLE, embedder=embedder, limit=PASSAGES_PER_QUESTION
            )
            for q in questions
        ]
    except EmbeddingUnavailable:
        missing.append(SEARCH_UNAVAILABLE)
        return [], None
    if not any(found):  # search returns nothing only when no readable passage is embedded
        missing.append(NOT_EMBEDDED)
        return [], None
    hits: list[Hit] = []
    for rank in range(PASSAGES_PER_QUESTION):
        for hits_of_question in found:
            if rank < len(hits_of_question):
                hit = hits_of_question[rank]
                if hit.score >= threshold and hit.passage_id not in {h.passage_id for h in hits}:
                    hits.append(hit)
    hits = hits[:MAX_PASSAGES]
    if not hits:
        missing.append(
            "No document passage was close enough to the search questions to count as"
            " evidence, so no check can cite a document."
        )
    passages = [
        Source(
            id=f"P{i}",
            text=h.text,
            passage_id=h.passage_id,
            document_id=h.document_id,
            title=h.title,
            label=h.label,
            section=h.section,
            score=round(h.score, 3),
        )
        for i, h in enumerate(hits, start=1)
    ]
    return passages, Search(model=embedder.model, threshold=threshold, questions=questions)
