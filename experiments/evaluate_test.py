"""Step 3.3: the one-time test evaluation (docs/ml/evaluation-protocol.md, sections 6 to 11).

    docker run --rm -v "${PWD}:/repo" forgesight-experiments python evaluate_test.py --dry-run
    docker run --rm -v "${PWD}:/repo" forgesight-experiments python evaluate_test.py
    docker run --rm -v "${PWD}:/repo" forgesight-experiments python evaluate_test.py --reproduce

--dry-run   checks this script on March with two pretend failures; the test period is not read
            and nothing is written to the repository.
(no flag)   the one-time test run. Refuses uncommitted changes, a model or dataset that does not
            match metadata.json, and an existing results file.
--reproduce reruns the frozen evaluation (for example from a clean clone) and compares every
            number with the committed results file; writes nothing.
"""

import argparse
import json
import statistics
from datetime import datetime, timedelta

import matplotlib
import numpy as np

from detection_common import (
    CLEAR_AFTER,
    CSV,
    FEATURES,
    MODEL_DIR,
    RAISE_AFTER,
    ROOT,
    TEST,
    VALIDATION,
    WINDOW,
    Forest,
    Limits,
    envelope_score,
    file_sha256,
    find_alerts,
    git_state,
    impute,
    window_table,
)

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

RESULTS = ROOT / "docs" / "ml" / "evaluation-results.json"
FIGURES = ROOT / "docs" / "ml" / "figures"
EARLY = timedelta(hours=24)
SIMULATIONS = 10_000
SEED = 20200401

# Reported failures (UCI page, docs/data/dataset-exploration-plan.md): start, end, and the
# recorded maintenance time where it falls after the end (protocol, section 7).
FAILURES = [
    (datetime(2020, 4, 18, 0, 0), datetime(2020, 4, 18, 23, 59), None),
    (datetime(2020, 5, 29, 23, 30), datetime(2020, 5, 30, 6, 0), None),
    (datetime(2020, 6, 5, 10, 0), datetime(2020, 6, 7, 14, 30), datetime(2020, 6, 8, 16, 0)),
    (datetime(2020, 7, 15, 14, 30), datetime(2020, 7, 15, 19, 0), datetime(2020, 7, 16, 0, 0)),
]
# --dry-run only: pretend failures in March, around the two longest validation alerts.
DRY_RUN_FAILURES = [
    (datetime(2020, 3, 12, 6, 0), datetime(2020, 3, 12, 12, 0), None),
    (datetime(2020, 3, 29, 0, 0), datetime(2020, 3, 29, 12, 0), datetime(2020, 3, 30, 0, 0)),
]


def main() -> None:
    parser = argparse.ArgumentParser()
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--dry-run", action="store_true")
    mode.add_argument("--reproduce", action="store_true")
    args = parser.parse_args()

    commit, dirty = git_state()
    meta = json.loads((MODEL_DIR / "metadata.json").read_text())
    forest_file = MODEL_DIR / meta["isolation_forest"]["file"]
    checks = {
        "features match the backend": meta["features"] == list(FEATURES),
        "forest file matches its SHA-256": file_sha256(forest_file)
        == meta["isolation_forest"]["sha256"],
        "dataset matches its SHA-256": file_sha256(CSV) == meta["data"]["csv_sha256"],
    }
    if not args.dry_run:
        checks["no uncommitted changes"] = not dirty
        if args.reproduce:
            checks["results file exists"] = RESULTS.exists()
        else:
            checks["no earlier results file (the test runs once)"] = not RESULTS.exists()
    for name, ok in checks.items():
        print(f"{'ok  ' if ok else 'FAIL'} {name}")
    if not all(checks.values()):
        raise SystemExit("refused")

    period, failures = (VALIDATION, DRY_RUN_FAILURES) if args.dry_run else (TEST, FAILURES)
    note = "  (DRY RUN, pretend failures)" if args.dry_run else ""
    print(f"\nperiod {period[0]} to {period[1]}{note}")

    table = window_table(*period)
    starts = [start for start, _ in table]
    observed_days = len(table) * WINDOW.total_seconds() / 86400
    print(f"observed windows: {len(table):,} ({observed_days:.2f} observed days)")

    forest = Forest(json.loads(forest_file.read_text()))
    limits = {n: Limits(**v) for n, v in meta["rule_baseline"]["limits"].items()}
    rows = [impute(f, meta["medians"]) for _, f in table]
    scores = {
        "rule_baseline": [envelope_score(r, limits) for r in rows],
        "isolation_forest": [forest.score([r[n] for n in FEATURES]) for r in rows],
    }

    results = {
        "mode": "dry-run" if args.dry_run else "test",
        "period": [t.isoformat() for t in period],
        "evaluated_at_commit": commit,
        "model_version": meta["version"],
        "observed_windows": len(table),
        "observed_days": round(observed_days, 4),
        "failures": [
            {
                "start": s.isoformat(),
                "end": e.isoformat(),
                "observed_share_association_window": observed_share(starts, s - EARLY, e),
                "observed_share_early_warning_window": observed_share(starts, s - EARLY, s),
            }
            for s, e, _ in failures
        ],
        "detectors": {},
    }
    for name, values in scores.items():
        threshold = meta[name]["threshold"]
        alerts = find_alerts(list(zip(starts, values, strict=True)), threshold)
        results["detectors"][name] = evaluate(alerts, failures, starts, observed_days, threshold)

    print_summary(results)
    if args.dry_run:
        return
    if args.reproduce:
        compare(results)
        return
    RESULTS.write_text(json.dumps(results, indent=2) + "\n")
    print(f"\nresults written to {RESULTS}")
    figure(table, scores, results, failures, meta)


def observed_share(starts: list[datetime], begin: datetime, end: datetime) -> float:
    """Share of the period [begin, end) covered by observed windows."""
    count = sum(1 for t in starts if begin <= t < end)
    return round(min(1.0, count * WINDOW / (end - begin)), 4)


def associated(alert_start: datetime, alert_end: datetime, failure) -> bool:
    s, e, _ = failure
    return alert_start <= e and alert_end > s - EARLY


def early_warning(raised_at: datetime, failure) -> bool:
    s, _, _ = failure
    return s - EARLY <= raised_at < s


def match(alerts, failures):
    """Per failure: detected, early warning, lead time. Per alert: class (protocol 7 and 8).
    alerts: (start, raised_at, end) tuples."""
    per_failure = []
    for f in failures:
        linked = [a for a in alerts if associated(a[0], a[2], f)]
        early = [a[1] for a in linked if early_warning(a[1], f)]
        per_failure.append(
            {
                "detected": bool(linked),
                "early_warning": bool(early),
                "lead_time_hours": round((f[0] - min(early)) / timedelta(hours=1), 2)
                if early
                else None,
                "associated_alerts": len(linked),
            }
        )
    classes = []
    for start, raised_at, end in alerts:
        if any(associated(start, end, f) for f in failures):
            classes.append("true_positive")
        elif any(m is not None and e < raised_at < m for _, e, m in failures):
            classes.append("after_failure_before_maintenance")
        else:
            classes.append("unconfirmed")
    return per_failure, classes


def evaluate(alerts, failures, starts, observed_days, threshold) -> dict:
    spans = [(a.start, a.raised_at, a.end) for a in alerts]
    per_failure, classes = match(spans, failures)
    durations = [(a.end - a.start) / timedelta(minutes=1) for a in alerts]
    unconfirmed = classes.count("unconfirmed")
    return {
        "threshold": threshold,
        "per_failure": per_failure,
        "detected": sum(f["detected"] for f in per_failure),
        "early_warnings": sum(f["early_warning"] for f in per_failure),
        "alert_count": len(alerts),
        "alerts_by_class": {
            c: classes.count(c)
            for c in ("true_positive", "after_failure_before_maintenance", "unconfirmed")
        },
        "unconfirmed_per_observed_day": round(unconfirmed / observed_days, 4),
        "duration_minutes": {
            "median": statistics.median(durations) if durations else None,
            "max": max(durations) if durations else None,
        },
        "alerts": [
            {
                "start": a.start.isoformat(),
                "raised_at": a.raised_at.isoformat(),
                "end": a.end.isoformat(),
                "peak": round(a.peak, 6),
                "class": c,
            }
            for a, c in zip(alerts, classes, strict=True)
        ],
        "chance": chance_baseline(alerts, failures, starts, per_failure),
    }


def chance_baseline(alerts, failures, starts, per_failure) -> dict:
    """Protocol, section 11 and Changes 2026-12-27: the same number and lengths of alerts placed
    uniformly at random among the observed windows, without overlap and at least CLEAR_AFTER
    windows apart.

    Sampled directly: a random order of the alerts, then the free windows split into n + 1 gaps
    by a uniformly random composition. Every valid placement is equally likely, which is the
    distribution rejection sampling gives, without its slowdown when alerts are many."""
    lengths = np.array([a.last - a.first + 1 for a in alerts], dtype=int)
    n, total = len(lengths), len(starts)
    slack = total - int(lengths.sum()) - max(n - 1, 0) * CLEAR_AFTER
    if slack < 0:
        raise SystemExit("alerts do not fit into the observed windows")
    rng = np.random.default_rng(SEED)
    window_end = [t + WINDOW for t in starts]
    detected = np.zeros(SIMULATIONS, dtype=int)
    early = np.zeros(SIMULATIONS, dtype=int)
    for sim in range(SIMULATIONS):
        ordered = lengths[rng.permutation(n)]
        # n sorted distinct bar positions among slack + n slots; gaps[i] = free windows before
        # alert i, counted from the start of the sequence.
        gaps = np.sort(rng.choice(slack + n, size=n, replace=False)) - np.arange(n)
        before = np.concatenate(([0], np.cumsum(ordered)[:-1])) if n else ordered
        firsts = gaps + before + np.arange(n) * CLEAR_AFTER
        lasts = firsts + ordered - 1
        spans = [
            (starts[first], window_end[first + RAISE_AFTER - 1], window_end[last])
            for first, last in zip(firsts.tolist(), lasts.tolist(), strict=True)
        ]
        result, _ = match(spans, failures)
        detected[sim] = sum(f["detected"] for f in result)
        early[sim] = sum(f["early_warning"] for f in result)
    actual_detected = sum(f["detected"] for f in per_failure)
    actual_early = sum(f["early_warning"] for f in per_failure)
    k = len(failures)
    return {
        "simulations": SIMULATIONS,
        "seed": SEED,
        "detected_mean": round(float(detected.mean()), 4),
        "detected_distribution": [int((detected == i).sum()) for i in range(k + 1)],
        "share_at_least_actual_detected": round(float((detected >= actual_detected).mean()), 4),
        "early_warnings_mean": round(float(early.mean()), 4),
        "early_warnings_distribution": [int((early == i).sum()) for i in range(k + 1)],
        "share_at_least_actual_early_warnings": round(float((early >= actual_early).mean()), 4),
    }


def print_summary(results: dict) -> None:
    for i, f in enumerate(results["failures"], 1):
        print(
            f"failure {i}: {f['start']} to {f['end']}, observed share of association window "
            f"{f['observed_share_association_window']:.0%}, of early-warning window "
            f"{f['observed_share_early_warning_window']:.0%}"
        )
    k = len(results["failures"])
    for name, d in results["detectors"].items():
        c = d["chance"]
        print(f"\n{name} (threshold {d['threshold']:.6f})")
        print(f"  detected {d['detected']} of {k}, early warning {d['early_warnings']} of {k}")
        for i, f in enumerate(d["per_failure"], 1):
            print(
                f"  failure {i}: detected {f['detected']}, early warning {f['early_warning']}, "
                f"lead time {f['lead_time_hours']} h, associated alerts {f['associated_alerts']}"
            )
        print(
            f"  alerts {d['alert_count']}: {d['alerts_by_class']}; unconfirmed per observed day "
            f"{d['unconfirmed_per_observed_day']}; duration minutes {d['duration_minutes']}"
        )
        print(
            f"  chance: detected mean {c['detected_mean']} {c['detected_distribution']}, "
            f"share >= actual {c['share_at_least_actual_detected']}; early mean "
            f"{c['early_warnings_mean']} {c['early_warnings_distribution']}, "
            f"share >= actual {c['share_at_least_actual_early_warnings']}"
        )


def compare(results: dict) -> None:
    committed = json.loads(RESULTS.read_text())
    keys = ("period", "model_version", "observed_windows", "observed_days", "failures", "detectors")
    mismatched = [k for k in keys if committed[k] != results[k]]
    if mismatched:
        raise SystemExit(f"\nreproduction FAILED, differs in: {mismatched}")
    then, now = committed["evaluated_at_commit"][:7], results["evaluated_at_commit"][:7]
    print(f"\nreproduction matches {RESULTS.name} (evaluated at {then}, reproduced at {now})")


def figure(table, scores, results, failures, meta) -> None:
    times = [start for start, _ in table]
    titles = {"rule_baseline": "Rule baseline", "isolation_forest": "Isolation Forest"}
    fig, axes = plt.subplots(2, 1, figsize=(12, 5.5), sharex=True)
    for ax, (name, values) in zip(axes, scores.items(), strict=True):
        for s, e, _ in failures:
            ax.axvspan(s - EARLY, s, color="#f2c94c", alpha=0.35, linewidth=0)
            ax.axvspan(s, e, color="#c0392b", alpha=0.35, linewidth=0)
        for a in results["detectors"][name]["alerts"]:
            ax.axvspan(
                datetime.fromisoformat(a["start"]),
                datetime.fromisoformat(a["end"]),
                color="#d9822b",
                alpha=0.6,
                linewidth=0,
            )
        ax.scatter(times, values, s=1, color="#0094a0", linewidths=0)
        ax.axhline(meta[name]["threshold"], color="#444444", linewidth=1, linestyle="--")
        ax.set_ylabel("Window score")
        ax.set_xlim(*TEST)
        ax.set_title(
            f"{titles[name]}: test scores, threshold (dashed), alerts (orange), "
            "24 h before failure (yellow), reported failure (red)",
            fontsize=10,
        )
    fig.tight_layout()
    FIGURES.mkdir(parents=True, exist_ok=True)
    fig.savefig(FIGURES / "test-scores.png", dpi=120)
    plt.close(fig)


if __name__ == "__main__":
    main()
