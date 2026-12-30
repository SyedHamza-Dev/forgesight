# Retrieval report (M4)

Question set and rules: `backend/knowledge/questions.json`, fixed in commit `d1f2152` before any
search code. Documents: the seven demonstration documents in `backend/knowledge/demo/` (30
passages). Settings are chosen on the dev split (17 questions: 12 answerable, 5 not); the test
split is scored once at step 4.5.

Reproduce from `backend/`, after `python -m app.cli import-documents`:
`uv run python scripts/evaluate_retrieval.py`. Raw results of every dev method: `retrieval-dev.json`.

## 4.3 Keyword search (dev split, 2026-12-29)
Postgres full-text search: English stemming and stop words (`plainto_tsquery`), ranked by
`ts_rank_cd`. Restricted questions are asked as an engineer; for every one of them the same
question asked as an operator returned no passage of DOC-07 (0 leaks).

| Setting | Hits at 3 (of 12) | Answerable with no passage | Unanswerable with no passage (of 5) |
|---|---|---|---|
| `all_words`: a passage must contain every word | 1 | 9 | 5 |
| `any_word`: one matching word is enough | 9 | 0 | 0 |

**Chosen: `any_word`.** Natural questions are long, so requiring every word finds almost nothing.

**What keyword search cannot do here: say "insufficient evidence".** With `any_word`, every
unanswerable question still matched common words such as *compressor*, *oil* or *train*. Their
top scores (0.3 to 0.5) lie inside the range of the answerable questions' top scores (0.1 to
0.7), so no score threshold separates them on the dev split.

Misses and late hits (rank of the first expected section):
- Q14 "where compressed air is escaping" (rank 7) and Q18 "hot compressor nothing to worry
  about" (not in the first 10): the documents say *leak* and *high temperature*, the questions
  do not.
- Q26 "how often should the reservoirs be drained" (rank 7): *drain* and *reservoir* also appear
  in other passages that rank higher.
- Q16, Q19, Q23 found the expected section at rank 2.

## 4.4 Embedding search (dev split, 2026-12-29)
Each passage (heading and text) is embedded by a local Ollama model; a question is embedded the
same way and passages are ranked by cosine similarity (ADR-0012). Restricted questions behave as
in keyword search (0 leaks).

| Method | Expected section first | In the first 3 (of 12) | Answerable top scores | Unanswerable top scores |
|---|---|---|---|---|
| Keyword, `any_word` | 6 | 9 | 0.1 to 0.7 | 0.3 to 0.5 |
| `all-minilm` (45 MB, spike) | 7 | 10 | 0.32 to 0.70 | 0.33 to 0.54 |
| **`nomic-embed-text`** (274 MB) | **12** | **12** | **0.641 to 0.847** | **0.616 to 0.661** |

**Chosen: `nomic-embed-text`.** It found every answerable dev question's section first,
including those worded unlike the documents (Q07 "water inside the tank", Q14 "where compressed
air is escaping", Q18 "hot compressor nothing to worry about").

**Insufficient evidence is now nearly separable.** All five unanswerable questions scored at
most 0.661; eleven of twelve answerable ones scored at least 0.678. Only Q11 ("What does the MPG
signal do?", 0.641) falls below four of the unanswerable questions (0.644 to 0.661). The threshold is chosen at step 4.5
on the dev split, then the test split is scored once.

The `all-minilm` row comes from a spike script on the same dev questions, not from
`evaluate_retrieval.py`.

## 4.5 Insufficient-evidence threshold (dev split, 2026-12-29)
A passage counts as evidence only if its cosine similarity is at least the threshold. A question
is decided correctly when an answerable one keeps a passage and an unanswerable one keeps none.
The rule (`choose_threshold` in `scripts/evaluate_retrieval.py`): take the threshold with the
most correct dev decisions; among ties, the middle of the widest gap between top scores; round
to 2 decimals.

**Chosen: 0.67 for `nomic-embed-text`**, 16 of 17 dev decisions correct (gap 0.6669 to
0.6733). The one wrong decision is Q11 ("What does the MPG signal do?", 0.641): its section is
found first, but its score is under the line, so the API answers "insufficient evidence". The
threshold is in `app/modules/knowledge/service.py` and was committed before the test split was
scored.

## 4.5 Test split, scored once (2026-12-29)
Scored once after the threshold was committed (`ae9dece`), with
`scripts/evaluate_retrieval.py --split test --final`; results in `docs/ml/retrieval-test.json`.
Nothing is tuned on these results.

| Method | Expected section in the first 3 (of 13) | Correct decisions at 0.67 (of 17) | Restricted leaks |
|---|---|---|---|
| Keyword, `any_word` | 6 | not applicable | 0 |
| **`nomic-embed-text`** | **11** | **12** | **0** |

Dev gave 12 of 12 and 16 of 17, so the test split is clearly worse. The five wrong decisions:

- **Answer not found (Q10, Q20).** Q10 (owner, "how do I know if the compressor is working
  hard right now?") ranked its section fifth; Q20 ("gauge stays under 7 bar … motor running
  loaded") sixth. Both got confident but wrong passages (scores 0.70 to 0.80).
- **Answer found but under the line (Q15).** "After the repair" was third with 0.654, so it is
  dropped and only the two other passages are shown.
- **Unanswerable but above the line (Q29, Q31).** "Warranty period" (0.713) and "torque for the
  reservoir bolts" (0.672) would be answered with unrelated passages instead of "insufficient
  evidence". Q04 and Q33 were correctly refused.

What this means: on new questions a single similarity threshold refuses some questions it should
answer and answers some it should refuse, so a returned passage is a pointer to read, not proof
that the question is answered. The screens (4.6) say this next to every result. M5 checks
that a cited passage exists, not that it answers the question (`investigation-report.md`).
