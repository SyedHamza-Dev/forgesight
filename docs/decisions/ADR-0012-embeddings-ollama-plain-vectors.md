# ADR-0012: Embeddings from a local Ollama model, stored as plain arrays
Status: Accepted (2026-12-29)

**Context.** M4 retrieves passages from seven demonstration documents (30 passages). Keyword
search (Postgres full text) found the expected section in the first three for 9 of 12
answerable dev questions, but gave unanswerable questions the same scores as answerable ones,
so it cannot say "insufficient evidence" (`docs/ml/retrieval-report.md`). Embedding search
compares meaning instead of words. The first plan named pgvector for vector storage. Ollama is
already planned as the optional local LLM runtime (M5), must stay optional
(`docs/requirements.md`), and is installed on the laptop as a signed Windows application.

**Decision.**
- Embeddings come from Ollama on `OLLAMA_URL` with the model `EMBEDDING_MODEL`, default
  `nomic-embed-text` (274 MB download, 768 dimensions), using its `search_document:` and
  `search_query:` prefixes. `app.cli import-documents` embeds every passage that has no vector
  from the configured model; without Ollama it imports anyway and says search is keyword-only.
- Each passage stores its vector in a plain `double precision[]` column with the model name;
  search reads the readable passages of that model and computes cosine similarity in Python.
  No pgvector, no database image change.
- No embedding library in the backend: one HTTP call per batch, as the forest in ADR-0011 is
  scored without scikit-learn.

**Why.**
- Dev split (17 questions): embedding search put the expected section first for all 12
  answerable questions, against 9 of 12 in the first three for keyword search. Unanswerable
  questions scored 0.616 to 0.661 and answerable ones 0.641 to 0.847: nearly separable, where
  keyword scores overlapped completely. `all-minilm` (45 MB) was also tried: 10 of 12, more
  overlap.
- Measured on the laptop (CPU only): 30 passages in 3.5 s, one question in about 56 ms. Ollama
  reports 389 MB for the loaded model, which it unloads after 5 idle minutes.
- With 30 passages, a full scan in Python takes well under a millisecond. pgvector would add an
  extension and a different database image for no measurable gain at this size, which
  the project rules out ("no technology added only to look impressive").

**Consequences.**
- Search needs Ollama only to embed the question. When it is down, keyword search is used and
  the result says so.
- Changing the model means re-running `import-documents`; vectors of another model are ignored.
- The vectors come from a third-party model file pulled by Ollama; the model name is recorded
  with each vector, the file itself is not checked by ForgeSight.

**Result after the decision (2026-12-29).** The insufficient-evidence threshold, 0.67, was
chosen on the dev split (16 of 17 decisions correct) and committed before the test split was
scored once: expected section in the first three for 11 of 13 answerable test questions, 12 of
17 decisions correct, no restricted passage shown to an operator. Two unanswerable test
questions scored above the threshold, so a returned passage is a place to read, not proof of an
answer (`docs/ml/retrieval-report.md`). The decision stands: keyword search found 6 of 13 on the
same questions and cannot refuse at all.

**Revisit when.**
- Passages reach roughly ten thousand, or a search spends more than about 100 ms comparing
  vectors: move to pgvector with an approximate index, in a new ADR.
- Documents in other languages are added: re-evaluate the model.
