## Skeptic Report — design gate (round 2, skeptic-design-2.md)

### What I verified (with evidence)
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md`, the spec delta and the round 1 report (`prior-reports.sh`: `READY count=1`). `openspec validate next-checks-planning-files --strict`: valid. HEAD 19b076f6; only the change folder is untracked.
- `git diff db83bc92 17529bf0` over the change folder: the edits since round 1 are Decision 5, the reworded first risk, the auditor sentence and scenario in the delta, and tasks 1.4 and 2.4.
- `lib/next/decide.js`: `listDue` returns null on `archivedSince` with no executor condition, and `hit` calls only `state.recordProblem`. `lib/next/facts.js` passes that through to `recordProblem`, which resolves links. Both ticket defects are real, and Decisions 1 to 3 cover them.
- `lib/next/planning.js`: `onDisk` hashes a link's target text, so a replaced `openspec/config.yaml` is listed and an `lstat` rule refuses it. `NOT_PLANNING` drives `excluded`, so adding the auditor report there removes it from the list.
- Tests: `test/next-decide.test.js:506` is the expectation that changes; line 507 and the archive test in `test/next-run.test.js` have no executor return and keep their result.
- Ordinary path: the orchestrator's Delivery steps after `finished` (`core/roles/orchestrator.md` steps 0 to 3, and the `specArchive` block in `lib/cli/render.js`) archive the folder and fill spec Purposes. Moves are paired (Decision 2), spec edits are skipped (Decision 4), `workflow-state.md` and reports are excluded, and the task list keeps its Standing Constraints rule.

### Stated selection criterion
"**Goals:** the four `Done when` lines of the ticket, with a few lines of code." (and, in Decision 1, "The alternative, comparing git modes inside `planning.js`, needs more code for the same answer.")

### Prior change requests
- skeptic-design-1.md #1: "[behaviour] The design keeps the list check alive after an archive but does not account for the auditor's report, which is written into the archived change folder afterwards. [...] Required: say in `design.md` and the spec delta that the auditor's report is a report, not a planning file (for example add `auditor-report` to `NOT_PLANNING` in `lib/next/planning.js`), and add a task and test for this sequence (list applied, archive, auditor report present and auditor returned, expect `delivery`, not a review)." — RESOLVED. `design.md` Decision 5; the spec delta ("The reviewers' reports, the auditor's included, are not planning files" and the scenario "The auditor reported after the archive"); tasks 1.4 and 2.4, with 2.5 requiring each new test to fail without its fix.

### Criterion drift
Unchanged.

### Verdict: CONFIRM

### Non-blocking notes
- The disclosed base-merge risk remains: an `--update-base` merge can bring other tickets' archived folders, and a `next` asked afterwards (a re-attached session) would ask for one more review. It fails closed and is not the ordinary path the ticket names. The executor may narrow the list check to this change's own folder plus non-`changes/` paths only if that stays within the "few lines" goal; no change is required.
