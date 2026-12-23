## 1. Script

- [x] 1.1 Add `core/scripts/await-commit.sh` (design decisions 1, 4, 5, 6), executable, with a header matching sibling scripts
- [x] 1.2 Add its rendered copy `scripts/concertino/await-commit.sh` the way the drift gate expects, and a row in `core/scripts/README.md` (and its rendered copy)

## 2. Delivery instructions

- [x] 2.1 Add the commit-wait subsection to Phase 3 of `core/roles/orchestrator.md` and reference it from the squash, archive and report-commit steps (design decisions 2, 3, 7, 8), including the sentence that overrides the "Long commands" re-run bullet for Delivery commits

## 3. Tests

- [x] 3.1 Add `test/await-commit.test.js` with the cases in design decision 9
- [x] 3.2 Show each of the two assertions is load-bearing: with the HEAD check removed (and separately the status check) from a temporary copy, the matching case goes red; record the output in the report
- [x] 3.3 AC1 exercise through the real harness tool: in a scratch repo (in the session scratchpad) with a `pre-commit` that sleeps a few seconds longer than a short explicit per-call timeout, follow the new Delivery text literally (`start`, launch line, `wait` until a result), once with a passing and once with a failing hook; record the calls and output in `ac1-demonstration.md` in this change directory. State there what stays unproven: a full orchestrator Delivery in a consumer repo, and codex and opencode behaviour
- [x] 3.4 Run the gates (node tests, then shell suites in chunks, foreground, under the resource rule)

## Standing Constraints
