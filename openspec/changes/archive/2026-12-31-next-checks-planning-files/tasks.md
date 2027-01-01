## 1. Fix

- [x] 1.1 `lib/next/facts.js`: `state.recordProblem` refuses a path that is not a regular file on disk
- [x] 1.2 `lib/next/planning.js`: an unchanged file moved to the archive is not a change; a changed one is listed at its archived path
- [x] 1.3 `lib/next/decide.js`: keep the list check after an archive once an executor returned; skip `openspec/specs/` then
- [x] 1.4 `lib/next/planning.js`: `auditor-report.md` of a change folder is not a planning file

## 2. Tests

- [x] 2.1 `test/next-run.test.js` (real git): the link to `design.md` and the edited `ticket.md` with archive each lead to a review
- [x] 2.2 `test/next-run.test.js`: a pure move and an allowed `design.md` edit with the move stay `finished`, as does the orchestrator's archive (with a spec merge) after `finished`
- [x] 2.3 Update the expectation in `test/next-decide.test.js` that expects `finished` after an archive with a refused path
- [x] 2.4 `test/next-run.test.js`: list applied, archive, auditor report written and auditor returned: delivery, not a review
- [x] 2.5 Show that each new test fails without its part of the fix
