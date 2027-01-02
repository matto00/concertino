## Evaluation Report — EVAL_CYCLES=4 (evaluation-8.md)

Reviewed `6b921362...034d688a`. Gate `test` (`npm test`): REUSED stored pass recorded at `034d688a`; the log
`gate-logs/test-1798833735394-1928580.log` ends `228 of 228 files passed, 0 failed, 0 not run`, `exit status: 0`.

This round was granted by the **owner** (`CON-343-1798818114905-2e046d`, `concertino verify` exit 0,
"One more round"). The earlier evaluator rounds beyond the budget were a driver ruling.

### The last commit

- Both change requests of evaluation-7.md are resolved (the narrowed requirement, the two replay inferences).
- All eleven synced specs equal the base with their delta applied (`spec-review.cjs`; `next-action` differs only in
  its Purpose, which a delta cannot carry). `openspec validate --specs`: 154 passed.
- The corrected statements in those specs agree with the code as I read it. The docs and comment edits are right.

Because no code review follows, I also searched the other specs for statements this change made false, and probed
stopping and restarting where an owner's answer is involved. That found two behaviour faults that were there from
the first head and that I and the later rounds missed.

### Carried plan fixes (CON-370)

- F1: yes (`test/next-plan.test.js`, passed).
- F2: yes (`test/next-plan.test.js`, passed).

### Phase 1: Spec Review — FAIL

Issues: "Stopping during setup or planning and starting a fresh orchestrator continues correctly" is not met in two
places (change requests 1 and 2), and two binding requirements disagree with the code (3 and 4).

### Phase 2: Code Review — FAIL

Issues: change requests 1 and 2.

### Phase 3: UI Review — N/A

### Overall: FAIL

### Change Requests

1. [behaviour] **The drift ruling is lost once the worktree exists.** Probe (real scripts): drift question answered
   `proceed-with-restated-scope`. `run worktree` carries the answer in `inputs.answers`; `run setup-check` and
   `write plan` carry `answers = null`, and the premise record does not name the answer. The two answers
   `proceed-with-restated-scope` and `proceed-as-written` give the same later actions. So an orchestrator started
   after `setup-worktree.sh` cannot know that the owner restated the scope, and `plan.md` step 4 ("A restated scope
   (drift answer) goes into `ticket.md`") has nothing to act on: the plan is written to the original ticket, against
   the owner's ruling. `lib/next/plan.js` (`part`) reads raises only from after `run.start` in planning.
   Fix: when the premise record says `material-drift`, have `write plan` and `write design-questions` name the drift
   question's `escalation_id` (from this delivery's log, which begins before `run.start`), and have both procedures
   run `concertino verify <id>` for the answer. Test: answer, set up, restart, and the id is in the inputs.

2. [behaviour] **A design ticket's answers are lost on a restart before triage.** The deleted prompt persisted each
   answer to `DESIGN_QUESTIONS` as it arrived; that sentence is gone and nothing replaces it. Probe: two batches,
   both answered: `write design-triage` has no `answers` and no escalation id (`inputs` are `worktree, branch, head,
   eval_cycles, executor_runs, step, read, premise, change_dir, design_rounds`). The raises precede the
   `step-design-questions` record, so `part`'s `since` drops them, even without a restart. A fresh orchestrator has
   no id to `verify` (`PENDING_ESCALATION` holds one pending id and is cleared when acted on) and may not take an
   answer from the log by its own reading, so it cannot do `design-triage.md` step 1.
   Fix: have `write design-triage` name the ids of all this run's orchestrator questions, and say in
   `design-triage.md` to `verify` each. Test: two batches, restart, both ids in the inputs.

3. [contract] `openspec/specs/verified-answer-flow/spec.md`, "No answer is looked up in the log": with no
   `workflow-state.md` the role "SHALL use only the id it raised itself; an agent that did not raise it SHALL ask
   again. It SHALL NOT take an earlier question's answer from the run log", with the scenario "A cold start after a
   premise question ... raises a new question". Since `next` runs setup, a fresh agent is given the logged id
   (`wait`, `inputs.escalation_id`) while the question is open, and once it is answered `next` settles the drift from
   the log and answers `run worktree`, with no new question (same probe). "The orchestrator's prompt, "Without a
   state file", says the same as the spec and so conflicts with its own `wait` row.
   Fix: decide which holds. If `next` is right, MODIFY the requirement (synced spec and archived delta) to say that
   `next` names the open question's id and settles the drift question from a recorded form answer, and change that
   prompt paragraph to match.

4. [contract] `openspec/specs/followup-triage/spec.md`, "A fold-in verdict requires the current run's plan to
   actually be revised": the role SHALL require a fresh design gate that "reaches `CONFIRM`". This change removed
   "only a `CONFIRM` satisfies this step" from `core/roles/orchestrator.md` and gave the step to `next`, which builds
   after a carried refusal or the owner's override too (`next-action`, "A replanned plan is reviewed again"; the
   replan tests for `override` and carried). The two binding specs contradict each other.
   Fix: MODIFY that requirement to "passes the design gate (a `CONFIRM`, a carried refusal or the owner's override)".

### Critical Path

1 and 2 matter: an owner's decision does not reach the step that has to apply it. Both need the same small change in
`lib/next/plan.js` (carry the ids of answered questions into the writing step), two procedure lines and two tests.
3 and 4 are text. Recommendation for the owner: no evaluator round is left, so decide whether to grant one more for
these four, or to pass the gate as it is and fix 1 to 4 in a follow-up before helio's tickets use `next` for design
tickets or meet drift. I would fix 1 and 2 before the merge.

### Non-blocking Suggestions

- `BRANCH_PR_NOTE` is noted at the premise step and written at the plan step; a restart between them has to derive it
  again from the rule.
- A restart between filing a `standalone` ticket and writing `design-triage.md` can file it twice.
- `origin/main` has moved by two commits; I did not merge it or review against it.
