## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- Spawn-cwd guard: `assert-cwd.sh` answered READY on branch `bug/stack-skipped-check-hides-failure/CON-358`. HEAD `09e5ee74964de43e82cda4df0bd8309b8ecc07b6`; only the change dir is untracked.
- `prior-reports.sh`: `READY count=0`.
- Read ticket.md, proposal.md, design.md, tasks.md, the spec delta, the current spec requirement, `core/scripts/lib/ci-rollup.cjs` (`dropSuperseded`, `classify`, `judge`), `test/ci-rollup.test.js`, `docs/ticket-stacks.md`, the stack test stubs and the recorded shapes.
- Ticket rows under D1-D2: the newer run holds A only as skipped, so the older A failure is kept. All three `ci.requiredChecks` settings reach `failed.length` and FAIL (design reasoning traced through the code; not run, there is no implementation yet).
- "Nothing refused today can pass": the new kept list is the old one plus entries of kind failed, cancelled or running (entries, D5 and D6 additions), and `judge` returns before PASS on each of those kinds. A missing `run_attempt` adds a refusal only. The claim holds.
- D2 "a newer cancelled or running entry counts as having run": by induction on run id, such an entry is either kept or replaced by a still newer non-neutral entry of the same name; only success and neutral are dropped without proof. It cannot end in a pass through that chain.
- Run shape: a read-only live query of this repository's `actions/runs` returned `run_attempt` as a number beside `id`, `workflow_id`, `event`, `status`, `conclusion`. `ci-gate.sh:99` passes the raw answer through, so the field reaches the module.
- Task coverage: AC1 (D1-D4), AC2 and AC3 (1.1, 1.2, 2.1), AC4 (2.3). No work outside the rollup code, tests and docs.

### Stated selection criterion
"hide an older non-success only on proof that it was re-done; never accept anything that is refused today." (design.md, Goals)

### Verdict: CONFIRM

### Non-blocking notes
1. Provenance: design.md "Context" says the recorded output gives `run_attempt`. The recorded `runs-*.json` files do not contain it (they are projected). The field is real (live query above). Correct that sentence, and shape the fixtures on an answer that has the field.
2. Way out (design "Risks", D3; task 3.1): re-running a failed job in an OLDER run does not satisfy a REQUIRED check that the newer run skipped. D1 drops the success of a superseded run, so the refusal becomes "required check not reported yet" until a new head (or a newer run that really runs it). The docs must not promise that a re-run is always enough.
3. D4 "the normal case is still hidden" rests on probe workflows that have no light mode. In the CI shape of docs/ticket-stacks.md, a wait run cancelled by linking could leave CANCELLED test jobs that the lower PR's light run only skips; the lower PR would then be refused. This errs strict, so it does not block this design, but say it in the docs (the text near "A cancelled older `ci-complete`" and step 5 of the first-stack list) and do not claim it was tested.
4. The spec delta has no scenario for a missing or non-numeric `run_attempt` (refuses) or for an entry without a name (never hidden, never hides). Both are in the design and in task 1.1; adding them to the delta would pin them.
5. Residual, unchanged by this design: a run that concluded `failure` whose only visible checks are successes (a job that never produced a check) is not added by D6 once superseded, nor when newest (`seen`). It is outside this ticket's "older failed entry", but worth a line in the handoff or a follow-up.
6. "Same check" is name within workflow, event and head. Two PRs or bases sharing one head are not told apart. Stack members have one commit each, so I see no path in the stack flow.
