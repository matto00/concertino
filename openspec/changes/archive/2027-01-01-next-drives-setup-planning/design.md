## Context

`lib/next/decide.js` answers `not covered` for `setup` (no `run.start`) and `planning` (design gate not passed).
`facts.js` builds its state; `done.js` checks actions. The gate scripts judge verdicts on their own and are not
touched: `next` can only choose what to do, never pass a gate.

## Goals / Non-Goals

Goals: setup and planning as `next` actions; stop/restart safe; procedures of at most 200 words.
Non-goals: delivery, cleanup, stack runs, plan content, new event kinds, new stored counters.

## Decisions

### 1. One rule for every writing step

A new action `write` names a step. The step is done when a record event after the action says so:
`emit-event.sh evidence ticket=<T> role=orchestrator ref=<file> label=step-<name>` (an existing event kind).
Partial work with no record means the same `write` again. This is what makes stopping safe.
Steps: `premise`, `plan`, `revise`, `fix-tasks`, `record-list`, `design-questions`, `design-triage`. A `replan`
record (Decision 4) uses the same event but is not a `write` action.
A `write` answer has `read`: the absolute path of `lib/next/procedures/<step>.md` in the installed package.
Provider-specific commands (ticket provider, openspec, canonical standards) stay in the prompt's "This project"
section, so procedures need no rendering.

Only events can be counted: 3 `step-<name>` records since the latest design verdict (or `run.start`) that still do
not satisfy the step end in `raise` `retry-step, halt`. A step that records nothing is not counted by `next`: the
prompt says a step that cannot be completed is raised as a blocker.

`retry-step` and `retry-review` work as `retry-review` does in building today: an accepted answer to a question
raised after the latest step event or failed result gives that step, run or review again once. A new failure after
it asks again. `halt` ends the run. A `step-<name>` record does not hide a `halt`, `extend-design-gate` or
`proceed-to-execution` answered during that step (a procedure may ask, then record): those count since the latest
design verdict, check or run.

At these, and when the design rounds or executor runs are used up, free text chooses nothing, as in building: the
question is asked again, and picking an option ends it. The drift question alone also takes the owner's own words
(decision 3), since they are the restated scope.

An owner's answer reaches the step that applies it by id, never by value. Every `write` action carries `questions`:
the ids of the orchestrator questions answered since the last `run.end` or `new-delivery` record, whether raised
before `run.start` or before a step record; the prompt runs `concertino verify` for each. A sub-agent's answer goes
back to that sub-agent: a design reviewer's is handed on until a design verdict follows the question, and in a replan
an owed executor's until it returns with a result.

### 2. Rules live in `lib/next/plan.js`

`decide` calls it first. It returns null when building rules apply. Every answer it gives carries `part`
(`setup` or `planning`); the replay maps such an answer to that label, so `docs/next-replay.md` is unchanged.
`finished` with `halted`, an open question (`wait`), a child that has not returned (`wait`) and `state.problem`
(`raise`) are handled in the same order as in building.

### 3. Setup

Applies when the log holds no `run.start`, or the last `run.end` is after it with a status other than `delivered`
(a delivered run still answers `finished`). Only events after that `run.end` count here.

1. No usable premise record: `write premise`. The record is the run's `evidence/premise-validation.md` (the file
   `assert-phase.sh setup` reads), with a `step-premise` event in this window: the `## Premise Validation` block `assert-phase.sh setup` already checks, plus lines
   `**Type:** feature|design`, `**Branch:** <name>`, `**Speed:** fast|default|slow`, `**Agent merge:** true|false`.
   Branch and speed must match their strict shapes and the branch must end in `/<TICKET>`; else it is unusable.
2. Verdict `material-drift` and no settled drift question (an orchestrator's question offering `proceed-as-written`):
   `raise` with `proceed-as-written, proceed-with-restated-scope, halt` and `inputs.context_kind: ticket-drift`. It is
   settled by an accepted answer picking an option other than `halt`, or, asked on its own, by free text from the owner
   (not a driver) that is not empty and does not begin with the word `halt`. The prompt's
   `raise` row says to gather that kind's context; `done` also requires the raise's context to start with
   `TICKET-DRIFT-ESCALATION`, which `assert-phase.sh setup` looks for.
3. `run` `scripts/concertino/setup-worktree.sh <TICKET> <branch> <speed>`. Done: a new `run.start`.

With a `run.start`: when no `gate.result` `gate=phase:setup` pass, no design verdict and no `step-plan` record follows
it, `run` `scripts/concertino/assert-phase.sh setup <worktree> <TICKET>`. When the latest such result is `fail`,
`raise` `retry-step, halt`; an accepted `retry-step` newer than that
failure gives the `run` again.

### 4. Planning

Applies after `run.start` also while a replan's executor is still owed (the second replan bullet below, with nothing
to write). Otherwise in three cases: the design gate is not passed (`gates.design` neither `ok` nor
`override`); it is passed but no executor run follows the latest design verdict and that verdict leaves something to
write; or a `step-replan` record is newer than the latest design verdict (or there is none since `run.start`).

- **Replan** (a Delivery or Phase 4 `fold-in`, which revises a plan whose gate already passed): the fold-in steps
  end by recording `step-replan`; `next` then names `spawn skeptic design`, whatever the gate says and whether a pull
  request is open. Its verdict is handled by the rules below.
- **A replan owes one executor run, and voids the older reviews.** Let `V` be the latest design verdict after the
  latest `step-replan` record of this run.
  - Once the gate has passed on `V` (`CONFIRM`, carried `REFUTE` or the owner's override, after any `fix-tasks` or
    `record-list` write), `plan.js` names the executor before any building, "complete" or "delivery" answer, until
    one executor has returned with a result after `V`. Whether it changed anything does not matter: it is not owed
    again. A run that returns an error or nothing leaves it owed, bounded as other retries (3, then
    `raise retry-executor, halt`).
  - For `next` alone, an evaluator or final verdict (or override) older than `V` covers nothing. So after that run
    the evaluator and then the final review are named, also when the executor changed nothing, and delivery only
    after both. A `done` that says the executor made no commit is followed by asking `next` again, which gives the
    evaluator. The gate scripts are unchanged.
  - The rule does not use `planChanged`: `decide` today answers "delivery not covered" or `finished` before or
    instead of it (probed for `CONFIRM`, carried and override, with and without a pull request: only `CONFIRM`
    without one reaches an executor).
  - The Phase 4 fold-in records `step-replan` after the new `run.start`, so the record is inside the run.
- **Design ticket** (premise `Type: design`), while there is no `step-plan` record and no design verdict:
  - no `step-design-questions` record: `write design-questions`. This is the first step after the worktree for a
    design ticket, so its procedure scaffolds the change folder and writes `ticket.md` (`plan` does so when there is
    none). The record is made only after every batch of
    questions is raised (the form takes 4), so a stopped step is named again; the procedure raises only questions
    not yet on record. Done also needs an orchestrator `escalation.raised`.
  - else no usable triage record: `write design-triage`. The record is `design-triage.md` in the change folder: one
    line per question with its answer and `fold-in`, `standalone <ID>` or `discard`, and `Outcome: build|no-code`
    (`build` exactly when a line says `fold-in`; every `standalone` line has an id). It replaces
    `DESIGN_QUESTIONS`; `write plan` is handed its path and plans the fold-in lines.
  - `no-code`: `finished`, `next_part: cleanup (not covered)`, no `status`. The prompt's `finished` row sends that to
    Phase 4's no-code entry, which now reads this record.
- **No plan:** no `step-plan` record and no design verdict since `run.start`, or no change folder naming the
  ticket, or the change folder holds no `workflow-state.md`: `write plan`.
- **No design verdict:** `spawn skeptic design` (always fresh). A skeptic that returned no verdict, and a verdict
  with no report, are run again; 3 times ends in `raise retry-review, halt`. A passing or carried verdict that is
  not from a clean worktree or reuses a report is no verdict (the gate module's `cleanProblem`).
- **Neither CONFIRM nor REFUTE:** `raise retry-review, halt`; a skeptic's own answered question goes back to a
  fresh skeptic.
- **REFUTE, not carried:** budget first. `used` = design refusals with a report since the last delivered run;
  `limit` = speed's `skepticDesignRounds` plus `budget.grant gate=design`. An `extend-design-gate` answer with no
  grant: `run` the grant. `used >= limit`: `raise` `proceed-to-execution, extend-design-gate, halt`. Else with a
  `step-revise` record after the verdict and planning documents changed since its tree: `spawn skeptic design`.
  Else `write revise` with the report.
- **Carried REFUTE** (`gates.design` is `ok`): until a `step-fix-tasks` record after it and changed planning
  documents, `write fix-tasks` with the findings' fixes. Then building.
- **CONFIRM with `record` findings:** until a `step-record-list` record after it, `write record-list`. Then every
  changed planning path must pass `recordProblem` (the rule the final gate's list uses): yes, building; no or
  cannot tell, `spawn skeptic design`. As `check-since` does today, everything outside the planning folder counts
  too: uncommitted changes there, or committed code since the verdict's commit, end in `raise` `retry-step, halt`. 3 such lists leading to another review end in `raise retry-step, halt`.
- **The planning folder** that `next` holds no code in, for every comparison it makes except the uncommitted-changes
  check (which leaves out only the change folders, and counts their spec deltas), and for the one it asks the gate
  script for, is `openspec/` for openspec's own layout, else the folder of change folders alone: tests and source
  may sit beside it (`spec/`, `src/`).

`proceed-to-execution` passes only through the gate module (`override`), exactly as today. The rule that the same
change request surviving a round is escalated early stays a judgement: the revise procedure says so, and the
ordinary question rules then apply to it.

### 5. `done`

`write`: a new `step-<name>` record, plus: premise usable; plan has a change folder holding `workflow-state.md`; revise and fix-tasks have
changed planning documents; design-triage usable; design-questions has an orchestrator `escalation.raised` in this run.
`spawn skeptic design`: as other reviews (report, clean, commit). `run`: a new `run.start`, a new `phase:setup`
pass, or a new `budget.grant`. The `run.start` check reads the run start as the last one at or before the action's
position, since the action creates a new one.

Action ids gain `write`; a `write` or `run` id names its step in the role field.

### 6. Prompt

Delete "Setup", "Phase 1: Planning" and "Design-ticket Planning". Add one short "The loop" section, shared with
building and review, and "This project" (ticket provider, tool check, openspec commands, canonical standards,
design-ticket label). Keep: run topology (after `run worktree` is done), constraint reviews after every skeptic
verdict, address-failure (ending in "ask `next`"), Delivery and later. Where Delivery says to run the design gate
"as in its own section", it says ask `next`.

### 7. Values the deleted sections carried

- `workflow-state.md` is written by the first `write` step after the worktree (`plan`, or `design-questions`), from
  the template, with: Branch, Speed, Agent merge and Type from the premise record; ports, design round limit and
  models from the action's inputs; review base remote and branch from "This project"; the constraint fields and
  `DESIGN_QUESTIONS: null` empty. An existing file is kept.
- "This project" holds every rendered value the deleted sections used: ticket provider commands and tool check,
  branch naming rule, design-ticket label and title rule, agent-merge default and override, base branch and remote,
  openspec commands and the validate trap, canonical standards, follow-up dispatch block, and any other template
  placeholder found there. The premise procedure records `Agent merge` from the override, else the default.
- A test lists the template placeholders of the current deleted sections and checks each is still in the prompt.
- Sub-agent `ESCALATION` handling, per-spawn models, and constraint reviews stay in "The loop".

### 8. Every other state the deleted text handled

| Deleted text | Where it goes |
| --- | --- |
| `proceed-with-restated-scope` written into `ticket.md`; `minor-staleness` corrected in place | `plan` / `design-questions` procedure; `premise` procedure |
| Drift answered `halt`: `BLOCKED halted`, no worktree | `finished` `halted`; the prompt's `finished` row |
| A script that prints `FAIL` is a blocker | the prompt's `run` row |
| Set the ticket to *In Progress* after the fetch | `premise` procedure, after the follow-up dispatch check where there is one |
| Persisting planning artifacts (`persist-evidence.sh` and an `evidence` event each) | "The loop": all planning artifacts before each design skeptic spawn and after `fix-tasks` or `record-list`; `ticket.md` and `design-triage.md` on a `no-code` finish |
| `ticket.md` shape, binding sections, an open `Decide` is an `ESCALATION`; new dependency and the like | `plan` and `design-questions` procedures; the "Always reaches the human" list stays |
| Constraint entry after a planning escalation or any design verdict | "The loop", constraint reviews |
| Gate-chain reminder to the design reviewer; do not brief it on earlier objections | "The loop", skeptic inputs |
| Only the reviewer calls a finding small; one task and test per fix; escalate early when the same request survives | `fix-tasks` and `revise` procedures |
| `snapshot` / `check-since` on the design list | dropped: the `record-list` rule of decision 4 |
| A design reviewer's `BLOCKER` | `raise retry-review, halt` |
| Implicit `discard` with its reason; `files=unknown`; fold-in scope added to `ticket.md` | `design-triage` and `plan` procedures |
| A design gate that must run again after the archive | `next`; the change folder may be the archived one, and spawn inputs carry `change_dir` |
| `phase.enter` and `PHASE` in the state file at each transition | "The loop": when the answer's `part` or role changes phase |
| Address-failure and stack references to Phase 1 | reworded to "ask `next`" and "no setup or planning" |
| Review base fallback for an older run with no recorded values | dropped from the prompt: `resolve-review-base.sh` does it itself |

### 9. A new delivery

A delivery that is over (halted, or ended `delivered`) is started again by one record: `evidence
role=orchestrator ref=new-delivery label=new-delivery`. While it is newer than the last `run.start` and `run.end`,
Setup (decision 3) applies and reads only events after it, so the premise is recorded again, an earlier `halt` or
drift answer chooses nothing, and `setup-worktree.sh` writes a new `run.start`, after which every gate must pass
again. It passes no gate. `finished` for a delivered run carries `status: delivered`.

The prompt has the orchestrator record it only when it was started by a request to deliver the ticket (not
`RESUME`, not Address-Failure) and its first `next` answers `finished` with a `status`. A restart of the same delivery
records nothing, so a halt holds.

## Not covered

- `next` does not check that a record file's content is right: the design skeptic judges the plan.
- Code edited before a design verdict is not looked for (a verdict over a dirty worktree does not count anyway).
- A plan changed after a design `CONFIRM` with no list and no `step-replan` record is not re-reviewed.
- Files marked assume-unchanged are not seen by the record-list check (the gate emitter sees them).
- A typed drift answer is not read for what it means: one that asks to stop without beginning `halt` goes on to the
  worktree, and the writing step that reads it has to act on it.
- A failing `run` command leaves no record; the prompt treats it as a blocker.
- No code checks who records `new-delivery` (decision 9): "a request to deliver" against a restart is the
  orchestrator's reading of how it was started. A deliver request meant only to continue a halted run starts it over.
- A new delivery of a halted run keeps that delivery's spent round budgets (they are counted since the last delivered
  run), so it can ask for an extension at once.
- A new delivery keeps an earlier delivery's worktree files where they still exist: `workflow-state.md` and the
  planning files are checked and completed, not rewritten.
- A follow-up answered `fold-in`, until `step-replan` is recorded: that revision is Delivery's and cleanup's, and a
  restart there is not `next`'s to resume. An answer given before the run ended `delivered` is not in a later run's
  `questions`.
- Runs under way at sync: one past its first executor is unaffected; one in planning with no design verdict is
  told to `write plan`, whose procedure says to check an existing plan and record it.

## Risks

[Two refusals end the run's budget] → every rule above is one comparison; anything unreadable asks again or raises.
[Old prompt with new CLI] → the old prompt asks `next` only from the first executor, where nothing changes.

## Size

One PR: about 250 lines of code, seven short procedures, a smaller prompt, and tests.
