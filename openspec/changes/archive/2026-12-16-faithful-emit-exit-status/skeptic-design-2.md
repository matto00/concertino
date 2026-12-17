## Skeptic Report — design gate (round 2, skeptic-design-2.md)

Reviewed: HEAD 19ffbe1b76e7159d1739159fbe132368c145915c (origin/main base; the change artifacts are untracked in the worktree). Artifact sha256 prefixes at review time:
design.md 29514d9b…, proposal.md 1dbfca28…, tasks.md 5efa785a…, ticket.md ae154235…,
specs/delivery-stale-base-warning a9f1df0c…, specs/emit-write-status 51ca384f…,
specs/escalation-answer-cli b9d83326…, specs/ticket-id-path-safety cf50b296….

### What I verified (with evidence)

- Spawn-cwd guard: `assert-cwd.sh` printed `READY ambient=... branch=bug/emit-event-faithful-exit-status/CON-215`.
- Owner ruling: `.concertino/runs/CON-215/events.jsonl` line 2 is `escalation.answered answer=proceed-with-restated-scope answer_source=human escalation_id=CON-215-1797416199410-26444d`. ticket.md's restated ACs match it.
- `openspec validate faithful-emit-exit-status --type change` → "Change 'faithful-emit-exit-status' is valid", rc=0.

Round-1 change requests, checked against the code (not the prose):

- **CR1 (RECORDED leaking into script stdout): fixed in substance.** The callers table now says where the line would go. Decision 2a lists the 13 call sites. I checked each one against the code: assert-phase.sh 423/458/463, start-servers.sh 175/194/201, setup-worktree.sh 562/592, cleanup.sh 574/596/604/780. All are plain emits ending in `|| true` and none redirects stdout. cleanup.sh:560 (`--await` inside `$(...)`) is correctly left alone. A grep of core/scripts, lib, hooks, adapters, bin and skills finds no other caller in code. The other hits are comments, agent-run role text, or `report-cost.sh`/`answer.js`, which use `stdio:'ignore'`. Task 1.5 and task 2.6, C5, the new spec requirement, and the 3.1 mutations for one assert-phase site and one start-servers site are all present. One gap remains: see CR2 below.
- **CR2 (over-cap placement): fixed.** Decision 1 puts the over-cap status at the plain-write site only, and `write_line`/`append_raise` stay unchanged. I confirmed `write_escalation_raised` still falls back to `write_line escalation.raised` (emit-event.sh:762-764), and that W7 (`escalation-waiter-target.test.sh:159-174`) relies on it. Task 2.1's verify list now names that test. The plain path calls `write_line` in the main shell (line 687), not in a subshell, so a flag set inside `write_line` can be read there.
- **CR3 (specs made false): partly fixed.** The delivery-stale-base-warning MODIFIED delta keeps both scenarios of the base requirement and states the new reason. The ticket-id-path-safety delta keeps all three scenarios. But the design's claim that the grep "finds only that one" is wrong. See CR1 below.
- **CR4 (mutation coverage): fixed.** Task 3.1 now has mutations for the 60 s window, `verdict`/`gate` left out of the comparison, the over-cap exit, the `--await`/`--wait-only` early checks and the two redirects.
- Round-1 non-blocking notes: all handled. Residual under AC3 is in Risks. answer.js uses exit 3: `process.exit` in answer.js uses only 0, 1 and 2 today (lines 39, 119-136, 249-291). The uid skip is planned. The form of the `looks_like_ticket` line is kept. Old renders are covered in Decision 5.

Fresh attacks on the plan:

- Reader rule vs. real readers. The only verdict counters are `gate-verdicts.cjs` (`judge`: latest verdict after the last run.start, then an override by a later answer) and `metrics.js:258-271` (raw count over `r.events`, which are the raw events the reducer pushes at reducer.js:151). `fleet.js` and `drilldown.js` only display. `check-merge-readiness.sh:392` goes through `check-gate-verdicts.sh`. The design's list is complete.
- Fields of the duplicate rule. Every field except `t`/`session` must match. The emitter adds `head_sha_source` (seen in this run's own verdict line). It is the same on a retry, so it does not stop a real repeat from matching. The probe `judge.cjs` used the same key (everything but `t` and `session`).
- CON-311 scope. Linear CON-311's first bullet reads: "`concertino answer` prints "recorded" even if writing the log event failed. Check this against CON-215". So Decision 5 is a sanctioned caller fix, not scope drift.
- Role texts and orchestrator.md. No emit-event call is chained into `$(...)`, `&&` or a pipe whose result would change (grep of core/roles, adapters, skills). `command.md:83` and orchestrator.md:2012 treat `--wait-only` exit 1 as "keep waiting in chat", which is the safe direction for the new early-check exit. `core/scripts/README.md:33` is the only standing "always exits 0" text, and it is in Impact.
- **Base specs vs. this change.** I grepped `openspec/specs` with broader terms ("SHALL NOT fail", "fail the calling script", "exit status", "stdout" near emit/telemetry). The new hit is `openspec/specs/escalation-resolution-telemetry/spec.md:135` (CR1 below). `gate-telemetry/spec.md:78` ("SHALL NOT change any byte of ... stdout or stderr contract") is still met for stdout through Decision 2a. A new stderr line on a lost event does not touch the `FAIL <reason>` lines that its scenario pins, so I accept the design's reading (non-blocking note).
- Exact-output tests that capture stderr. Only `rendered-copy.test.sh:170/222` captures `2>&1` exactly, and it runs in a real repo where the emit succeeds. So the new stderr reason cannot break it in normal runs.

### Verdict: REFUTE

### Change Requests

1. **Decision 5 contradicts a base spec that gets no delta, and the design says no such spec exists.** `openspec/specs/escalation-resolution-telemetry/spec.md:133-135`, requirement "Adding these fields preserves every existing escalation contract", ends: "A telemetry failure while writing any of these fields SHALL NOT fail the calling script or change a delivery run's outcome." `concertino answer` is the script that writes `escalation.answered` with `escalation_id`/`resolution_channel`/`answer_source` (answer.js:141-145). Design Decision 5 and the escalation-answer-cli delta make that same failure exit **3**. Once this is archived, the two base specs will contradict each other. The design's "Specs this change makes false" says a grep "finds only that one". It searched only for "exits 0 in normal mode" / "always exits 0" / "never fail a delivery", which miss this wording. Required revision:
   - Add a MODIFIED delta for `escalation-resolution-telemetry` that exempts `concertino answer`'s reporting of a lost `escalation.answered` from that sentence. Keep the rest, including "change a delivery run's outcome", which still holds because the gate fails closed either way. Keep all four of the requirement's scenarios in the delta.
   - Correct the "Specs this change makes false" paragraph and list the broader grep terms used.
2. **Half of the new "procedure scripts' output is unchanged" requirement has no test and no mutation.** `specs/emit-write-status` binds four scripts, but its scenarios, task 1.5 and the 3.1 mutations cover only assert-phase.sh and start-servers.sh. The setup-worktree.sh (562, 592) and cleanup.sh (574, 596, 604, 780) redirects are new behaviour with no test. C2 requires a mutation for every new behaviour. The existing tests cannot catch a missed redirect: every `READY cleaned` check in `test/scripts/cleanup.test.sh` (220, 239, 254, 276, 298, 323, 349) is a substring `has`, and `instrumentation-digest.test.sh:104` throws setup-worktree's stdout away. So the executor could skip either script's redirects and every planned gate would still pass. Required revision:
   - Extend 1.5 with a cleanup.sh case: `run.end` is written, and stdout contains no `RECORDED` line and still ends in `READY cleaned worktree=...`.
   - Add a setup-worktree.sh case: `run.start` is written and stdout contains no `RECORDED` line.
   - Add a scenario for each to the spec.
   - In 3.1, add a mutation that removes the cleanup.sh:780 redirect and one that removes the setup-worktree.sh:562 redirect, each naming the test it turns red.

### Non-blocking notes

- The emit-write-status Purpose says "so a retried emit cannot change a count or a gate answer". Design Risks rightly limits that to the observed retry shape. Say the same in the Purpose so the spec does not claim more than the design.
- In the repeat requirement, "a verdict after a `run.start` ... SHALL never be treated as [a repeat]" reads as if it covers every verdict. Write "a verdict with a `run.start` between it and the earlier one".
- The rule matches against *any* earlier verdict within 60 s, not only the one just before it. So REFUTE r1, then CONFIRM r2, then a late re-emit of r1 within 60 s leaves CONFIRM r2 as the latest. That is defensible, because r1 is the older review, but the design should say it is intended and 1.3 should test it, so an implementer does not pick "nearest earlier verdict" instead.
- Task 1.5 is red only between 2.1 and 2.6, not against the unchanged scripts as C1 says. The task states this. Make sure `red.txt` labels that state so the evaluator does not read it as a C1 breach.
- gate-telemetry:78 also names "stderr contract". Decision 2a's argument (the reason line only appears on a path that was silent before, and never touches `FAIL` lines) is acceptable. Cite it there explicitly.
- After delivery, update CON-311's first bullet as covered by CON-215.
