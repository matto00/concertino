# CON-371: `next` checks every planning file changed after a review, links and archives too

## Description

After a confirmation's `Fix before merge` list, `concertino next` accepts only the changes that `check-since` accepts.

**Why:** `next` replaced a stricter rule. Two kinds of change to planning files now reach the merge without a new review. Code and requirements are still caught by the gate scripts. Reproduced on the CON-341 branch at cad38abe, in a throwaway repository.

## Done when

* When `openspec/config.yaml` is replaced by a symlink to the change's own `design.md` after the confirmation, `next` asks for a new review. (fails today: it answers "finished")
* When `ticket.md` is edited and the change folder is archived in the same executor run, `next` asks for a new review. (fails today: it answers "finished")
* A folder that was only moved to the archive, with its files unchanged, still counts as finished.
* An edit that the list may make, such as one to `design.md`, still counts as finished.

## Must not

* Let `next` pass a gate.
* Ask for another review on the ordinary path, where the orchestrator archives after `next` answered "finished".

## Agent notes (as of cad38abe, not binding)

* `lib/next/decide.js`: the list check calls `state.recordProblem(p)` alone. `check-since` in `core/scripts/lib/verdict-findings.cjs` first requires a regular file (mode 100...), and `recordProblem` resolves links before it judges.
* `lib/next/planning.js`, `archivedSince`: when it is true, `listDue` is null and no planning file is checked. One idea: compare the moved files at their archived path.
* `test/next-decide.test.js` has a test that expects "finished" after an archive; it needs to change.
* Prefer a change in `lib/next`: `verdict-findings.cjs` is contended by other open work.
