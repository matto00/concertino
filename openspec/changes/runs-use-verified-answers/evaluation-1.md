## Evaluation Report — EVAL_CYCLES=0 (evaluation-1.md)

Reviewed HEAD `3507ee37f746562a7ed53f1ea37922ebdc1192cb` against the merge base
`53434824706270cc9697c7861a38ac5c7a997ba3` (`main`, `origin`).

Gate: `npm test` through `run-gate.sh`, answered `REUSED`. The stored log
(`.concertino/runs/CON-342/gate-logs/test-1798723270561-1301580.log`) reads 221 of 221 files
passed, 0 failed, 0 not run, exit status 0, on this commit.

### Phase 1: Spec Review — FAIL

Issues:
- "Nothing waits" (ticket, design D8) does not hold for one `cleanup.sh --phase4` call in the role (request 2).
- The resume flow in design D6 has no end of life for the pending id (request 1).
- tasks.md 3.3 is unchecked and `changed-files.md` says the full suite was not run, though it passed at this HEAD (request 4).
- The ten helio escalations: `docs/form-answers.md` says how they are counted and nothing claims them. PASS.
- No `CONSTRAINTS` entries. No scope creep found. `openspec validate --strict` passes. Old commands are kept.

### Phase 2: Code Review — FAIL

Issues: requests 1 to 3, all in `core/roles/orchestrator.md`. The rendered copies under
`scripts/concertino/` differ from `core/scripts/` only by the sync header. I found no defect in
the event writer, the form hook or the log readers. One probe: a k=v key carrying quotes and
`answer_source=owner` is escaped into one odd key, not injected as a field.

### Phase 3: UI Review — N/A

No UI review is configured.

### Overall: FAIL

### Change Requests

1. [behaviour] `core/roles/orchestrator.md`, lines 1956-1980 and 2027: the role persists
   `PENDING_ESCALATION` on a raise and never says to clear it. No other line of the role mentions the
   field. Only `core/workflow-state.template.md` says "until its answer is acted on".
   How it fails: a spawned run raises `fold-in,standalone,discard` or an `extend-*` question, is
   resumed, acts on it and later returns `DONE <pr>`. The owner merges and the driver sends
   `RESUME <ticket>`. The state file still holds the id, so "On resume" runs `verify` on it, gets
   exit 0 again and acts a second time (a second ticket, or a second round granted). The "With no
   pending question ... merged means Phase 4" branch is never true.
   Fix: in the resume section say that once the answer has been acted on (and before anything else
   is returned) the role writes `PENDING_ESCALATION: null`, keeping it only while the question is
   still open (the two "count a return" rows). In the same edit, say that a pending record without an
   `id` (the shape from before this change) is raised again. Add a phrase for the clearing rule to
   `test/verified-flow-roles.test.js`.
2. [behaviour] `core/roles/orchestrator.md`, line 1873 (the closed stack's worktree):
   `scripts/concertino/cleanup.sh --phase4 <worktree> ...` lacks `CONCERTINO_CLEANUP_NO_ASK=1`.
   How it fails: with a dashboard attached and a base branch that cannot be fast-forwarded (dirty or
   diverged), `cleanup.sh` blocks on `escalation --await`, which this change forbids a run to do.
   Fix: prefix that call with `CONCERTINO_CLEANUP_NO_ASK=1`, and make the roles test require the
   prefix on every `cleanup.sh --phase4 ` call in the rendered orchestrator, not only the first one
   it finds.
3. [contract] `core/roles/orchestrator.md`, lines 2163-2166: the edit left a broken rule: "route any
   leftover suggestion was raised before cleanup — never in bare chat — so actually end your turn".
   How it fails: the shipped CON-48 rule still opens with the instruction to "route" a suggestion
   after genuine completion, which contradicts Phase 4 step 0 and step 4.
   Fix: "Once Phase 4's "genuinely complete" boundary holds (see the end of Phase 4 above), actually
   end your turn: any leftover suggestion was raised before cleanup, never in bare chat."
4. [record] `openspec/changes/runs-use-verified-answers/tasks.md` line 22: tick 3.3.
   `openspec/changes/runs-use-verified-answers/changed-files.md` line 49: replace "Not run: the full
   suite (tasks.md 3.3)." with "Full `npm test` at 3507ee37: 221 of 221 files passed (tasks.md 3.3)."
   Update the HEAD named there if a later run replaces it.

### Non-blocking Suggestions

- `adapters/claude-code/command.md`: after `BLOCKED <reason>` it says to wait for direction, then
  resume with `RESUME <ticket>` "and nothing else". The fleet-driver skill says to put what the lane
  must know into the PR or the ticket first. The same sentence would help here.
