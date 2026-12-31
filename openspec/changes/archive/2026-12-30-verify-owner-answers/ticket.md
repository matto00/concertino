# CON-339: `concertino verify`: agents and gates check that the owner really answered

## Description

Any agent or gate can check with one command that the owner gave an answer, and only such an answer clears a refused gate.

**Why:** Gates trust a label in the log today, and an agent's own answer can clear a refused final review. Agents also spend effort judging whether a relayed answer was real.

## Acceptance criteria

* `concertino verify <id>` returns the answer and a different exit status for: answered by the owner, ruled by the driver, still open, and a record that does not match.
* It compares the record with Claude Code's own transcript each time. A missing transcript, a missing escalation id or a changed format counts as no match.
* The merge and PR checks use the same code. They ignore `answer_source` and any saved result.
* Each gate has its own option: design, final and, new, the evaluator. An answer clears only the gate it was asked about, only at the commit it was about. Code added afterwards needs a review.
* An answer given among several questions in one form counts for its own question only.
* Tests show that a driver ruling, a hook-supplied answer, a timed-out form, a hand-written log line and a mismatched question each fail to clear a gate.
* A stack that was rebuilt after the owner's answer needs a new final review if its content changed, with a test for it.

## Must not

* Let an unclear case pass. Runs stop and ask instead.
* Claim to stop an agent that sets out to forge a record. The docs say what this proves and what it does not.

## Related acceptance criteria to check

CON-310: the gate clears only on a person's answer; the refusal says why and what to do; extending a gate by an agent's decision keeps working; old answers are handled in a stated way; the docs say what the source field proves.
CON-255: an owner's answer given after the latest evaluator FAIL clears the evaluator gate; a driver- or agent-sourced one does not; an answer given before the FAIL does not.
CON-284: a proceed inside a multi-part escalation counts for its own sub-question only; the log is read from the main checkout; tests cover single, multi-part and a different sub-question.

## Sources

Design: `docs/superpowers/specs/2026-12-28-verified-answers-design.md` ("Verify", "The driver's own rulings"). Transcript findings: `docs/superpowers/specs/2026-12-29-form-answer-findings.md`.
