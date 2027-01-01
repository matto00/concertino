- `lib/next/facts.js` — a path that is not a regular file on disk is one a record finding may not name
- `lib/next/planning.js` — an archive move is not a change; `auditor-report.md` is not a planning file
- `lib/next/decide.js` — the list check survives an archive once an executor returned; binding specs are skipped then
- `test/next-run.test.js` — real-git tests for the link, the edit with archive, the pure move, the orchestrator's archive and the auditor's report
- `test/next-decide.test.js` — the expectation after an archive with a refused path

Bugs and root causes (confirmed by removing each part of the fix and seeing its test fail):

- A link to an allowed file passed: `recordProblem` resolves links before it judges (`lib/next/facts.js` layer).
- An edit made in the run that archives passed: `listDue` returned null for any archive (`lib/next/decide.js` layer).

| removed | failing tests |
| --- | --- |
| `facts.js` change | link to `design.md` |
| `decide.js` change | edited `ticket.md` with archive; the `next-decide` archive expectation |
| auditor report in `NOT_PLANNING` | auditor report in the archived folder |
| move pairing | pure move; orchestrator's archive; auditor report |

Final review, round 1:

- `lib/next/decide.js` — an archive ends the list only while no executor has returned, whatever the outcome
- An edit and archive by a run that returned `error` or `empty` passed: the archive clause counted only returns with a
  result (`lib/next/decide.js` layer). With the old clause put back by `git apply -R`, both new tests in
  `test/next-run.test.js` fail (116 of 118 pass); with the fix all 118 pass.
