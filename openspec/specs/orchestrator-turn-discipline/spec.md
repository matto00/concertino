# orchestrator-turn-discipline Specification

## Purpose
Defines the orchestrator role's turn-boundary contract: it must never return control while a sub-agent it spawned is outstanding, why that is harmless at the top level but fatal when the orchestrator itself runs as a sub-agent, and where the role states and handles that constraint.

## Requirements

### Requirement: The orchestrator role states the top-level-vs-sub-agent turn distinction, explained rather than asserted
`core/roles/orchestrator.md`'s harness-resume guidance SHALL explain, not merely
assert, why the orchestrator must never return control while a sub-agent it
spawned is outstanding: a top-level `/concertino-deliver` session's own
process is not destroyed by a long-running blocking spawn/resume call — it
persists and resumes when that call returns — but if the orchestrator role
is itself dispatched as a sub-agent (a fleet driver, a queue runner, or
another orchestrator), returning control before that call resolves is fatal,
because a suspended sub-agent is never resumed by any external event and its
own children do not survive its turn ending either. This explanation SHALL
NOT state or imply that the top-level session "receives the sub-agent's
notification whenever it arrives" or otherwise describe an automatic wake
signal — the only way the top-level session's blocking call resolves is by
that same call returning, exactly as for a nested sub-agent; the difference
between the two cases is what happens to the *session* if it wrongly ends
its turn early, not how the result is delivered.

#### Scenario: A reader can explain why the rule exists, not just recite it
- **WHEN** a fresh model reads the "Harness resume model" section of the
  rendered orchestrator role
- **THEN** it can state, in its own words, both why a top-level session is
  not destroyed by waiting out a long blocking call and why the identical
  early return is fatal when the orchestrator is itself a sub-agent — not
  just recite "never end your turn" without the reasoning

#### Scenario: The explanation does not license an early return at the top level
- **WHEN** a reader checks whether the top-level-vs-sub-agent explanation
  could be read as permission to end the turn while a spawn/resume call is
  still outstanding, because the session "persists" either way
- **THEN** the text states plainly that "persists" describes the session
  surviving the wait, never a reason to end the turn before the call
  returns, and contains no language implying the result "arrives" via any
  channel other than that same call returning

### Requirement: The turn-discipline reminder is repeated at each spawn/resume point, not only in a preamble
`core/roles/orchestrator.md` SHALL restate a short, concrete form of the
turn-discipline rule immediately next to each instruction that spawns or
resumes a sub-agent — the Phase 1 skeptic design-gate spawn, the Phase 2
cycle-1 executor/evaluator spawns, the Phase 2 cycle-2+ executor/evaluator
resumes, and the final skeptic gate (including its executor resume on
REFUTE) — rather than relying solely on a single explanation stated once in
a preamble that a compacted session could strand.

#### Scenario: Each spawn instruction carries its own reminder
- **WHEN** a reader reaches any of the orchestrator role's spawn or resume
  instructions (skeptic design gate, cycle-1 executor/evaluator spawn,
  cycle-2+ resume, final skeptic gate)
- **THEN** that instruction itself states the orchestrator must wait for the
  spawned/resumed agent within its own turn before proceeding, without
  requiring the reader to still have the preamble in context

### Requirement: The role states an explicit fallback when the harness cannot wait inline
`core/roles/orchestrator.md` SHALL state what to do if the harness genuinely
cannot wait for a sub-agent inline: poll for the artefact the sub-agent was
told to produce (its evaluation report, a commit on the branch, a
skeptic-verdict file), or escalate — rather than leaving that case undefined.

#### Scenario: A harness without inline waiting still has a defined next step
- **WHEN** the orchestrator's harness cannot block on a spawned sub-agent
  inline
- **THEN** the role instructs it to poll for the sub-agent's expected
  artefact (or escalate) rather than returning control speculatively

### Requirement: The orchestrator role defines precisely when Phase 4 is genuinely complete
`core/roles/orchestrator.md` SHALL state a precise, three-part definition of
when the orchestrator's own work is "genuinely complete": (1)
`cleanup.sh --phase4` has run to completion (worktree removed, `run.end`
emitted as its side effect), (2) the ticket has been set to Done with a
closing comment posted, and (3) the hygiene check has been run and reported.
This definition SHALL be scoped narrowly enough that it cannot be read as
license to stop before any of Planning, Execution, Evaluation, or Delivery
have completed — the mirror-image hazard `orchestrator-turn-discipline`'s
existing "never end early" requirements already close off.

#### Scenario: A reader can state exactly which three conditions must all hold
- **WHEN** a fresh model reads the "genuinely complete" definition in the
  rendered orchestrator role
- **THEN** it can state all three required conditions (cleanup script run,
  ticket Done + closing comment, hygiene check reported) and explain that
  `run.end` alone (step 1's side effect) is not sufficient, since steps 2
  and 3 are still real, required work

#### Scenario: The definition does not license stopping early in an earlier phase
- **WHEN** a reader considers whether "genuinely complete" applies during
  Planning, Execution, Evaluation, or Delivery
- **THEN** the role states plainly that it does not — the rule applies only
  once all three Phase 4 conditions hold

### Requirement: The "waiting is free" statement does not contradict the never-end-your-turn rule
The **rendered** "Harness resume model" section SHALL NOT state or imply
that ending a turn while a spawn/resume call is outstanding is costless, or
that a sub-agent's result "will arrive" independent of that call returning
— "rendered" here meaning `core/roles/orchestrator.md`'s own text plus the
`{{block:harnessResume}}` template it interpolates for the Claude Code
harness. The section's existing accurate point — that a top-level session
is not destroyed by a long-running blocking call, unlike a nested sub-agent
session — SHALL be preserved, but reframed to describe session *persistence
across a blocking call*, never as permission to end the turn while that
call has not yet returned.

#### Scenario: The corrected text cannot be read as licensing an early return
- **WHEN** a reader reaches the "Harness resume model" section's discussion
  of why waiting is "free" at the top level
- **THEN** the text states this is a fact about the session persisting
  across the blocking call itself, not a reason to end the turn before that
  call returns, and does not use language implying an automatic arrival of
  the sub-agent's result

### Requirement: A closed enumeration of legitimate turn-ending conditions is stated beside the corrected contradiction, contrasted against an explicit waiting anti-pattern
`core/roles/orchestrator.md` SHALL state, beside the "waiting is free" text in "Harness resume model", a closed list of the only conditions under which the orchestrator may end its turn: (1) the run is genuinely finished (`DONE <pr>`); (2) a decision is needed (`ESCALATION <id>`), raised in the log with a stated question and recommendation; (3) the run cannot go on (`BLOCKED <reason>`). Each only with no spawned child outstanding and the state persisted. Beside the list it SHALL name ending a turn merely to report that a sub-agent is in progress as an anti-pattern that is none of the three.

#### Scenario: The enumeration and anti-pattern read as one contrast, next to the corrected text
- **WHEN** a reader reaches the "waiting is free" passage
- **THEN** the same passage states the three conditions and names the waiting anti-pattern beside them

#### Scenario: A status-report-only turn end is identifiable as the anti-pattern
- **WHEN** a reader considers ending a turn with only a status update
- **THEN** the role states this is never legitimate, and that the orchestrator must consume the call's return value or poll the sub-agent's artifact

### Requirement: The rendered role document contains no language implying an automatic completion notification
The **rendered** orchestrator role document SHALL NOT contain any language that can be read as implying a sub-agent completion notification arrives automatically, outside of the return value of the blocking spawn/resume call itself — "rendered" meaning `core/roles/orchestrator.md` **plus every `{{block:...}}` template it interpolates for the Claude Code
harness** (concretely: `harnessResume`, `ticketProvider`, `specScaffold`,
`specArtifacts`, `standaloneTicket`, `specArchive`,
`agentMergePermissionCheck`, `hygiene`, per `lib/cli/render.js`'s `block()`
function). This audit SHALL
check, across the source file and each interpolated block's text, at
minimum: `notif`, `report back`, `let me know`, `will send`, `wait
for it to`, the bare stem `wait`/`waiting`, `whenever it arrives`, `will
receive`, `costs nothing`, `free at the top level`, and `persists`. Any such
language found SHALL be corrected in place, without removing the document's
accurate mechanical explanations of why waiting is fatal for a nested
sub-agent (those explanations describe the *absence* of a wake signal, and
are not themselves implying-notification language).

#### Scenario: No sentence implies a notification will arrive unprompted
- **WHEN** the rendered orchestrator role document — source
  `core/roles/orchestrator.md` **plus its interpolated `{{block:...}}`
  templates' text** (per the enumeration above) — is read end-to-end, as it
  is actually assembled by `concertino sync`
- **THEN** no sentence, in either the source text or any interpolated
  block's text, states or implies that the orchestrator will be notified,
  alerted, or woken automatically when a spawned sub-agent completes, other
  than by the spawn/resume call itself returning

### Requirement: The turn-discipline demonstration is orchestrator-owned and produces recorded artifact observations
A delivery run implementing this capability SHALL require the orchestrator
itself — not the executor — to demonstrate establishing a spawned/resumed
sub-agent's terminal state from artifacts alone (report file path, `git log`
commit SHA on the worktree branch, `workflow-state.md`) at least once during
its own Execution/Evaluation loop, and to record the concrete observations
(file path, commit SHA, timestamp) in the run's delivery notes. Consuming a
call's return value alone SHALL NOT be treated as satisfying this
requirement, since every prior failing run also did that.

#### Scenario: The demonstration record contains concrete, checkable observations
- **WHEN** a reader checks whether a delivery run satisfies this
  capability's demonstration requirement
- **THEN** they find, in that run's own notes, a recorded file path, commit
  SHA, and timestamp establishing a sub-agent's terminal state independent
  of the call's return value — not merely a claim that polling was possible

### Requirement: Executor and evaluator reports state what was and was not verified for this capability
Any executor or evaluator report addressing this capability's change SHALL
contain an explicit, separately-headed "What was verified / what was not
verified" section, stating plainly what evidence was actually produced and
what, if anything, could not be demonstrated end-to-end. A report MAY NOT
present a doc diff alone as sufficient evidence that the turn-discipline
behavior is fixed.

#### Scenario: A report without the required section is incomplete
- **WHEN** an executor or evaluator report for this change omits the "What
  was verified / what was not verified" section
- **THEN** the report does not satisfy this requirement, and the final-gate
  skeptic SHALL treat this as a defect requiring REFUTE

### Requirement: A leftover suggestion is raised before cleanup
The role SHALL raise any leftover suggestion through the triage sub-procedure, as a stamped question, before `cleanup.sh` runs, at most once per run. A `fold-in` answer SHALL reopen Execution.

#### Scenario: A suggestion after the merge
- **WHEN** the orchestrator has a follow-up suggestion in Phase 4
- **THEN** it raises and settles it before cleanup removes the worktree

### Requirement: The run ends with one line
Once Phase 4 is complete the orchestrator SHALL log what the driver needs, end with `DONE <pr>` and do nothing more.

#### Scenario: Completion
- **WHEN** Phase 4 is complete
- **THEN** the final text is `DONE <pr>`

### Requirement: Returning a pointer is the one early return
The role SHALL allow ending a turn with artifacts incomplete only to return `ESCALATION <id>`, `DONE <pr>` or `BLOCKED <reason>`, with no spawned child outstanding and the state persisted.

#### Scenario: A child is outstanding
- **WHEN** a spawned agent has not returned
- **THEN** the orchestrator does not end its turn
