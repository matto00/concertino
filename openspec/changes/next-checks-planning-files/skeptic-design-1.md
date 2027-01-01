## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- `ticket.md`, `proposal.md`, `design.md`, `tasks.md`, the spec delta; `openspec validate next-checks-planning-files --strict` reports valid. `prior-reports.sh`: `READY count=0`.
- The two defects are real in the code at 19b076f6: `decide.js` calls only `state.recordProblem` (which resolves links), and `listDue` returns null on `archivedSince`.
- Decision 1 covers the link case: `planning.js` hashes a link's target text, so the replaced `openspec/config.yaml` is listed, and an `lstat` rule refuses it.
- Decisions 2 and 3 cover edit-plus-archive, the pure move and the allowed `design.md` edit. The expectation at `test/next-decide.test.js:506` is the one that changes; line 507 and `test/next-run.test.js:246` have no executor return and keep their result.
- Decision 4: `spec-review.cjs` accepts an archive's merge of deltas and marks any other binding-spec edit stale, and `facts.js` turns that into `covered=false`, so skipping `openspec/specs/` in the list check does not open a gate.
- `recordProblem` on an archived folder (scratch fixture): `design.md` answers `""`; `auditor-report.md` answers "not the change's own proposal, design, tasks, report or evidence".
- `auditor-report.md` is written to `<change-dir>/` (`core/roles/auditor.md:437`), is not ignored (`git check-ignore` exit 1), and does not match `NOT_PLANNING` in `lib/next/planning.js`.

### Stated selection criterion
"**Goals:** the four `Done when` lines of the ticket, with a few lines of code." (and, in Decision 1, "The alternative, comparing git modes inside `planning.js`, needs more code for the same answer.")

### Verdict: REFUTE

### Change Requests
1. [behaviour] The design keeps the list check alive after an archive but does not account for the auditor's report, which is written into the archived change folder afterwards. Input: a confirmation with a `record` finding; the executor applies it and returns; `next` answers `finished`; the orchestrator archives; `pr`; the auditor is spawned, writes `openspec/changes/archive/<date>-<name>/auditor-report.md`, and returns its verdict; `next` is asked (a re-attached session, or any ask during delivery). Under Decisions 2 and 3 `planningChanges` lists the report as a new path, `recordProblem` refuses it, `hit` clears `complete`, and `next` sends the change back to the evaluator and final review. Today it answers `delivery` (`decide.js`, `complete && ... 'pr' || 'auditor'`), and `listDue` is explicitly written to stay usable once the auditor has reported. Nothing that a review covers changed, and this is the ordinary path the ticket's "Must not" names. Required: say in `design.md` and the spec delta that the auditor's report is a report, not a planning file (for example add `auditor-report` to `NOT_PLANNING` in `lib/next/planning.js`), and add a task and test for this sequence (list applied, archive, auditor report present and auditor returned, expect `delivery`, not a review).

### Non-blocking notes
- `design.md` Risks, first bullet: "left to the gate scripts, not to `next`" understates it. `next` runs those scripts in `facts.js`, and a committed hand edit of a binding spec makes `covered.final` false. Rewording would be clearer.
- The base-merge-after-archive risk is disclosed and fails closed; no change asked.
