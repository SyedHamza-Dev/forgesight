"""Step 3.2: fit the rule baseline and Isolation Forest on February and choose both thresholds on
March (docs/ml/evaluation-protocol.md, sections 3 to 6).

    uv run python train_detectors.py

Reads February and March only. Writes the frozen configuration and model to
backend/models/detectors-v1/, a figure to docs/ml/figures/, and prints the numbers used in
docs/ml/validation-report.md.
"""

import json
import math
from datetime import datetime

import matplotlib
import numpy as np
import sklearn
from sklearn.ensemble import IsolationForest

from detection_common import (
    CLEAR_AFTER,
    CLEAR_GAP,
    CONTEXT,
    CSV,
    FEATURES,
    MIN_ROWS,
    MODEL_DIR,
    RAISE_AFTER,
    ROOT,
    TRAIN,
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

SEED = 0
N_TREES = 100  # scikit-learn's default
LOW_Q, HIGH_Q = 0.005, 0.995  # rule envelope: central 99% of February windows
MIN_FRACTION_SPAN = 0.1  # envelope span floor for 0-to-1 features (3 of 30 rows)
BUDGET_DAYS = 7  # at most one validation alert per 7 observed days
CANDIDATES = 1000
FIGURES = ROOT / "docs" / "ml" / "figures"
# Left out of the alert budget (protocol, Changes 2026-12-27).
SUSPICIOUS = [
    (datetime(2020, 3, 1), datetime(2020, 3, 13)),
    (datetime(2020, 3, 27), datetime(2020, 4, 1)),
]


def main() -> None:
    commit, dirty = git_state()  # before any output file is written
    train = window_table(*TRAIN)
    validation = window_table(*VALIDATION)
    print(f"observed windows: February {len(train):,}, March {len(validation):,}")

    medians = {
        name: float(np.median([f[name] for _, f in train if f[name] is not None]))
        for name in FEATURES
    }
    missing = {n: sum(f[n] is None for _, f in train) for n in FEATURES}
    print("February windows with a missing feature:", {n: c for n, c in missing.items() if c})
    x_train = matrix(train, medians)
    x_val = matrix(validation, medians)

    limits = {}
    for i, name in enumerate(FEATURES):
        column = x_train[:, i]
        low, high = np.quantile(column, [LOW_Q, HIGH_Q])
        floor = MIN_FRACTION_SPAN if "fraction" in name else 0.01 * (column.max() - column.min())
        span = max(high - low, floor, 1e-6)
        limits[name] = Limits(float(low), float(high), float(span))

    model = IsolationForest(n_estimators=N_TREES, random_state=SEED).fit(x_train)
    exported = export_forest(model)
    forest = Forest(exported)
    both = np.vstack([x_train, x_val])
    difference = np.abs(np.array([forest.score(r) for r in both]) + model.score_samples(both))
    print(f"exported forest vs scikit-learn, largest score difference: {difference.max():.3g}")
    if difference.max() > 1e-12:
        raise SystemExit("exported forest does not reproduce scikit-learn's scores")

    detectors = {
        "rule_baseline": lambda x: np.array(
            [envelope_score(dict(zip(FEATURES, row, strict=True)), limits) for row in x]
        ),
        "isolation_forest": lambda x: np.array([forest.score(row) for row in x]),
    }
    clean = np.array([not in_suspicious(start, start + WINDOW) for start, _ in validation])
    observed_days = clean.sum() * WINDOW.total_seconds() / 86400
    budget = math.floor(observed_days / BUDGET_DAYS)
    print(f"March windows outside suspicious periods: {clean.sum():,}")
    print(f"observed days there: {observed_days:.2f}, alert budget: {budget}")

    results = {}
    for name, score in detectors.items():
        train_scores, val_scores = score(x_train), score(x_val)
        threshold = choose_threshold(validation, val_scores, val_scores[clean], budget)
        val_alerts = find_alerts(pairs(validation, val_scores), threshold)
        train_alerts = find_alerts(pairs(train, train_scores), threshold)
        results[name] = {
            "threshold": threshold,
            "train_scores": train_scores,
            "val_scores": val_scores,
            "val_alerts": val_alerts,
            "train_alerts": train_alerts,
        }
        report(name, threshold, val_alerts, train_alerts, validation, x_val, limits, observed_days)

    model_file = MODEL_DIR / "isolation_forest.json"
    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    model_file.write_text(json.dumps(exported, separators=(",", ":")) + "\n")
    metadata = {
        "version": "detectors-v1",
        "trained_at_commit": commit,
        "uncommitted_changes": dirty,
        "data": {
            "csv_sha256": file_sha256(CSV),
            "train": [t.isoformat() for t in TRAIN],
            "validation": [t.isoformat() for t in VALIDATION],
            "suspicious_validation_periods": [
                [s.isoformat(), e.isoformat()] for s, e in SUSPICIOUS
            ],
            "train_windows": len(train),
            "validation_windows": len(validation),
            "validation_windows_outside_suspicious": int(clean.sum()),
        },
        "window": {
            "minutes": WINDOW.total_seconds() / 60,
            "min_rows": MIN_ROWS,
            "context_minutes": CONTEXT.total_seconds() / 60,
        },
        "alert_rules": {
            "raise_after_windows": RAISE_AFTER,
            "clear_after_windows": CLEAR_AFTER,
            "clear_gap_minutes": CLEAR_GAP.total_seconds() / 60,
        },
        "features": list(FEATURES),
        "medians": medians,
        "rule_baseline": {
            "quantiles": [LOW_Q, HIGH_Q],
            "limits": {n: vars(lim) for n, lim in limits.items()},
            "threshold": results["rule_baseline"]["threshold"],
        },
        "isolation_forest": {
            "file": model_file.name,
            "sha256": file_sha256(model_file),
            "n_estimators": N_TREES,
            "random_state": SEED,
            "score": "app.modules.detection.forest.Forest.score (scikit-learn's negated "
            "score_samples); higher is more unusual",
            "scikit_learn": sklearn.__version__,
            "threshold": results["isolation_forest"]["threshold"],
        },
        "validation": {
            "observed_days": round(observed_days, 4),
            "alert_budget": budget,
            "alerts": {
                name: [
                    {
                        "start": a.start.isoformat(),
                        "raised_at": a.raised_at.isoformat(),
                        "end": a.end.isoformat(),
                        "peak": round(a.peak, 6),
                        "overlaps_suspicious_period": in_suspicious(a.start, a.end),
                    }  # fmt: skip
                    for a in r["val_alerts"]
                ]
                for name, r in results.items()
            },
        },
    }
    (MODEL_DIR / "metadata.json").write_text(json.dumps(metadata, indent=2) + "\n")
    print(
        f"\nwritten: {MODEL_DIR}  (commit {commit[:7]}{', uncommitted changes' if dirty else ''})"
    )
    figure(validation, results)


def export_forest(model: IsolationForest) -> dict:
    """Tree arrays as plain numbers, for app.modules.detection.forest.Forest."""
    # With all features per tree, scikit-learn's trees index the input columns directly.
    if model._max_features != model.n_features_in_:
        raise SystemExit("export assumes every tree sees all features")
    return {
        "max_samples": int(model.max_samples_),
        "trees": [
            {
                "feature": t.tree_.feature.tolist(),
                "threshold": t.tree_.threshold.tolist(),
                "left": t.tree_.children_left.tolist(),
                "right": t.tree_.children_right.tolist(),
                "samples": t.tree_.n_node_samples.tolist(),
            }
            for t in model.estimators_
        ],
    }


def matrix(table, medians) -> np.ndarray:
    return np.array([[impute(f, medians)[n] for n in FEATURES] for _, f in table])


def pairs(table, scores):
    return [(start, float(s)) for (start, _), s in zip(table, scores, strict=True)]


def in_suspicious(start: datetime, end: datetime) -> bool:
    return any(start < s_end and end > s_start for s_start, s_end in SUSPICIOUS)


def budget_alerts(alerts) -> list:
    return [a for a in alerts if not in_suspicious(a.start, a.end)]


def choose_threshold(table, scores, clean_scores, budget: int) -> float:
    """Lowest candidate t such that every candidate >= t keeps March within the budget
    (protocol, section 5 and Changes 2026-12-27). Candidates come from windows outside the
    suspicious periods; alerts are found on all of March and counted outside them."""
    candidates = np.quantile(clean_scores, np.linspace(0.90, 1.0, CANDIDATES))
    scored = pairs(table, scores)
    chosen = None
    for t in sorted({float(c) for c in candidates}, reverse=True):
        if len(budget_alerts(find_alerts(scored, t))) > budget:
            break
        chosen = t
    if chosen is None:
        raise SystemExit("no candidate threshold meets the budget")
    return chosen


def report(name, threshold, val_alerts, train_alerts, table, x, limits, observed_days) -> None:
    counted = budget_alerts(val_alerts)
    print(f"\n{name}: threshold {threshold:.6f}")
    print(f"  March alerts outside suspicious periods: {len(counted)} "
          f"({len(counted) / observed_days:.3f} per observed day)")  # fmt: skip
    print(f"  March alerts overlapping suspicious periods: {len(val_alerts) - len(counted)}")
    print(f"  February alerts at this threshold (fitted data, optimistic): {len(train_alerts)}")
    for a in val_alerts:
        where = "SUSPICIOUS" if in_suspicious(a.start, a.end) else "counted"
        peak_row = x[max(range(a.first, a.last + 1), key=lambda i: envelope_distance(x[i], limits))]
        top = sorted(
            (
                (envelope_distance_one(v, limits[n]), n)
                for n, v in zip(FEATURES, peak_row, strict=True)
            ),
            reverse=True,
        )[:3]
        duration = (a.end - a.start).total_seconds() / 60
        print(f"  [{where}] {a.start} raised {a.raised_at.time()} end {a.end}  "
              f"({duration:.0f} min, peak {a.peak:.3f}); furthest outside envelope: "
              + ", ".join(f"{n} {d:.2f}" for d, n in top))  # fmt: skip


def envelope_distance_one(value: float, lim: Limits) -> float:
    return max(0.0, (lim.low - value) / lim.span, (value - lim.high) / lim.span)


def envelope_distance(row, limits) -> float:
    return max(envelope_distance_one(v, limits[n]) for n, v in zip(FEATURES, row, strict=True))


def figure(table, results) -> None:
    FIGURES.mkdir(parents=True, exist_ok=True)
    times = [start for start, _ in table]
    fig, axes = plt.subplots(2, 1, figsize=(10, 5), sharex=True)
    titles = {"rule_baseline": "Rule baseline", "isolation_forest": "Isolation Forest"}
    for ax, (name, r) in zip(axes, results.items(), strict=True):
        for s_start, s_end in SUSPICIOUS:
            ax.axvspan(s_start, s_end, color="#bbbbbb", alpha=0.3, linewidth=0)
        ax.scatter(times, r["val_scores"], s=2, color="#0094a0", linewidths=0)
        ax.axhline(r["threshold"], color="#444444", linewidth=1, linestyle="--")
        for a in r["val_alerts"]:
            ax.axvspan(a.start, a.end, color="#d9822b", alpha=0.35, linewidth=0)
        ax.set_ylabel("Window score")
        ax.set_xlim(*VALIDATION)
        ax.set_title(f"{titles[name]}: March scores, threshold (dashed), alerts (orange), "
                     "suspicious periods (grey)", fontsize=10)  # fmt: skip
    fig.tight_layout()
    fig.savefig(FIGURES / "validation-scores.png", dpi=120)
    plt.close(fig)


if __name__ == "__main__":
    main()
