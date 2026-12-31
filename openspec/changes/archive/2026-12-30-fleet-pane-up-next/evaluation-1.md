## Evaluation Report — EVAL_CYCLES=0 (evaluation-1.md)

Reviewed commit b1c11d0c33331e801282ced54f23174191e00909 against base 54a4990.

### Phase 1: Spec Review — PASS

Issues: none.

- "Up next" shows ticket, title, state and reason. On this project's real queue, the worktree's `queueView` over
  `fleet --json` gave the same 34 rows, in the same order with the same states and positions, as `queue --json`. None
  was untitled. 12 rows show while the list is closed (live rows and the first five planned); the rest are one button
  away, in the CLI's order.
- Self-update: the queue is part of the poll fingerprint, covered by the queue-only redraw test.
- Older concertino, empty queue, unreadable queue and unexpected shape each draw one line and keep the lanes.
- Long titles and reasons wrap (checked from element properties, not from a drawn terminal).
- Must not: the only new control shows or hides entries. The draft-an-answer buttons and the CON-340 driver-ruling
  display are not in the diff.
- `CONSTRAINTS` is empty.

### Phase 2: Code Review — PASS

Issues: none blocking.

Gates:

- `npm test` through `run-gate.sh`: REUSED for this commit. The stored log shows `npm test`, 195 of 195 files passed,
  0 failed, exit status 0.
- `claude plugin test .`: 298 pass, 0 fail, 6 files (run now).
- `tsc -p .` (TypeScript 5.9.3, scratch copies of head and base with the same plugin types): 6 errors on each, the
  same set, all `CommandRunInput` in `hooks/fleet-pane/refresh.test.ts`. The change adds none.

Other checks:

- Fail soft in the CLI: with the load of `../queue/state` forced to throw, `buildSnapshot` still returned the runs and
  put the message in `queue.error`.
- The title fallback in `view()` works on row copies. `place`, `next` and `tidy` write queue entries, not view rows.
- `queueView` handles every wrong shape tried by the tests without throwing.
- No local machine paths in the committed diff. Canonical standards: none configured.

### Phase 3: UI Review — N/A

No UI review is configured for this project. The pane was not looked at in a running Claude Code session.

### Overall: PASS

### Non-blocking Suggestions

- Task 3.3 says the type check passes. It has 6 errors that exist without this change; say so in the PR body.
- Task 1.2 (the moved `require`) has no test. It was checked by hand in this review.

### For the owner (not settled by the ticket or the queue design)

- The closed list shows every live row and five planned rows, with "N more" for the rest.
- The list sits above the selected lane's detail, so long reasons push the detail down.
- Wording of the header and of the older and unreadable lines; the plan note is left out.
- The list is also drawn in the inline placement.
- A project that has never used the queue sees "the queue is empty".
- Layout at the normal dock width is worth one look in the live pane.
