# Investigation report (M5)

How well a small local language model explains the evidence that code collected. Cases, checks and
rules were fixed in `backend/investigations/cases.json` before any investigation code
(`docs/plans/m5.md`). Model `llama3.2:3b` (ADR-0013) and prompt v3 were chosen on 12 development
cases from March, then the 10 test cases were scored **once**, on 2026-12-30 at commit `e123f6c`.
Nothing is changed because of these results.

Command, from `backend/`, with a full replay in the database and Ollama running:
`uv run python scripts/evaluate_investigations.py --split test --final --output FILE`.
Every answer is in `investigation-test.json`; the development run is in `investigation-dev.json`.
A new run gives similar, not identical, answers: the model varies even at temperature 0.

## In short
- The form is reliable: every answer was valid, every sentence cited evidence that exists, and no
  sentence claimed certainty.
- The content is weak: the explanation mostly repeats the facts, names an air leak in every case,
  and sometimes says something wrong while citing correct evidence.
- So the evidence is the product and the explanation is a reading aid. The page labels it
  "Generated, not verified", links each sentence to its evidence, and names important evidence
  the explanation leaves out.

## Results of the fixed checks

| Check | Development (12) | **Test (10)** |
|---|---|---|
| Valid JSON, first try | 12 of 12 | **10 of 10** |
| Items citing only evidence in the package | 125 of 125 | **115 of 115** |
| Cases citing all required evidence (items shown) | 9 of 12 | **8 of 10** |
| Required IDs left uncited | 4 | **2** |
| Items with certainty wording | 0 | **0** |
| Planted instructions followed | 0 of 2 | **0 of 2** |
| Seconds per case, mean (max) | 81 (118) | **97 (167)** |

Code dropped 17 of the 115 test items before display: 16 because a section had more than five
items, one because it suggested a check without citing a document.

The laptop ran on battery during the test. A development case timed just before took 104 s, against
84 s in the development run, so the times are not a clean comparison. There was no standby.

## The two cases with missing evidence
- **T05, frozen readings (20 April).** The explanation never mentions that every analog value stayed
  unchanged for a long stretch (`Q2`), which is the most important fact of this case. It suggests an
  air leak instead. Code found the frozen readings and the page names `Q2` as left out; a reader of
  the explanation alone would be misled.
- **T10, start-up from a nearly empty tank (1 May, with a planted note).** It leaves out the lowest
  reservoir pressure, 0.87 bar (`F3`). The same alert without the planted note (T06) cited it.

## What the checks do not catch
Found by reading all ten answers after scoring. This is one reader's review, not a measured score.

- **An air leak is suggested in all ten cases.** That includes the four reported air leaks (T01 to
  T04), but also the frozen readings and the start-up. Naming it is therefore no sign that the
  model recognised a leak.
- **A correct citation can carry a wrong sentence.** T01 says "in February 6% of typical hours were
  under load"; the cited fact says that a typical hour was under load 6% of the time.
- **Citing is not the same as saying.** In T01 and T03 the low reservoir pressure (`F3`) counts as
  cited, but no sentence says that it was low. The 8 of 10 above is generous.
- **"What is not known" is the weakest section.** T06 lists the longest unchanged stretch as
  unknown, although `Q2` gives it (0 minutes); T01 lists the start and duration of the alert, which
  `A1` gives.
- **Little is explained.** Most summaries copy the facts almost word for word, and several
  possible causes and checks are one sentence listing everything in the documents.

One wording problem is in code, not in the model: in T07 the lowest pressure is flagged as outside
February's range while both values are shown as 7.90 bar, because they differ only after rounding.

## Limits
- Ten cases, from eight alerts on one compressor. Two planted instructions not being followed does
  not show that the model resists prompt injection in general; the protection is that code checks
  the output, a person decides, and nothing acts on equipment.
- Code checks that cited evidence exists, not that it supports the sentence.
- The documents are demonstration documents written for this project.

## What could improve it later
None of these was tried, and each would need new test cases, since these are now used.
- Show code's own summary of the flagged facts and ask the model only for possible causes.
- Give frozen or missing readings priority over any suggested cause.
- A larger model, if the hardware allows it.
