# Retrieval report (M4)

Question set and rules: `backend/knowledge/questions.json`, fixed in commit `d1f2152` before any
search code. Documents: the seven demonstration documents in `backend/knowledge/demo/` (30
passages). Settings are chosen on the dev split (17 questions: 12 answerable, 5 not); the test
split is scored once at step 4.5.

Reproduce from `backend/`, after `python -m app.cli import-documents`:
`uv run python scripts/evaluate_retrieval.py`. Raw results: `retrieval-dev-keyword.json`.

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
