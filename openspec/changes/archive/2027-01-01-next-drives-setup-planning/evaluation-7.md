## Evaluation Report — EVAL_CYCLES=3 (evaluation-7.md)

Reviewed `6b921362...d263e9dd`. Gate `test` (`npm test`): REUSED stored pass recorded at `d263e9dd`; the log
`gate-logs/test-1798817895364-2351673.log` ends `228 of 228 files passed, 0 failed, 0 not run`, `exit status: 0`.

The evaluator rounds added after the configured budget came from a **driver ruling**
(`CON-343-1798811618591-0f5bdb`, `extend-evaluator-gate`; skeptic-final-3.md records `concertino verify` exit 10), not
from the owner.

### The last commit

The corrected statements of the spec delta agree with the code as I read it (`lib/next/plan.js`, `decide.js`,
`done.js`, `facts.js`): the three corrected scenarios, the planning requirement, the new scenario for a change outside
the planning folder, and the replan requirement with its three-run bound. This resolves change request 1 of
skeptic-final-3.md.

I then checked the binding requirements this change does **not** edit against the new behaviour. Two are now false.

### Carried plan fixes (CON-370)

- F1: yes (`test/next-plan.test.js`, passed).
- F2: yes (`test/next-plan.test.js`, passed).

### Phase 1: Spec Review — FAIL

Issues: change requests 1 and 2.

### Phase 2: Code Review — PASS

Issues: none beyond the two disagreements below.

### Phase 3: UI Review — N/A

### Overall: FAIL

### Change Requests

1. [contract] `openspec/specs/next-action/spec.md`, requirement "No review over uncommitted changes": "`next` SHALL
   NOT start or resume a reviewer while the worktree holds uncommitted changes outside the change folders, or an
   uncommitted spec delta inside one." Since this change `next` starts the design reviewer, and `plan.js` `review()`
   has no such check. Probe (real scripts): a plan with an uncommitted spec delta, the normal state before the first
   design review, gives `tree.dirty = true` and `spawn skeptic design`; so does an uncommitted `src/stray.js`. The
   code is right for the spec delta (the plan is reviewed before it is committed), so the requirement is what is wrong.
   Fix, no code: replace "start or resume a reviewer" with "start or resume an evaluator or a final reviewer", and in
   its scenario "a reviewer returned" with "an evaluator or final reviewer returned". Put the whole requirement under
   `## MODIFIED Requirements` in the archived delta too, so the synced spec stays base plus delta. While there, "the
   evaluator SHALL come before the skeptic" in "Order and budgets" reads better as "before the final review".

2. [contract] `lib/next/replay.js` against "The replay explains itself", which says the replay "SHALL state what it
   infers and leaves out". This change added two inferences that its stated list does not hold: a passed setup check
   (`withInferred` adds a `gate.result` `phase:setup`) and a design round limit of 2 (`LIMITS.design`). Probe:
   `INFERENCES.budget` is "the limits are taken to be 3 evaluator and 2 final refusals", and no entry names the setup
   check. The next generated `docs/next-replay.md` will omit both. Fix, two strings in `INFERENCES`: add
   `setup: 'the setup check is taken to have passed'`, and make `budget` read "the limits are taken to be 2 design,
   3 evaluator and 2 final refusals (the default speed)". `docs/next-replay.md` is generated from private logs and is
   not edited by hand. (The design `Fix before merge` inference is covered by the existing `notes` entry.)

Both were there to be found earlier, and I missed them. I listed the replay gap as a non-blocking suggestion from
evaluation-1.md on without reading it against the binding requirement, and I did not check requirement 1 at all when
`next` began to spawn the design reviewer. By the finding classes of this role, both block.

### Critical Path

Only the two change requests above. Neither is a fault in what `next` does for a run: one is a requirement that is too
wide, the other two missing lines in the replay's own description. Recommendation for the owner: this is past the
round budget, so decide between one more round for these edits (the second changes `lib/`, so the test gate runs
again) and passing the evaluator gate as it is, with both as a follow-up ticket.

### Non-blocking Suggestions

- `lib/next/replay-explained.js`: the entry that ends "next leaves this to planning" is now out of date.
- "A step that keeps producing nothing SHALL end in `raise`" holds for a `run` action that leaves no record only
  through the orchestrator's own blocker rule (`design.md` states it).
- `origin/main` has moved by two commits; I did not merge it or review against it.
