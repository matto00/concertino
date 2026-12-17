## Skeptic Report — design gate (round 3, skeptic-design-3.md)

Reviewed HEAD 19ffbe1b76e7159d1739159fbe132368c145915c (origin/main; the change artifacts are untracked in the worktree). Artifact sha256 prefixes at review time:
design.md 98889ec191bc, proposal.md 8474cc5c5ba0, tasks.md 5f14445f0829, ticket.md ae15423543cd,
specs/delivery-stale-base-warning a9f1df0cdc36, specs/emit-write-status 4cf643e1fcb7,
specs/escalation-answer-cli b9d8332698f5, specs/escalation-resolution-telemetry 3ade6a6a975d,
specs/ticket-id-path-safety 6932266932e9.

### What I verified (with evidence)

- Spawn-cwd guard: `assert-cwd.sh` printed `READY ambient=... branch=bug/emit-event-faithful-exit-status/CON-215`.
- `openspec validate faithful-emit-exit-status --type change` printed "Change 'faithful-emit-exit-status' is valid", rc=0.
- Owner ruling: `.concertino/runs/CON-215/events.jsonl` line 2 is `escalation.answered answer=proceed-with-restated-scope answer_source=human`, matching the escalation id named in ticket.md. Its question names the restated scope as three items (lost events exit non-zero, a written event prints a confirmation, readers ignore an immediate identical repeat). ticket.md's ACs match that scope.

Round-2 change requests, checked against the files:

- **CR1 (escalation-resolution-telemetry contradiction): fixed.** `specs/escalation-resolution-telemetry/spec.md` is a MODIFIED delta. Its header matches base requirement `openspec/specs/escalation-resolution-telemetry/spec.md:133` exactly. It keeps all four base scenarios word for word. It narrows "its exit codes" to "once an escalation has been raised" and carves out `concertino answer` as the only exception to "SHALL NOT fail any calling script". It keeps "SHALL NOT change a delivery run's outcome". design.md "Specs this change makes false" now lists the broader grep terms and its three extra hits.
- **CR2 (cleanup.sh and setup-worktree.sh redirects untested): fixed.** Task 1.5 adds a `cleanup.sh --phase4` case and a `setup-worktree.sh` case. emit-write-status has a scenario for each. Task 3.1 has mutations that remove the cleanup.sh:780 and setup-worktree.sh:562 redirects. I re-derived the call-site list: `grep emit-event core/scripts` (comments excluded) gives exactly the 13 plain sites in Decision 2a, plus cleanup.sh:560 (`--await` inside `$(... || true)`, correctly unchanged) and report-cost.sh. report-cost.sh uses `execFileSync(..., {stdio:"ignore"})` inside try/catch and writes its cursor before the emit, so a new non-zero exit neither changes its output nor causes a re-emit.
- **Added ticket-id-path-safety case-canonicalisation delta: correct.** Base `ticket-id-path-safety/spec.md:64` has five scenarios. The delta keeps all five, and only the last one changes, from silent drop to "nothing written, a reason on stderr, a non-zero exit". The first requirement's delta keeps its three scenarios, each moved to the non-zero contract.
- Round-2 non-blocking notes: all handled. The Purpose is limited to "a retry of the observed shape". The repeat requirement says "a verdict with a `run.start` between it and the earlier one". The r1/r2/r1 case is stated as intended (Decision 3) and tested (1.3 and a spec scenario). The intermediate-red label is in 1.5. gate-telemetry's stderr clause is cited as a constraint in design.md. Updating CON-311 is task 3.6.

New attacks on the plan:

- **Code claims match the code.** Silent `exit 0` paths are at emit-event.sh:96 (no kind), :199 (main checkout), :450-455 (ticket, including the CON-64 run.end warning), :618 (mkdir), and :687-689 (`write_line ... || true; exit 0`). The over-cap rebuild is in `write_line` (:674-684), and the plain path calls it in the main shell, so a flag set there can be read at :688. The CON-171 lease release (:480) comes after the ticket check and before every refusal, which matches Decision 1's "keeps its place". The cited test lines are real: emit-event.test.sh:212 (missing ticket no-op), :525 (`exit 0 on traversal-shaped ticket`) and :597 (`exit 0 even for malformed run.end`).
- **Over-cap and escalation contracts.** Because the over-cap status is decided only at the plain write, `write_escalation_raised`'s fallback (:763-764) and CON-216's W7 contract are untouched. Task 2.1 names the three escalation suites and ticket-pattern.test.sh as regression gates.
- **Callers outside core/scripts.** `grep emit-event` over hooks, adapters, bin and lib finds only `adapters/claude-code/command.md:83` (`--wait-only`, where exit 1 means fall back to chat, the safe direction) and `lib/cli/answer.js` (Decision 5). The rest are comments. Role texts in core/roles never chain an emit into `&&`, `||`, `$()` or a pipe beyond the `cd "$WORKTREE_PATH" &&` prefix, so a new non-zero exit cannot skip a later step.
- **Readers that count verdicts.** The only readers that count or judge are `gate-verdicts.cjs` (`judge` takes the latest verdict after the last run.start, then checks for a later override) and `metrics.js:258-271` (raw count over `r.events`). Both are in Decision 3. `hooks/fleet-pane/render.tsx` only colours timeline rows. The `verdict-repeats.cjs` location is sound: lib/cli already requires `core/scripts/lib/*.cjs` (follow-up.js:12, report-parked.js:23), and `core/` is in package.json `files`. `writeRenderManifest` (lib/cli/emit.js:416) lists every rendered path, so a lane gets the new lib file once it is rendered, and task 2.4 checks this.
- **AC trace.** AC1: Decision 1, tasks 1.1 and 2.1, callers table. AC2: Decision 2, tasks 1.2 and 2.1. AC3: Decision 3, tasks 1.3 and 2.2. "Never merged" rests on unique refs, and ref-less verdicts never count as repeats. AC4: readers only, plus task 3.2's hash check. AC5: Decision 1 and the ticket-id-path-safety delta. Each AC has a red test (C1) and a mutation (C2).

### Verdict: CONFIRM

The plan is concrete. Its claims match the code, every AC is traced to a task with a red test and a mutation, and the base specs this change would make false all have deltas. Neither round-2 defect is still present.

### Non-blocking notes

1. Design Decision 3 says that for the reducer's `lastVerdict` "a repeat changes nothing there". That is false for the r1/r2/r1 case the design itself calls intended. `lib/ui/reducer.js:292` sets `lastVerdict` to the re-emitted REFUTE r1, so the dashboard shows REFUTE while `gate-verdicts.cjs` counts CONFIRM r2. A re-emitted older BLOCKER would also flip the run status to `needs-you` (reducer.js:416). This affects display only, not any gate. Either correct the sentence or have the reducer use the helper too.
2. AC2 says "a successful write prints one confirmation line", and AC1 says "a lost event exits non-zero". The design limits the confirmation to the plain write (not `--raise-only`) and leaves out the writes inside the `--await` poll. The reasons are good: the stdout contract is documented and tested, and the exit status there reports the question's outcome. But ticket.md does not say so. Add one sentence to ticket.md (or a "Scope of AC1/AC2" line in design) so the final gate does not argue it again.
3. Task 3.2 and the "Recorded history is unchanged" scenario are close to tautological if the repeats being removed are found by the same helper under test. Find them independently, for example with `evidence/probes/judge.cjs` from premise validation, so the replay is a real cross-check.
4. Task 3.1 says "Each must turn a named test red." twice.
