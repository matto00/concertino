## Skeptic Report — design gate (round 2, skeptic-design-2.md)

Reviewed at HEAD 9d48f0be5b4ca67a0af49df30a3b175c9e058fc6 (the change directory is untracked; no code diff yet). I read the one prior report, skeptic-design-1.md, and checked each of its points against the current artifacts.

### What I verified (with evidence)
- Spawn-cwd guard: `assert-cwd.sh` printed `READY ... branch=task/verification-law-controls-consumers/CON-218`.
- Read ticket.md, proposal.md, design.md, tasks.md, the spec delta, the law, and `docs/verification-vacuity-2026-09.md`.
- `openspec validate add-probe-control-consumer-rules --strict`: "is valid", rc=0.
- Prior CR1 (sync invocation): design decision 7 and task 3.1 now say `node bin/concertino sync --config /home/matt/Development/concertino/concertino.config.json`. `bin/concertino` exists, its usage lists `--config` and `--out`, and `loadConfig` honours `--config` (lib/config.js). `resolveCore` renders from the target checkout's own core when it shares the git common dir. Fixed. I did not run sync.
- Prior CR2 (applicability): design decision 5 gives a condition for each of R1 to R4; spec requirement 1 states the same four conditions, including R3's "success status from a command line the role composed", and excludes routine declared-gate runs from R1 and R3. Fixed.
- Prior CR3 (evaluator "Tests meaningful"): design decision 6 and task 2.1 now name it; `core/roles/evaluator.md:145` is that item. Fixed.
- Prior non-blocking notes: R4 must be acted on (design 5, spec) and R2's expected-number comparison (design 5) are both incorporated.
- AC trace: AC1 is task 1.1, AC2 is task 1.2 and spec requirement 2, AC3 is task 2.1, AC4 is tasks 3.1 and 3.2 (consuming-repo sync excluded by the ticket).
- Coverage statement (design 4) against analysis section D: it claims no more than the source derives, and names the uncovered families.
- Role survey: `git grep` over `core/roles` for the law name, evidence and test-meaningfulness wording hits auditor, evaluator, executor and skeptic, not orchestrator.
- Task 1.1's control is real: the law already contains `CON-152` at line 42.

### Verdict: CONFIRM

### Non-blocking notes
- R3's "find a known-present instance" reads naturally for searches and counts. For the success-status case, the law text should say the equivalent plainly: show that the same command line reports a failure when given a known-bad input. That is what makes the pipe coverage claimed in design decision 4 true.
- R2's "read the count of what was examined" has no answer for a gate that prints no count (some linters and type checkers). One clause saying what to do then would keep the rule followable.
- The law frontmatter `applies_to` and the laws README row omit the auditor, which the new pointers bind to this law. Pre-existing; cheap to fix in the same edit if wanted.
- Avoid new `{{...}}` or angle-bracket placeholders in the law text (`test/scripts/lib/selftest-assert.js`).
