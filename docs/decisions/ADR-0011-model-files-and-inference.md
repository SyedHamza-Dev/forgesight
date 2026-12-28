# ADR-0011: Detectors stored as JSON in the repository and scored without an ML library
Status: Accepted (2026-12-28)

**Context.** M3 trains two detectors on February windows (`experiments/train_detectors.py`): a
rule baseline (per-feature limits) and an Isolation Forest of 100 trees from scikit-learn. The
worker must score every completed 5-minute window with exactly the detectors that were evaluated
once on April to August (`docs/ml/evaluation-protocol.md`). Common ways to ship a model are a
pickle or joblib file loaded with the training library, ONNX with its runtime, or a model
registry service such as MLflow. On the laptop, Windows Smart App Control blocks some
scikit-learn DLLs, so training runs in a Docker container (`docs/plans/m3.md`, Decisions).

**Decision.**
- One folder per model version, committed to the repository: `backend/models/detectors-v1/`.
  `metadata.json` holds the features, window and alert rules, medians for missing values, the
  rule limits, both thresholds, the training commit, and the file name and SHA-256 of the
  forest. `isolation_forest.json` (294 KB) holds every tree as plain arrays.
- The backend scores the forest with standard-library code (`app/modules/detection/forest.py`).
  Training refuses to write the files unless that code reproduces scikit-learn's scores on all
  February and March windows to within 1e-12.
- The worker loads the folder once at start (`app/modules/detection/model.py`):
  - features, window or alert rules that differ from the code: detection is off, logged as an
    error;
  - forest file missing or not matching its SHA-256: rule baseline only, logged as a warning;
  - `/health` reports the mode (`rules_and_isolation_forest` or `rules_only`).
- The backend never writes these files. A new model is a new folder (`detectors-v2`), trained
  in Docker and committed; scores and alerts record the model version.

**Why.**
- JSON is data only. Loading a pickle can run code stored in the file; loading JSON cannot.
- The backend needs no scikit-learn, NumPy or ONNX runtime: a smaller install, nothing for Smart
  App Control to block, and no version drift between training and serving libraries.
- The files are reviewed and versioned with the code that reads them, so a commit fixes both.
- Verified 2026-12-28: a full replay (1,516,948 readings, stored and scored by the worker in
  about 18 minutes) gave the same April to August alerts as the frozen test, 32 of 32 for the
  rule baseline and 24 of 24 for Isolation Forest.

**Alternatives not chosen.**
- Pickle or joblib with scikit-learn in the backend: code execution on load, and the library
  is blocked on the laptop.
- ONNX: an extra runtime for one small forest that about 60 lines of Python already score.
- MLflow or another registry: an extra service to run and secure for a single model version.

**Limits.** The SHA-256 catches an accidental or partial change to the forest file. It does not
stop someone who can change the repository, because they can change `metadata.json` too; that is
covered by repository access and review (`docs/security/threat-model.md`).

**Revisit when.**
- A model type is needed that is impractical to score by hand (for example gradient boosting
  with many trees, or a neural network): consider ONNX with a new ADR.
- Several model versions must run side by side, or models are retrained often: consider a
  registry.
- Scoring becomes a noticeable share of the worker's time per batch.
