## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md`, `specs/next-action/spec.md`, `workflow-state.md`.
- `prior-reports.sh` answered `READY count=0`; `verdict-findings.cjs round` answered `ROUND 1`.
- Read `lib/next/{decide,facts,done,safe,planning,verdicts,answers,replay}.js`, the Setup, Phase 1, design-ticket,
  Building, Triage, "How to raise one" and Phase 4 sections of `core/roles/orchestrator.md`,
  `core/scripts/assert-phase.sh` (setup), `setup-worktree.sh`, `check-constraints-carryover.sh`,
  `lib/gate-verdicts.cjs`, `lib/verdict-findings.cjs` (`recordProblem`, `checkSince`), `workflow-state.template.md`.
- No code was run against a change: nothing is implemented yet.

### Stated selection criterion
none stated

The artifacts give a motivation ("so a fresh orchestrator continues from the record") and cite rollout step 3 of the
approved design reference, but no axis for choosing between approaches to setup and planning.

### Verdict: REFUTE

### Change Requests

1. [behaviour] Deleting "Setup" removes the only thing that creates `workflow-state.md`, and the design gives that
   job to nothing else. Setup step 7 is the only initial write (`AGENT_MERGE`, `REVIEW_BASE_BRANCH`,
   `REVIEW_BASE_REMOTE`, `TICKET_TYPE`, `DESIGN_QUESTIONS`, `SPEED`, `MODELS`, the constraint fields). Design
   decision 6 still keeps constraint reviews, which append to that file, and leaves Delivery and later unchanged,
   which read it. How it fails: a run that follows the new prompt reaches Delivery step 0, where
   `check-constraints-carryover.sh` exits 2 with `MISSING .../workflow-state.md` (line 39 and the check after it);
   `AGENT_MERGE` and the review base coordinates are recorded nowhere. The same applies to values the deleted text
   resolves from rendered config: the "This project" list (ticket provider, tool check, openspec commands, canonical
   standards, design-ticket label) omits the branch naming rule, the agent-merge default, the base branch and remote,
   and the follow-up dispatch block, and procedures are stated to need no rendering. Required: say who writes the
   state file, with which fields and at which step (or move each reader), and list every rendered value the deleted
   sections carried and where it goes.

2. [behaviour] "Ask `next`" does not re-run the design gate for a fold-in. The triage sub-procedure re-runs the design
   gate on the revised plan "same procedure as Phase 1 step 5" (orchestrator.md, fold-in step 4). At the Phase 3 call
   site the design gate is already `ok` and an executor has run since the design verdict, so by design decision 4
   planning does not apply, and decide never names a design skeptic. How it fails: answer `fold-in` during Delivery,
   revise the plan, ask `next`: the answer is building or "delivery not covered", and the added scope is built with
   no design review. "A plan changed after a design CONFIRM with no list is not re-reviewed (as today)" is not true
   of this path: today the prompt requires the review. Required: either keep an explicit design-gate spawn procedure
   for the fold-in call site (with its refusal handling, which the deleted step 5 held), or give `next` a rule and a
   record that make it answer a design review there. Add a test.

3. [behaviour] The design-ticket path is not stop-safe and loses state. (a) "With no orchestrator question since
   `run.start`, `write design-questions`" treats any orchestrator question as the design questions: a `retry-step`
   raise after a failed setup check, or any blocker, sends the run straight to `design-triage`, whose `no-code`
   outcome ends it. (b) The form takes at most 4 sub-questions, so more questions go as several escalations, "one
   after another". `done` accepts the first; a spawned orchestrator then ends its turn, and the fresh one finds a
   question on record, so the later batches are never raised. This fails the ticket's stop-and-restart criterion.
   (c) The only triage record is one `Outcome:` line. The per-question verdicts and the fold-in scope lived in
   `DESIGN_QUESTIONS`; a fresh orchestrator answering `write plan` cannot tell which answers are fold-in, or whether
   the `standalone` tickets were filed. (d) The loop table says a `finished` that is not halted goes on to Delivery,
   which is wrong for `no-code`, and Phase 4's no-code entry condition still refers to `DESIGN_QUESTIONS` and the
   deleted section. Required: identify the design questions by their own record (a `step-design-questions` record
   made only after every batch, as decision 1 already says for a `write`), put verdicts, scope and filed ids in the
   triage record, and state the prompt's handling of the `no-code` answer.

4. [behaviour] A failed setup check has no way out. Decision 3: "When the latest such result is `fail`, `raise`
   `retry-step, halt` instead of repeating." No rule says what an accepted `retry-step` does. How it fails: one
   `phase:setup` fail, answer `retry-step`, ask `next`: the latest result is still `fail` and no `run` was named, so
   the same question is asked again, for ever. The `run` can only be repeated by a rule that reads the answer.
   Required: state that an answered `retry-step` newer than the failed result gives the `run` again, with a test.
   (State the same for `retry-review` in planning. Also say how the `ticket-drift` context reaches the raise:
   `assert-phase.sh setup` fails a `material-drift` premise without the `TICKET-DRIFT-ESCALATION` marker, and neither
   the prompt's `raise` row nor `done` mentions `context_kind`.)

5. [behaviour] "The same step answered 3 times ... and still not accepted ends in `raise`" cannot be computed. `next`
   writes nothing, new event kinds and stored counters are non-goals, and a stopped or ineffective write step leaves
   no event. The log cannot say how often `write plan` was answered. How it fails: a step that records nothing (or
   whose record command fails) is answered without limit. A spawn or run is countable from its events; a `write` is
   not. Required: name the events that are counted (for example unaccepted `step-<name>` records) and what bounds a
   step that records none, or drop the claim and state the gap.

6. [behaviour] The `record-list` check is weaker than the check it replaces. Today the prompt takes a `snapshot`
   before applying the list and runs `check-since`, which compares the whole worktree and later commits
   (`verdict-findings.cjs`, `checkSince`). Decision 4 checks only "every changed planning path", and
   `planningChanges` lists `openspec/` only. How it fails: after a design `CONFIRM` with a list, the orchestrator
   edits `README.md` or a source file and records `step-record-list`: `next` goes to building, where `check-since`
   would have voided the confirmation. "Code edited during planning is not looked for (a design verdict over a dirty
   worktree does not count anyway)" does not cover this: these edits come after the verdict. Required: check every
   path changed since the verdict's tree, as `check-since` does, with a test.

### Non-blocking notes
- Decision 3 takes the premise record from "the file of the latest `step-premise` event", while
  `assert-phase.sh setup` reads the fixed path `evidence/premise-validation.md`. Pin that file name so the two cannot
  read different files.
