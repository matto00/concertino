## Skeptic Report — design gate (round 4, skeptic-design-4.md)

Reviewed at HEAD 05b675401e49ddabe07ea35500fd0f506551cdf9 (planning files untracked). This extra round was granted by
the owner: `concertino verify CON-341-1798722708365-2be35f` exits 0, status `owner`, option `extend-design-gate`. It
grants the round and settles no change request.

### What I verified (with evidence)

- `assert-cwd.sh`: READY. `prior-reports.sh`: `READY count=3`. `verdict-findings.cjs round`: `ROUND 4`, `SINCE
  f6adaebc...`, `NOW b99ef83d...`. `design.md`, `tasks.md` and the `next-action` delta changed between them.
- Read the ticket, proposal, design, tasks, the four spec deltas, the SINCE/NOW diff, `lib/next/{decide,done,facts,
  verdicts,answers}.js`, `core/scripts/lib/answer-verify.cjs`, `lib/ask/record.js`, `core/scripts/lib/
  verdict-findings.cjs` (rounds and record paths) and the orchestrator's "How to raise one", Phase 2 and final gate.
- `openspec validate next-drives-execution-review`: valid.
- CON-342 statements against the tree: they match. The hook writes `answer_source=owner` when a form closes a question
  (`lib/ask/record.js`, `eventFields`), and `answers.js` accepts only `owner` or `driver` for `answer_via=form`.
- `changed-files.md` is a path a record finding may name (`RECORD_FILES`), so the list run's handoff is not a stray.
- Probe for finding 1: `refusedRounds` over three final `REFUTE` events with one `head_sha` returns 1. Control, three
  different commits: 3.
- Probe for finding 2, today's `decide` (the two branches it reaches are not changed by the plan), `secondReview` true,
  one commit throughout: `REFUTE`, executor, `CONFIRM` answers `raise "the two final reviews disagree"`; `CONFIRM`,
  `REFUTE`, executor, `CONFIRM` answers `finished`. Control, a single `CONFIRM` answers `spawn` of the second review.
- I ran no test suite (nothing is implemented).

### Stated selection criterion

"**Goals:** close the four gaps; make the orchestrator follow `next`; delete the replaced text and counters; keep every
rule that `next` does not hold." (design.md, Goals / Non-Goals). For D1: "Rejected: keeping `snapshot` / `check-since`
in the prompt. `next` would not know the result, so a resumed run would answer `finished` over a failed check."

### Prior change requests

- skeptic-design-1.md #1: "D1 and D3 compare a verdict's `tree` with `HEAD`. These are not the same kind of thing."
  — RESOLVED (D1, `planningChanges` compares the tree with the worktree as it is).
- skeptic-design-1.md #1: "D3: after any refusal the planning files \"differ\", so `moved()` is true." — RESOLVED (D3:
  `planningChanges`, asked only after an executor returned).
- skeptic-design-1.md #1: "`splitSettled` also uses `changedSince`" — RESOLVED (D3: it stays about code).
- skeptic-design-1.md #1: "The reverse fails too. D1's check reads only `HEAD`" — RESOLVED (D1: "Uncommitted and
  committed edits are both seen").
- skeptic-design-1.md #1: "Say what happens when the tree object is unreadable for D1 as well as D3." — RESOLVED (D1
  "Cannot tell"; D3 code only).
- skeptic-design-1.md #1: "State that `next` still writes nothing" — RESOLVED (D1: `hash-object` without `-w`).
- skeptic-design-1.md #1: "Add to D9 and task 1.5 a case [...]" — RESOLVED (D9, task 1.5).
- skeptic-design-1.md #2: "D6 deletes text that other parts of the role still depend on" — RESOLVED (D6, the stack
  paragraph and "Kept outside that section").
- skeptic-design-1.md #3: "Two living specs will disagree with the code and neither has a delta" — RESOLVED (both
  deltas exist and `proposal.md` lists them).
- skeptic-design-1.md #4: "The dashboard loses the last evaluator refusal when it matters most." — RESOLVED (D5).
- skeptic-design-1.md #4: "The telemetry section's `phase.enter` [...] has no source" — RESOLVED (D5, D6).
- skeptic-design-2.md #1: "`planningChanges` as written fails on a deleted planning file" — RESOLVED (D1: a path that
  is not a file on disk is absent; D9).
- skeptic-design-2.md #1: "the failure has no bound" — RESOLVED (D1: the second untellable confirmation raises).
- skeptic-design-2.md #2: "D1 does not say when the comparison is asked, and as written it contradicts D8." — RESOLVED
  (D1: only under `listDue`; D8).
- skeptic-design-3.md #1: "At `slow` speed the list can be applied and never checked." — RESOLVED (D1: one predicate,
  sources include the other confirmation, the split is excluded; D9, task 1.5 and a spec scenario).
- skeptic-design-3.md #2: "D1 says of a list from a review run again while a PR is open that \"the prompt then
  pushes\". No task and no D6 sentence plans that text" — RESOLVED (D6 last bullet; task 2.1a).

### Criterion drift

Unchanged.

### Verdict: REFUTE

D1 now holds. Findings 1 and 2 come from D3 meeting rules that assume a new review round means a new commit. Finding 3
is in the new paragraph of D4.

### Change Requests

1. [behaviour] D3 lets a final refusal be re-reviewed on the same commit, and those rounds are never counted. An
   uncommitted planning-only fix is a change (D3, D9 "a planning-only fix that is not committed"; D2 allows it to reach
   a reviewer, and planning files "are normally uncommitted"). The evaluator's pass still covers, so the final review
   runs on the same `HEAD`. `refusedRounds` (`lib/next/verdicts.js`) keys a final refusal by commit: "two skeptics on
   the same code" are one round. `executorRuns()` restarts at each verdict.
   How it fails: `REFUTE`, executor edits `design.md` without committing, `REFUTE`, executor edits it again, and so on.
   `used` stays 1 of 3, so no budget question is ever raised and nothing else stops the loop. D3's sentence "A change
   that does not satisfy the reviewer costs one more review round, which the budget bounds" is false for this case.
   The emitter's round number and `verdict-findings.cjs round` share the premise (`earlierRounds` drops refusals of
   `head` as the current round), so the next reviewer is also told `ROUND 1` and is not given the earlier report.
   Today's prompt counts every `REFUTE`.
   Fix in `design.md` (D3): make a review after an executor run a new round even on one commit (for example, count
   refusals of a commit as one round only when no executor returned between them, in `refusedRounds` and in
   `earlierRounds`), or require the planning fix to be committed before it counts as a change (and say what then makes
   the executor commit it). Add the `blocking-rule` delta that goes with it ("final-gate refusals of the same reviewed
   commit are one round", `openspec/specs/blocking-rule/spec.md`), a task, and a D9 case where the refusals repeat until
   the budget is raised.

2. [behaviour] At `slow`, the same path counts reviews of the old documents as reviews of the new ones.
   `finalVerdicts()` takes every final verdict after the last evaluator verdict, and D3 skips the evaluator ("the next
   review after a final refusal is the final one"), so the pre-fix verdicts stay in the set and share the commit.
   How it fails (probe above): (a) `REFUTE`, uncommitted `design.md` fix, `CONFIRM`: the owner is asked to settle a
   split that does not exist. (b) `CONFIRM` and `REFUTE`, `rework-after-split`, uncommitted fix, one `CONFIRM`:
   `finished`. The reworked state got one confirmation and the second is the one given before the rework. D1's "two
   `CONFIRM`s on R's commit" is met by the same stale pair.
   Fix in `design.md` (D3, D1 condition 1): count, at every place that pairs final verdicts (`finalVerdicts`,
   `confirms`, the refusing reports, the list's sources), only verdicts after the last executor run that changed
   something. Say so for `done` too, and add both cases to D9 and task 1.5.

3. [behaviour] D4's "A raise with the same options as an earlier one in this run replaces it: the earlier one, answered
   or not [...] its answer chooses nothing" drops verified answers to unrelated questions. Option sets are not
   identities. "How to raise one" uses `options=approve,deny` as its default and `as-recommended,leave-open` for every
   question without options, sub-agents' included, and it splits more than 4 sub-questions into "several escalations of
   at most 4, one after another", which can offer identical sets.
   How it fails: an executor question in two such batches, both answered before the next building step. The first is
   "replaced", so it leaves `inputs.answers`; the role never gets `ESCALATION <first id> is settled` and the owner's
   four answers are lost. The same happens to an executor's `as-recommended,leave-open` question when the orchestrator
   then raises its own with those options: `replied('executor')` finds nothing.
   Fix in `design.md` (D4), the `next-action` delta ("A question raised again replaces the old one") and task 1.2:
   identify a re-raise by more than its options, for example a `replaces=<id>` field that "How to raise one" adds when
   it raises again (then D6 and task 2.1 say so), or at least the same raising role and the same question text. Add a D9
   case with two different questions that share their options, expecting both answers.

### Non-blocking notes

- D1 puts the list step "before anything else, the 'delivery' answer included". Say that a recorded `halt`, an open
  question and an agent that has not returned still come first, or an implementer can read it as resuming the executor
  over them.
- An executor that asks a question while it applies the list has a returned result, so after a clean check the answer
  is `finished` and, as `complete` comes before the reply today, the answer never reaches it. Only record edits are at
  stake.
