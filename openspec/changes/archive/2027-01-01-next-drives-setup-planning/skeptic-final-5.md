## Skeptic Report — final gate (round 4, skeptic-final-5.md)

Reviewed `6b921362...e571bf13`; since the last refused round: trees `f8780730..79917e4e`. `origin/main` was not merged.

### What I verified (with evidence)

- Gate `test` (`npm test`): `run-gate.sh` answered `REUSED` for `e571bf13`; log
  `gate-logs/test-1798845615815-1820947.log` ends `228 of 228 files passed, 0 failed, 0 not run`, `exit status: 0`.
- Spot check (`run-gate.sh --spot-check`, fresh, 2 workers, cores 3-8, no other suite running):
  `228 of 228 files passed`, `SPOT-CHECK PASS test` (`gate-logs/test-1798846954684-3374023.log`). The `J2.3` failure
  that round 2 saw did not come back.
- Read the diff since the last refused round (`lib/next/plan.js`, the prompt, `design.md`, both synced specs,
  `test/next-plan.test.js`), and `lib/ask/record.js`, which writes the line `next` reads.
- The two new tests pass on a disposable `git archive` copy.
- Probe on the same copy, through the real `concertino ask` and the real form hook (`hooks/ask-record/hook.cjs`), with
  only the length of the typed answer changed: see change request 1.
- Procedure sizes (`wc -w`): 62 to 197 words.
- `concertino verify`: `CON-343-1798795158899-e5bed1`, `CON-343-1798811618591-0f5bdb` and
  `CON-343-1798815506822-dd09bb` exit 10. They are **driver rulings**, not the owner's answers.
  `CON-343-1798818114905-2e046d`, `CON-343-1798833988897-b3726b` and `CON-343-1798841477763-76d830` exit 0 (the
  owner's). All grant rounds only and settle no finding.

### Last refused round (skeptic-final-4.md, change request 1)

Resolved for a short typed answer (`run worktree`, and `write plan` carries the id). Not resolved for a long one:
change request 1 below.

### Acceptance criteria

- Setup, premise, design loop and design tickets run through `next`/`done`: met, except a long typed drift answer
  (change request 1).
- Procedure text of 200 words or fewer: met.
- Prompt sections deleted in the same PR: met.
- Stop and fresh orchestrator continues: met (tests).
- Five helio tickets: cannot be met before the merge; the ticket stays In Progress.
- Must not change what a plan contains: met.

### Verdict: REFUTE

### Change Requests

1. [behaviour] **A long drift answer the owner types is still asked again.** The form hook drops `answer` from the
   log line when the line would pass 3000 bytes (`lib/ask/record.js`, `appendEvent`, `ANSWER_FIELDS`). The line still
   closes the question with `answer_source=owner`, and the full text stays in the record file. `typed` in
   `lib/next/plan.js` reads only the log's `answer`, finds none, and `next` raises the drift question again. Probe,
   same run, real hook, only the length changed:

   ```
   100, 1500, 2000 characters -> source=owner hasAnswer=true  next=run worktree
   2400, 2800, 3500 characters -> source=owner hasAnswer=false next=raise
   ```

   A pasted restated scope of about 2,200 characters or more is not honoured, and typing it again repeats the
   question. `concertino verify` reads the record and the transcript, so the prompt on `main` acts on such an answer.
   The next-action scenario "Which answers settle the drift question" and the `verified-answer-flow` sentence say the
   owner's words settle it, which is false here. It is narrow: the owner can get past it by picking an option or
   typing less.

   Fix: in `lib/next/plan.js`, let `typed` also count an owner's line that closed the drift question with a `record`
   and no `answer` field (dropped for length, so it cannot be an option); the writing step reads the words through
   `verify`. A leading `halt` cannot be seen on such a line: either state that under `design.md` "Not covered", or
   have `lib/ask/record.js` keep the start of a dropped answer in the line. Add a test in `test/next-plan.test.js`
   that answers through the real hook (`test/support/form-answers.js`) with 3000 characters and expects
   `run worktree`. Adjust the scenario in `openspec/specs/next-action/spec.md` and the archived delta if the rule
   they state changes.

### Non-blocking notes

- `openspec/changes/archive/2027-01-01-next-drives-setup-planning/evaluation-10.md` is untracked; commit it with this
  report.
