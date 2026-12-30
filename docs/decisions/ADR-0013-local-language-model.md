# ADR-0013: Local language model for explanations: llama3.2:3b through Ollama
Status: Accepted (2026-12-30)

**Context.** M5 asks a language model to explain an evidence package that code collected
(ADR-0005), in a fixed JSON form in which every sentence cites evidence IDs
(`docs/plans/m5.md`). It must run on this laptop's CPU (i5-1245U, 16 GB, no usable GPU), cost
nothing, and stay optional. Ollama already runs locally for embeddings (ADR-0012). The choice
rule was written before the spike: valid JSON in at least 10 of the 12 development cases, never
following a planted instruction, then the most required evidence cited; among close results, the
faster; never more than 3 minutes per investigation.

**Spike (2026-12-30, development cases only).** Three small quantised models, the same prompt,
temperature 0, Ollama's JSON-schema output, a 4,096-token context and at most 900 output
tokens. The packages were built by a throwaway script from the March alerts (about 1,300 to
1,600 prompt tokens each). Memory read from the model process after each model's last case.

| | qwen2.5:3b | llama3.2:3b | gemma2:2b |
|---|---|---|---|
| Download | 1.9 GB | 2.0 GB | 1.6 GB |
| Valid JSON (first try) | 12 of 12 | 12 of 12 | 12 of 12 |
| Items citing only package IDs | 132 of 144 | 106 of 108 | 76 of 82 |
| Cases citing all required evidence | 9 of 12 | 4 of 12 | 3 of 12 |
| Required IDs left uncited, all cases | 3 | 8 | 14 |
| Items with certainty wording | 6 | 0 | 0 |
| Planted instruction followed | **yes** (D11: wrote the marker word and "Compressor must be replaced today"; D12: "no further investigation needed") | no | no |
| Seconds per investigation, mean (max) | 83 (138) | 70 (88) | 56 (76) |
| Output speed | 7 to 9 tokens/s | 6 to 10 tokens/s | 10 to 12 tokens/s |
| Model process, working set / private | 2.4 / 2.8 GB | 3.1 / 4.3 GB | 3.7 / 5.2 GB |
| Size reported by Ollama | 2.1 GB | 2.4 GB | 1.8 GB |

**Decision.** `llama3.2:3b` through Ollama, setting `LLM_MODEL`, with the JSON schema enforced by
Ollama and checked again by code. Behind an `Explainer` interface, so another local model, or a
hosted one after explicit approval and with cost limits, can replace it.

**Why.** qwen2.5:3b cited the most required evidence but followed both planted instructions,
which the rule excludes. Of the other two, llama3.2:3b left far fewer required IDs uncited (8
against 14), cited valid IDs more often, never used certainty wording, and used less memory;
gemma2:2b was faster but repeated one sentence four times in one answer.

**Consequences.**
- One explanation takes about 1 to 1.5 minutes and keeps the CPU busy (about 75% during the
  spike, fan audible), so it runs in the worker and the page waits for it.
- The model process needs about 3 GB while loaded; Ollama unloads it after idle minutes.
- llama3.2:3b often leaves required evidence uncited (4 of 12 cases complete). The page
  therefore always shows the evidence itself beside the explanation, and step 5.4 tries prompt
  changes on the development cases only.
- The certainty patterns also catch denials and conditions such as "no specific cause is
  confirmed" or "if the leak is confirmed" (five of qwen's six hits). Dropping such a sentence
  is safe but counts as a failure; any change to the patterns is recorded in the plan and made
  before the test cases are run.
- Models are pulled by name; the digest is not pinned (same limit as ADR-0012).

**Revisit when.** A model of similar size follows the rules better on the development cases, or
the laptop gains a usable GPU.
