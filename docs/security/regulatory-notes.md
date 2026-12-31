# Regulatory notes

Written 2026-12-31 (M9) by a developer, from the texts linked below. Engineering notes, not legal
advice: they record which questions were asked and why the product is built the way it is.

## What ForgeSight is, for these questions
A demonstration on one laptop, with a read-only copy online (ADR-0016). It replays public data from 2020, is connected to no equipment,
is not offered as a product and has invented user accounts. It gives advice that a person reads; it
controls nothing and stops nothing.

## EU AI Act, Regulation (EU) 2024/1689
Read as amended by [Regulation (EU) 2026/1744](https://eur-lex.europa.eu/eli/reg/2026/1744/oj/eng)
("Digital Omnibus on AI").

| Question | What the text says | Here |
|---|---|---|
| Is it an AI system? | A machine-based system that infers from its input how to generate outputs such as predictions or recommendations ([Art. 3(1)](https://artificialintelligenceact.eu/article/3/)) | Probably yes: the Isolation Forest and the language model both do. |
| Does the regulation apply now? | Not to development and testing before a system is placed on the market or put into service; tests in real-world conditions are not covered by that exception ([Art. 2(8)](https://ai-act-service-desk.ec.europa.eu/en/ai-act/article-2)) | The project is at that stage. A real deployment would not be. |
| Would it be high-risk? | Among others, AI used as a safety component of a product, or in the management and operation of critical digital infrastructure, road traffic, or the supply of water, gas, heating or electricity ([Art. 6](https://ai-act-service-desk.ec.europa.eu/en/ai-act/article-6), [Annex III, point 2](https://ai-act-service-desk.ec.europa.eu/en/ai-act/annex-3)) | It is built to have no safety function: a missed alert changes nothing about how the compressor is protected. Whoever used it on a train, or relied on it instead of an existing check, would have to assess this again. |
| When would those duties apply? | From 2 December 2027 (Annex III) and 2 August 2028 (Annex I) (Art. 113 as amended) | |
| What about generated text? | Providers mark generated text in a machine-readable way; whoever publishes generated text to inform the public on matters of public interest says so ([Art. 50](https://ai-act-service-desk.ec.europa.eu/en/ai-act/article-50)) | Every explanation is headed "Written by AI, not verified". There is no machine-readable mark; a product offered to others would need to look at that. |

## Machinery Regulation, (EU) 2023/1230
Applies from 14 January 2027 ([Art. 54](https://eur-lex.europa.eu/eli/reg/2023/1230/oj/eng)). Its
strictest procedure covers safety components whose behaviour evolves by itself through machine
learning (Annex I, part A). ForgeSight is not part of a machine and has no safety function, and its
models do not learn while they run: they are fixed files, and a change is a new version
([ADR-0011](../decisions/ADR-0011-model-files-and-inference.md)).

## What this means for the design
These are kept whatever else changes, because the answers above rest on them:
- It only advises. No feature sends anything to equipment.
- "Not live equipment" is on every screen.
- Measured facts, model scores and generated text stay apart, and generated text is labelled.
- A person decides, and the audit log records who did what.
- What the models can and cannot do is written down with test results
  ([evaluation](../ml/evaluation-report.md), [investigations](../ml/investigation-report.md)).

## Not looked at
- Data protection (GDPR): real use would store employees' names, sign-ins and actions, and would
  need a legal basis, a retention period and an answer to who may read the audit log.
- Rules for railway vehicles, cyber security rules for products and operators, and national law.
- Art. 3 of the AI Act was read on an unofficial copy, and the machinery regulation in its original
  version of 2023; everything else on official pages.
