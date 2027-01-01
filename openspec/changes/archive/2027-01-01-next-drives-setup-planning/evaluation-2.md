## Evaluation Report — EVAL_CYCLES=1 (evaluation-2.md)

Reviewed `6b921362...545d4e79`, reading the changes since `02c1ce51`. Gate `test` (`npm test`): REUSED stored pass
(`gate.reused`, key `v1:7fdcd696...`); the log `gate-logs/test-1798802362841-3138297.log` ends
`228 of 228 files passed, 0 failed, 0 not run`, `exit status: 0`.

### The five change requests of evaluation-1.md

1. Config never read: fixed. `facts.js` reads the file as written; the tests cover a non-default `changeDir`, the base
   branch and an unreadable config.
2. Plan outside `openspec/`: fixed for planning, but the fix brings in the defect below.
3. Answer lost after a step record: fixed (`plan.js` `lasting`), with tests for `halt`, `extend-design-gate` and a
   verified `proceed-to-execution`.
4. Source of `Speed:`: fixed (`premise.md`, 187 words), with a test.
5. `design.md` "No plan": fixed.

### Carried plan fixes (CON-370)

- F1: yes (`test/next-plan.test.js`, passed).
- F2: yes (`test/next-plan.test.js`, passed).

### Phase 1: Spec Review — FAIL

Issues: a regression in building for `--spec none` projects (below). The rest of the ticket's "Done when" is met,
except the five helio tickets, which cannot be met before the merge.

### Phase 2: Code Review — FAIL

Issues: change request 1.

### Phase 3: UI Review — N/A

### Overall: FAIL

### Change Requests

1. [behaviour] **A `--spec none` project's `spec/` folder is no longer code.** `lib/next/facts.js:58-61` and `:267`
   exclude the derived planning root from every code comparison. For kind `none` the default `changeDir` is
   `spec/changes/<CHANGE_NAME>`, so the root is `spec`, which is also where RSpec and others keep tests. My earlier
   change request 2 pointed at `changeRoot`; that suggestion was too wide.
   Probe (`{"specProvider":{"kind":"none"}}`, real scripts): the executor commits `spec/models/a_spec.rb`; `done`
   answers "code committed on the branch" is missing, `next` answers `resume executor` ("the executor committed no
   code"), and after a later commit under `spec/`, `changedSince` is `false` and `hasCode` is `false`. The control
   `src/b.js` answers `done`, `spawn evaluator`, `true`, `true`. So a test-only ticket cannot get past building, and a
   test change after a review does not ask for a new one. `next` on `main` counted `spec/` as code.
   A `changeDir` outside the `<root>/changes/<CHANGE_NAME>` shape is wider still: `src/plans/<CHANGE_NAME>` gives root
   `src`, which hides all of the source (from the same derivation, not probed).
   Fix: keep the whole-root exclusion for `openspec` projects only; otherwise exclude just the change folders
   (`place.changes`) in `code`, in the `root` handed to `check-gate-verdicts.sh` (`:297`, `:313`), and preferably in
   `planningChanges`, so that a test edit does not satisfy `revise`. Add a test with a `--spec none` project where an
   executor commits only under `spec/` and `done` accepts it, and a later commit there counts as changed.

### Non-blocking Suggestions

- Those of evaluation-1.md still stand (the "Workflow State" sentence, `BRANCH_PR_NOTE`, the replay inferences, the
  comment in `lib/ui/ticket-text.js`, `CHANGE_DIR` for an archived folder).
- Outside this change: the delivery and merge scripts already pass the derived root (`spec` for `--spec none`) to
  `check-gate-verdicts.sh`, so a change under `spec/` does not make a review stale there. That deserves its own ticket.
