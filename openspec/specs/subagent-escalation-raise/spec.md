# subagent-escalation-raise Specification

## Purpose
Defines the `ESCALATION`/`ESCALATION-RAISE` mid-flight raise procedure that lets executor, evaluator, skeptic, and auditor surface a genuine non-environmental decision to the orchestrator without proceeding on unilateral judgment, distinct from the environmental-only `BLOCKER` signal.

## Requirements

### Requirement: executor/evaluator/skeptic each document an `ESCALATION` raise procedure
`core/roles/executor.md`, `core/roles/evaluator.md`, and `core/roles/skeptic.md` SHALL each
document an `ESCALATION` raise procedure, distinct from `BLOCKER`, usable for any genuine
non-environmental decision the role cannot resolve within its own authority (a requirements
contradiction, an ambiguity the ticket/spec doesn't settle, a decision outside the role's
authority). `BLOCKER`'s existing environmental-only meaning SHALL be unchanged in each of these
files.

#### Scenario: Executor documents ESCALATION distinct from BLOCKER
- **WHEN** `core/roles/executor.md` is read
- **THEN** it documents an `ESCALATION` raise procedure separate from any `BLOCKER`/environmental
  handling, usable for a non-environmental decision the executor cannot resolve on its own

#### Scenario: Evaluator's ESCALATION does not touch BLOCKER's scope
- **WHEN** `core/roles/evaluator.md` is read
- **THEN** it retains language stating `BLOCKER` is for environmental failures only, and separately
  documents `ESCALATION` as a distinct, non-`BLOCKER` verdict for non-environmental decisions

#### Scenario: Skeptic's ESCALATION does not touch BLOCKER's scope
- **WHEN** `core/roles/skeptic.md` is read
- **THEN** it retains language stating `BLOCKER` is for environmental failures only, and separately
  documents `ESCALATION` as a distinct, non-`BLOCKER` verdict for non-environmental decisions

### Requirement: A raising sub-agent's turn ends by returning `ESCALATION`, not by blocking on a reply
The `ESCALATION` raise procedure SHALL instruct the raising sub-agent to end its own current turn
by returning a structured `ESCALATION` result (question/options/context) — the same mechanism by
which it already returns any other verdict — rather than waiting inline for a reply. It SHALL NOT
instruct the sub-agent to poll, sleep, or otherwise block waiting for an answer before returning.

#### Scenario: The raise procedure ends in a return, not a wait loop
- **WHEN** the `ESCALATION` raise procedure in any of `executor.md`/`evaluator.md`/`skeptic.md` is
  read
- **THEN** its terminal step is returning the structured `ESCALATION` result; no step instructs the
  agent to poll or wait inline for a human or orchestrator reply before returning

### Requirement: The orchestrator relays a sub-agent `ESCALATION`/`ESCALATION-RAISE` without deciding it
`core/roles/orchestrator.md` SHALL document that an `ESCALATION` verdict from executor/evaluator/skeptic, or an `ESCALATION-RAISE` verdict from auditor, is raised through the orchestrator's own raise procedure, tagging the event with `role=<raiser>`, and never deciding the substance of the question itself. Adapting it to the form's limits SHALL follow the role's fixed rules.

#### Scenario: A sub-agent ESCALATION reuses the existing raise procedure
- **WHEN** the role's handling of a sub-agent question is read
- **THEN** it refers to the same raise procedure as the orchestrator's own questions and tags the originating role

#### Scenario: The orchestrator never substitutes its own judgment
- **WHEN** the orchestrator receives such a verdict
- **THEN** its documented handling is to put the question to the owner, not to answer it itself

### Requirement: Sub-agents never call `emit-event.sh` or reason about TUI/topology state
The `ESCALATION` raise procedure in `executor.md`/`evaluator.md`/`skeptic.md`/`auditor.md` SHALL
NOT instruct the sub-agent to invoke `emit-event.sh` directly, or to make any decision based on
TUI presence or topology — that decision SHALL remain solely the orchestrator's, made in its one
existing procedure, so the behavior composes uniformly regardless of which role raised the
question and independent of whatever CON-126 (TUI detection, not built here) eventually decides.

#### Scenario: No sub-agent role doc references emit-event.sh for a raise
- **WHEN** the `ESCALATION` raise procedure in each of `executor.md`/`evaluator.md`/`skeptic.md`/
  `auditor.md` is read
- **THEN** none of them instructs the agent to call `scripts/concertino/emit-event.sh` as part of
  raising

### Requirement: Executor/evaluator are resumed warm after an `ESCALATION`; skeptic/auditor are re-spawned cold carrying the answer forward
The orchestrator SHALL, once a sub-agent `ESCALATION` (or, for the auditor, `ESCALATION-RAISE`) is
settled, resume the raising executor or evaluator warm, and SHALL spawn a skeptic or auditor fresh.
The input SHALL name the escalation id and not the answer, and the raiser SHALL read the answer with
`concertino verify <id>`.

#### Scenario: An escalating executor is resumed warm
- **GIVEN** an executor raised an `ESCALATION` and it is settled
- **WHEN** the orchestrator continues the executor's work
- **THEN** it resumes the same executor agent with the escalation id, rather than spawning a fresh one

#### Scenario: An escalating skeptic is re-spawned cold with the answer
- **GIVEN** a skeptic raised an `ESCALATION` and it is settled
- **WHEN** the orchestrator continues the gate
- **THEN** it spawns a fresh skeptic with the escalation id as an additional input

#### Scenario: An escalating auditor is re-spawned cold with the answer
- **GIVEN** an auditor raised `ESCALATION-RAISE` and it is settled
- **WHEN** the orchestrator continues the merge check
- **THEN** it spawns a fresh auditor with the escalation id, and this does not consume the auditor's
  "one attempt, no retry" circuit-breaker entry

### Requirement: `auditor`'s existing `ESCALATE` verdict is reconciled via a distinctly-named raise, not a bare `ESCALATION`
`core/roles/auditor.md` SHALL retain `ESCALATE`'s existing meaning (a completed check found a
real, unmergeable/unmet condition, returned after the auditor's one-shot pass) and SHALL
separately document a new `ESCALATION-RAISE` verdict — never a bare `ESCALATION` — usable only for
a genuine ambiguity encountered **before** the auditor can reach any of `MERGE`/`ESCALATE`/
`BLOCKER`. `ESCALATION-RAISE` is used instead of `ESCALATION` specifically for the auditor because
`ESCALATE`/`ESCALATION` are a one-token-apart pair in the same `Verdict:` slot, unsafe to rely on
for a value parsed from LLM-generated prose given the two route to materially different
orchestrator behavior. The two (`ESCALATE`, `ESCALATION-RAISE`) SHALL remain distinguishable in the
role doc and SHALL NOT be merged into one verdict.

#### Scenario: Auditor doc keeps ESCALATE and ESCALATION-RAISE distinct
- **WHEN** `core/roles/auditor.md` is read
- **THEN** it documents `ESCALATE` with its existing post-hoc-finding meaning unchanged, and
  separately documents `ESCALATION-RAISE` (not a bare `ESCALATION`) as a pre-verdict raise for a
  genuine ambiguity, with an explicit statement that the two are different signals

#### Scenario: The orchestrator's Signal Types table distinguishes ESCALATE from ESCALATION-RAISE
- **WHEN** `core/roles/orchestrator.md`'s Signal Types table is read
- **THEN** it lists `ESCALATE` (auditor, post-hoc finding) and `ESCALATION-RAISE` (auditor,
  pre-verdict raise) as separate rows with distinguishing text, alongside the plain `ESCALATION`
  row used by executor/evaluator/skeptic

### Requirement: `ESCALATION`/`ESCALATION-RAISE` is an ordinary verdict value — the "a verdict must always be emitted" rule is unweakened
`ESCALATION`/`ESCALATION-RAISE` SHALL be an ordinary verdict value, never a carve-out. Each role's "a verdict must always be emitted" rule (`evaluator.md`, `skeptic.md`, `auditor.md`) remains unweakened; the report is persisted and the verdict emitted like any other, with no new event kind or field. Separately, the orchestrator SHALL raise the question to the owner as `escalation.raised` tagged `role=<raiser>`.

#### Scenario: An ESCALATION verdict is emitted like any other verdict
- **WHEN** an evaluator raises `Overall: ESCALATION`
- **THEN** it writes and persists a report and emits `verdict=ESCALATION` like any other verdict

#### Scenario: BLOCKER and ESCALATION are distinguished only by verdict value
- **WHEN** one turn returns `BLOCKER` and another `ESCALATION`
- **THEN** their events differ only in the `verdict=` value

#### Scenario: The orchestrator's human-facing relay is additional, not a substitute
- **WHEN** the orchestrator receives such a verdict
- **THEN** it raises its own `escalation.raised` for the owner in addition to the emitted verdict

### Requirement: A sub-agent never proceeds on its own judgement instead of escalating
Each of `executor.md`/`evaluator.md`/`skeptic.md`/`auditor.md` SHALL state explicitly, as a
guardrail, that a genuine non-environmental decision the role cannot resolve within its own
authority must be raised via `ESCALATION`, never resolved by unilateral judgment or silently
absorbed into a report/verdict.

#### Scenario: Guardrail is present in each role doc
- **WHEN** each of the four role docs is read
- **THEN** it contains an explicit guardrail against proceeding on unilateral judgment in place of
  raising an `ESCALATION`
