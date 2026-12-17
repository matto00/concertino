## Context

See proposal.md (Why) and ticket.md (the refuted diagnosis and the owner's ruling). Evidence for every number below: `.concertino/runs/CON-215/evidence/premise-validation.md` and `probes/`, in the main checkout.

The current code is main 19ffbe1, which includes CON-216 (#157) and CON-309 (#158). The early exits this change touches all sit before the `--await` kill handler is installed, so the CON-309 window (`trap on_kill TERM INT` just before `write_escalation_raised`) is not moved. `test/scripts/escalation-kill-window.test.sh` must stay green.

Silent paths in normal mode today, all exit 0:

| Path | Where | Written? |
|---|---|---|
| no kind | `[ -z "$KIND" ] && exit 0` | no |
| no main checkout | `ROOT="$(main_checkout)" \|\| exit 0` | no |
| missing or malformed ticket, including one not ending in a digit | `looks_like_ticket` block | no (stderr only for `run.end`) |
| run folder cannot be created | `mkdir -p "$RUN_DIR" \|\| exit 0` | no |
| append fails (full disk, read-only log) | `write_line "$KIND" \|\| true; exit 0` | no |
| over 4000 bytes | `write_line` swaps fields for `truncated:true` | a marker only; verdict, gate, ref, head_sha are lost |

## Callers checked (criterion 1 is conditional on this)

| Caller | How it calls | Effect of a non-zero exit | Where a RECORDED line would go today |
|---|---|---|---|
| assert-phase.sh (`set -e`) | `looks_like_ticket && emit ... \|\| true` (lines 423, 458, 463) | none | **into its own stdout, before `PASS <phase>`**: must be redirected (Decision 2a) |
| cleanup.sh (`set -e`) | gate.warning / run.end with `\|\| true` (574, 596, 604, 780); `--await` inside `$( ... \|\| true)` (560) | none | **into its own stdout, before `READY cleaned`**: must be redirected; the `--await` capture is unchanged |
| setup-worktree.sh (`set -e`) | run.start and schema.change with `\|\| true` (562, 592) | none | **into its own stdout, among the `READY` lines**: must be redirected |
| start-servers.sh (`set -e`) | `[[ ticket ]] && emit ... \|\| true` (175, 194, 201) | none | **into its own stdout, before `READY <label>`**: must be redirected |
| report-cost.sh | `execFileSync(..., {stdio:'ignore'})` in try/catch | none | no |
| lib/cli/answer.js | `spawnSync(..., {stdio:'ignore'})`, status ignored | none today; this change makes it check (Decision 5) | no |
| adapters/claude-code/command.md:83 | `--wait-only` loop run by an agent | exit 1 means "fall back to chat", the safe direction | answer only, unchanged |
| tests: answer-fixture.js, answer.test.js | `--raise-only` via execFileSync, which throws on non-zero | only for fixtures that pass a bad ticket; the executor checks each | `--raise-only` stdout stays empty |
| role texts (evaluator, skeptic, auditor, orchestrator) | an agent runs the command | the agent sees the failure, which is the point | the agent sees the confirmation, which is the point |

No caller would abort a delivery because of the new status. The first draft of this table checked only whether callers *read* the emitter's stdout. None does, but the four `set -e` scripts do not redirect it either, so a confirmation would have landed in their own machine-read output (design-gate round 1, item 1). Every other `emit-event` match under core/scripts is a comment or a copy of `main_checkout`.

## Goals / Non-Goals

**Goals:** on the plain event write, the exit status and stdout say exactly whether the given event is in the log. Readers that count verdicts or judge gates are unaffected by an immediate identical repeat.

**Non-Goals:**
- Changing `--await`/`--wait-only`'s stdout (the answer) or their 0/1/2 meaning once a question is raised.
- Changing the internal writes of `escalation.answered`/`.timeout`/`.malformed`/`.answer_discarded` during a poll. Their loss is still not reflected in the exit status, because the exit status there reports the question's outcome and a caller acting on it must not lose a real answer. Stated as an exception; a stderr line is out of scope.
- Rewriting any historical event (criterion 4).
- Making the emitter idempotent (Decision 3 says why).

## Decisions

### 1. Not written means non-zero, with one reason on stderr

Every row of the table above exits 1 and prints one line, `emit-event.sh: <kind> NOT written: <reason>`, on stderr. Exit 1 is the code every existing refusal already uses. A separate code for "I/O failed" versus "refused" was considered and rejected: no caller distinguishes them, and the stderr reason does. For `run.end` the existing two-line CON-64 warning stays; its exit becomes 1.

Over the cap: the `truncated:true` marker is still written, as it is today, so a reader still sees that something was attempted. But the call exits 1 with `... written WITHOUT its fields (over 4000 bytes)`. A caller that retries gets the same result, so the message must tell it to shorten the fields.

The over-cap status is decided **at the plain-write site only** (today's `write_line "$KIND" || true; exit 0`, line 687), for example by having `write_line` record that it substituted the marker, and the plain path reading that record. `write_line`'s own return value and `append_raise` stay exactly as they are. Reason: `write_escalation_raised` falls back to `write_line escalation.raised` for an oversized raise with no context (lines 761-764). CON-216 counts that cut raise line as a successful raise with no id (`test/scripts/escalation-waiter-target.test.sh` W7, lines 159-173). If `write_line` itself returned non-zero on over-cap, `--await`/`--raise-only` would exit 1 there and break both that contract and this design's "escalation modes keep their exit contracts".

In the escalation modes the same early checks (no kind, no main checkout, bad ticket, run folder) now exit 1 instead of 0. Before this change, `--await` with a malformed ticket returned 0 and an empty stdout, which a caller reads as an empty answer, and `--wait-only` returned 0, which means "resolved". Exit 1 means "fall back to chat" for `--await` and "stop polling" for `--wait-only`, and the stderr line names the cause. This is the safe direction for both.

The CON-171 auditor-lease release keeps its place and still runs before any refusal.

### 2. A successful plain write prints one confirmation line

After the append succeeds, the plain path prints `RECORDED kind=<kind> ticket=<TICKET> t=<t>` on stdout and exits 0. `t` is the event's own timestamp, so the line identifies the exact event without counting lines (which would race with other writers).

`--raise-only` does not print it. Its stdout is documented and tested as empty (`escalation-raise-wait.test.sh`), its exit status is already faithful (1 when the raise was not written), and the orchestrator text tells callers not to read it. `--await`/`--wait-only` stdout carries the answer and is unchanged.

### 2a. Procedure scripts keep their stdout byte-identical

Every script call site of a plain emit redirects the emitter's stdout to `/dev/null`: assert-phase.sh 423, 458, 463; start-servers.sh 175, 194, 201; setup-worktree.sh 562, 592; cleanup.sh 574, 596, 604, 780. They already ignore the status (`|| true`). The emitter's stderr is not redirected, so a lost event's reason still reaches the script's stderr. That is new information on a path that today prints nothing; it never touches the `PASS`/`READY`/`FAIL` lines. This keeps `openspec/specs/gate-telemetry/spec.md`'s requirement "Existing stdout and telemetry-safety contracts are preserved" true as written. That requirement is cited as a constraint here, not changed. `report-cost.sh` and `answer.js` already pass `stdio: 'ignore'`. The `--await` call in cleanup.sh:560 is not changed, because its stdout is the answer.

Rejected alternative: printing the confirmation on stderr. Scripts and tests read stderr as their `FAIL`/`note:` channel, and the agents' role texts expect the outcome on stdout, the way `persist-evidence.sh` prints `READY ref=`.

### 3. Retry safety lives in readers, not in an idempotent emitter

Criterion 3 asks for one of the two. We chose readers, for three reasons:
- An idempotent emitter has to decide that an event is "the same" before writing. Two genuine reviews can share gate, verdict and head_sha, and a repeated `phase.enter` or `escalation.raised` can be legitimate. A wrong call there loses an event, which is the failure this ticket exists to stop.
- Readers keep the raw evidence. The log stays append-only, and every repeat stays visible to anyone auditing it (criterion 4).
- A reader can take into account what came after the event. Example: a REFUTE, then the owner's override, then a late retry of that REFUTE. Today this flips the final gate from override back to fail.

**Rule** (in one place: new `core/scripts/lib/verdict-repeats.cjs`): a `verdict` event is a repeat when an earlier `verdict` event meets all of these:
- every field other than `t` and `session` is identical,
- it has a non-empty `ref`,
- no `run.start` comes between them,
- it was written no more than 60 000 ms earlier.

A repeat is ignored, never deleted. The earlier verdict may be any verdict in the window, not only the one just before. So REFUTE r1, CONFIRM r2, then a late re-emit of r1 leaves CONFIRM r2 as the latest. This is intended: the re-emit is the older review, so it must not supersede the newer one. Task 1.3 tests it, so an implementer cannot pick "nearest earlier verdict" instead.

- `ref` is the main safeguard: each review writes a new report (`next-report-number.sh`, persisted `--no-clobber`), so two genuine reviews never share a ref. A verdict without a ref is never treated as a repeat, because nothing proves it is the same review.
- The window is a second safeguard and matches the ruling's "immediate". Observed retries are 2.7 to 12 s apart; CON-88's re-persisted pairs are 28 to 30 s apart. Re-emits across runs (CON-71, about an hour apart, with a `run.start` in between) are excluded on purpose: they belong to a new run, and dropping them would change that run's gate answer.

**Readers that use it:**
- `gate-verdicts.cjs` (and so `check-gate-verdicts.sh`, assert-phase delivery, check-pr-mergeable, check-merge-readiness).
- The fleet verdict rates in `lib/ui/screens/fleet/metrics.js`. Both count or order verdicts.

**Readers that do not use it, on purpose:** the drilldown timeline, `concertino fleet`'s timeline and the reducer's `lastVerdict`. They show the raw record. For an immediate retry of the latest verdict that changes nothing. In the rare r1, r2, r1-again case the dashboard's `lastVerdict` shows the re-emitted r1 (and a re-emitted older BLOCKER would show the run as `needs-you`) while the gate counts r2. That is display only: no gate reads the reducer. It is accepted and stated here rather than widening this change into the reducer.

### 4. Role texts: run the emit on its own, and read what it says

The likely trigger of the recorded duplicates is a command chained after the emit that failed (CON-192's lane: "exit 1 reported by the outer wrapper"). The probe showed that reading the log by a relative path from a worktree fails for exactly this reason. The evaluator, skeptic and auditor emission blocks therefore say:
- run the emit as its own command;
- `RECORDED ...` means the event is in the log, so never run that emit again;
- a non-zero exit means it is not in the log: read the reason and fix it before emitting again;
- the log is in the main checkout, never in the worktree.

orchestrator.md's "Dashboard telemetry" and `core/scripts/README.md` state the new contract. Role texts and the script header are text only; the change is enforced by the tests in tasks.md.

### 5. `concertino answer` checks the status it now gets (CON-311)

`recordAnswered` returns the emit's status. On non-zero, the command prints that the answer is stored but `escalation.answered` was NOT logged, includes the emitter's reason, and exits **3**. Exit 1 already means "nothing was recorded" (`refuse()`) and 2 means "already answered". The executor confirms 3 is unused. It no longer prints "recorded" or "answered".

Recovery is stated in the message. Re-running `concertino answer` gives "already answered" (exit 2) and still writes no event, so the gate fails closed (an override with no `escalation.answered` does not count). The person who answered must restore the log's writability and tell the driver, who records the answer by hand. This is rare, it fails safe, and an automated re-log is out of scope.

Against an old render that still exits 0 on a lost write (consuming repos before sync, and the `test/scripts/fixtures/old-emit-event` fixture), answer.js still says "recorded". It can only report what the emitter tells it. This is the only change to answer.js; the target-picking logic from CON-216 is untouched.

### 6. Consuming repos and `schema.change`

There is no new emission code. The planning draft claimed that a consuming repo's next lane setup would record this change as a `schema.change` event. The executor found that false (`evidence/consuming-repo.txt`):
- `concertino sync` rewrites the baseline manifest from the new scripts (`lib/cli/emit.js` 386-398, 464-466).
- After a normal sync, the baseline and the live scripts match, so no `schema.change` is emitted. That event fires only for a local patch to a rendered script (`setup-worktree.sh` 571-598).
- What a consuming repo does see is a new `instrumentation_digest` on its next `run.start`, because the changed `.sh` files are hashed.
- The `.cjs` files (`verdict-repeats.cjs`, `gate-verdicts.cjs`) are not hashed, so their change alone would move no digest. Here the `.sh` changes move it anyway.

No change to that mechanism is in scope. The gap that `.cjs` files are unhashed is reported as a follow-up candidate.

## Risks / Trade-offs

- [A consuming repo has a caller we cannot see that runs emit-event.sh under `set -e` without `\|\| true`] → it would now stop on a lost event instead of continuing silently. This is the owner's ruling. The README and the header name the change, and after a sync the consuming repo's next `run.start` carries a new `instrumentation_digest` (no `schema.change` is emitted; see Decision 6).
- [Residual under criterion 3] A retried verdict with no `ref`, or a retry more than 60 s after the original, is still counted. It can still flip the REFUTE, override, late-retry order. So the claim is not "a retry cannot change an answer". It is that the observed retry shape (same ref, 2.7 to 30 s apart) cannot, and that the emitter's truthful status and RECORDED line remove the reason to retry at all.
- [Tests run as root] The read-only-log and `/dev/full` cases cannot fail under root. Those tests print the uid and skip with a message when it is 0.
- [The 60 s window ignores a genuine second review] → impossible while refs are unique per review. A repeat must share its ref, and a ref-less verdict is never treated as a repeat.
- [A test fixture relied on exit 0 for a bad ticket] → the executor updates each such assertion to the new contract. The red-first transcript shows them failing before the fix.
- [Printing on stdout breaks a caller that reads it] → none found (see the callers table). `--raise-only`, `--await` and `--wait-only` stdout are unchanged.

## Specs this change makes false

`delivery-stale-base-warning` gives "`emit-event.sh` already exits 0 in normal mode" as its reason. Its rule ("a failure to emit it SHALL NOT affect the gate's exit code") still holds, through `|| true`, but the reason becomes false, so it gets a MODIFIED delta. A first grep ("exits 0 in normal mode" / "always exits 0" / "never fail a delivery") found only that one. That was too narrow (design-gate round 2). The second grep, for `telemetry failure`, `SHALL NOT fail`, `never fail`, `exits? 0`, `exits zero`, `silent drop` and `no-op` across `openspec/specs/*/spec.md` limited to emit/telemetry/event/answer/ticket lines, finds three more:
- `escalation-resolution-telemetry` ("A telemetry failure while writing any of these fields SHALL NOT fail the calling script", and "its exit codes") is contradicted by Decision 5's exit 3 and by the early-check exits, so it gets a MODIFIED delta. That delta carves out `concertino answer` and limits "exit codes" to after the raise, and keeps all four scenarios.
- `ticket-id-path-safety`'s second requirement (case canonicalisation) has a scenario that relies on the "silent drop", so it is added to that capability's delta.
- `gate-telemetry`'s "telemetry failure never propagates" scenario still holds through `|| true`, and its "stderr contract" clause holds because the emitter's reason line appears only on a path that printed nothing before and never touches a `FAIL` line. Both are cited here as constraints, not changed.

The remaining hits (emit-role-validation, verdict-category, verdict-authorship, ticket-provenance: "exits zero" on a written event) stay true. `cleanup-failure-visibility` mentions a prior "always exits 0" about cleanup.sh itself, not the emitter. `ticket-id-path-safety` is changed by its own delta.

`test/scripts/ticket-pattern.test.sh:36` extracts the ticket regex from `emit-event.sh` by the shape of the `looks_like_ticket` line. That line keeps its form.

## Gate-Chain Implications Checklist

Not applicable: nothing under `.husky/**` or invoked by a pre-commit hook is changed.
