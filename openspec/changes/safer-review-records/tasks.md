## 1. Record the worktree state (design D1, D2)

- [x] 1.1 Red first: tests in `test/verdict-findings.test.js` (or a new `test/verdict-clean.test.js`) for: clean with report, evidence and `workflow-state.md` in the change folder; dirty with an uncommitted source edit, an untracked file, an uncommitted spec delta at final (clean at design), a hidden-flag file; absent skip-worktree file is clean; measured in the run's worktree when the caller stands elsewhere; caller `clean=true` ignored; failing git records not clean; auditor verdict never refused by the measurement
- [x] 1.2 Implement in `lib/verdict-findings.cjs`, `emit-event.sh`, `lib/gate-records.cjs` (shared `dirtyReason`)
- [x] 1.3 `lib/verdict-repeats.cjs`: ignore `clean`/`dirty` for identity, with a test

## 2. Gate and next (D3, D4)

- [x] 2.1 Red first in `test/scripts/check-gate-verdicts.test.sh`: unclean PASS/CONFIRM refused, no record refused, owner's verified answer clears it, a CONFIRM with `record` findings and a clean record still passes, stack member without record refused
- [x] 2.2 Implement in `lib/gate-verdicts.cjs` and the message in `check-gate-verdicts.sh`; add `clean` to the shared test fixtures
- [x] 2.2a Red first: `stack.md` carries a member's "own final gate" line for an unclean or unrecorded CONFIRM, and `refused-in` says "that does not count" for an unclean or unrecorded evaluator PASS and final CONFIRM with a good report; then `lastFinal`, `refusedIn`, both messages, the `check-stack-readiness.sh` comment and `docs/ticket-stacks.md` (the `stack.md` line is tested at `stack.cjs final`, which `stack.sh` writes it from)
- [x] 2.3 Red first: `concertino next` asks for the review again on an unclean or unrecorded passing verdict; implement in `lib/next`
- [x] 2.4 `lib/next/replay.js` inference and the matching line in `docs/next-replay.md`

## 2b. Where a change folder is, and a new report per review (D1, D3)

- [x] 2b.1 Red first: an untracked `src/ticket.md` with a modified `src/a.js` records `clean: false`; a real change folder with only planning files records `clean: true`, an archived one too; no config exempts nothing and says why; a record finding under a planted `ticket.md` is refused
- [x] 2b.2 One change-folder resolver for the clean measurement and `onChangeList`
- [x] 2b.3 Red first: the same report emitted clean more than 60 seconds after a not-clean passing verdict does not count, also with other findings or `head_sha`, another spelling of the path, or a copied file; a new review with a new report counts
- [x] 2b.5 Red first: the same report emitted clean after a second `run.start` does not count, through the gate check, `stack.cjs late-refusal` and `stack.cjs final`; the search covers the whole log in every reader (`refusedIn` too); the rule's wording in `core/scripts/README.md` and the `gate-verdicts.cjs` header says so
- [x] 2b.4 One "why it does not count" function used by `judge`, `lastFinal` and `lib/next`

## 3. Silent git failures (D5)

- [x] 3.1 Red first: a test per changed row of the D5 table with a `git` that exits non-zero and prints nothing
- [x] 3.2 Implement; re-verify both lists in D5 and report differences

## 4. squash-branch.sh (D6)

- [x] 4.1 Red first in `test/scripts/squash-branch.test.sh`: rename into the change folder, submodule move with `ignore = all`, failing listing
- [x] 4.2 Implement

## 5. Roles, docs, render

- [x] 5.1 Role text per D7; README/docs lines that describe the verdict gate, including D4's advice to sync when open runs have landed
- [x] 5.2 Render this worktree (`concertino sync --config=<main>/concertino.config.json --out=<this worktree>`)
- [x] 5.3 Full suite (ask the orchestrator first while CON-330 is unmerged): run through the configured gate after main was merged in, 221 of 221 files passed
