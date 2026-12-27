"""Isolation Forest scoring from exported trees, standard library only.

The forest is trained offline with scikit-learn (experiments/train_detectors.py) and exported as
plain JSON numbers. Scoring here reproduces scikit-learn's formula, so the backend loads no
compiled ML library and no pickle file. The experiments check that both give the same scores.
"""

import math
import struct
from collections.abc import Mapping, Sequence
from dataclasses import dataclass

EULER_GAMMA = 0.5772156649015329
LEAF = -1  # child index of a leaf in scikit-learn's tree arrays


def average_path_length(n: int) -> float:
    """Average depth of an unsuccessful search in a binary tree of n samples."""
    if n <= 1:
        return 0.0
    if n == 2:
        return 1.0
    return 2.0 * (math.log(n - 1.0) + EULER_GAMMA) - 2.0 * (n - 1.0) / n


def _float32(value: float) -> float:
    # scikit-learn's trees compare float32 inputs against float64 thresholds.
    return struct.unpack("f", struct.pack("f", value))[0]


@dataclass(frozen=True)
class _Tree:
    feature: list[int]
    threshold: list[float]
    left: list[int]
    right: list[int]
    samples: list[int]

    def depth(self, x: Sequence[float]) -> float:
        node, steps = 0, 0
        while self.left[node] != LEAF:
            if x[self.feature[node]] <= self.threshold[node]:
                node = self.left[node]
            else:
                node = self.right[node]
            steps += 1
        return steps + average_path_length(self.samples[node])


class Forest:
    def __init__(self, exported: Mapping) -> None:
        self.trees = [
            _Tree(t["feature"], t["threshold"], t["left"], t["right"], t["samples"])
            for t in exported["trees"]
        ]
        self._norm = len(self.trees) * average_path_length(exported["max_samples"])

    def score(self, x: Sequence[float]) -> float:
        """Anomaly score in (0, 1]; higher is more unusual. Equals scikit-learn's
        -score_samples."""
        x32 = [_float32(v) for v in x]
        total = sum(tree.depth(x32) for tree in self.trees)
        return 2.0 ** (-total / self._norm)
