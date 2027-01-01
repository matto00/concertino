## Context

`lib/next/decide.js` checks, after a list was applied, that every planning path changed since the confirmation may be
named by a `record` finding. `recordProblem` resolves links, so a link to an allowed file passes; `check-since` refuses
it first by its git mode. And `listDue` returns null once the change folder is archived, which drops the check.

## Goals / Non-Goals

**Goals:** the four `Done when` lines of the ticket, with a few lines of code.

**Non-Goals:** changing `verdict-findings.cjs` or any gate script; checking more than the list step does today.

## Decisions

**1. Regular file, in `facts.js`.** `state.recordProblem` refuses a path whose `lstat` is not a regular file, before it
calls `recordProblem`. Same rule and words as `check-since`, without touching the contended file. The alternative,
comparing git modes inside `planning.js`, needs more code for the same answer.

**2. An archive move is not a change, in `planning.js`.** `planningChanges` pairs a file of `openspec/changes/<name>/`
that is gone with the file at the same relative path under `openspec/changes/archive/<YYYY-MM-DD>-<name>/` that the
older tree did not hold. Same content (the task list without its Standing Constraints section, as now): neither path is
listed. Different content: the archived path is listed, and the list check judges it there. No copy: the old path stays
listed and is refused as missing.

**3. The check survives an archive, in `decide.js`.** An archived folder suppresses the list only while no executor has
returned since the confirmation, whatever the outcome (today's behaviour for a list that was never applied). A run that
ended in `error` or `empty` may have edited and archived, so the list stays due: the executor is resumed, and the run
after it is checked.

**4. Binding specs after an archive.** `openspec archive` merges the deltas into `openspec/specs/`, which a record
finding may not name. When the folder was archived since the confirmation, the list check skips paths under
`openspec/specs/`. Otherwise the orchestrator's own archive would ask for a review. The gate scripts judge binding specs
against the reviewed commit (`lib/spec-review.cjs`, CON-329), and uncommitted spec edits keep the tree dirty.

**5. The auditor's report is a report.** The auditor writes `auditor-report.md` into the change folder, which after
Delivery is the archived one. `planning.js` adds it to `NOT_PLANNING`, beside the other reviewers' reports. Without
this, asking `next` after the auditor returned would send a finished change back to review. No gate reads the file.

## Risks / Trade-offs

- The list check does not judge `openspec/specs/` after an archive. `next` still runs the gate scripts, so a committed
  hand edit of a binding spec leaves the final review not covering the code, and `next` asks for a review.
- `check-since` also requires a regular file at `HEAD`. A link committed inside a change folder and put back in the
  worktree without a commit is not seen by `next`. No `Done when` line asks for it.
- A base merge after the archive that brings other files under `openspec/` would ask for one more review if `next` were
  asked then. This fails closed.

## Planner Notes

Self-approved: no new dependency, no interface change, scope as ticketed.
