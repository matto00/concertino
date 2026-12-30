## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed commit b1c11d0c33331e801282ced54f23174191e00909 against live base 54a4990f9574cc29419d4f4b391c1341ab853c69.

### What I verified (with evidence)

Gates
- `run-gate.sh CON-337 test`: REUSED for this commit; the stored log shows 195 of 195 files passed, 0 failed, exit status 0.
- `run-gate.sh --spot-check CON-337`: ran the suite again, 195 of 195 passed, `SPOT-CHECK PASS test`.
- `claude plugin test .`: 298 pass, 0 fail, 6 files.
- Can the new tests fail: in a scratch copy of HEAD I removed the queue from the poll fingerprint and removed the title fallback in `view()`. Two plugin tests failed (fingerprint and queue-only redraw) and `test/queue-state.test.js` failed.

Acceptance criteria
- AC1, ticket, title, state and reason in the order and states of `concertino queue`: `upNext` in `hooks/fleet-pane/render.tsx` draws the rows of `queueView` without sorting or deriving anything. On this project's real queue, the worktree's `queue --json` and `fleet --json` agreed on all 34 rows (order, state, position, title, reason, ignoring relative ages), and `queueView` returned the same 34 tickets, states and positions. No row was untitled. The closed list holds 12 rows (live plus five planned); `▸ N more` shows the rest in the given order.
- AC2, updates by itself: `refresh` puts the queue in state and in the fingerprint; covered by the queue-only redraw test, shown above to fail without it.
- AC3, older concertino, empty queue, unreadable queue: `kind: none`, an empty `rows` and `kind: error` each draw one line, not in the error colour, with the lanes kept. A concertino with no `fleet` command at all still shows the existing upgrade line.
- AC4, long titles and reasons: both use `wrap="wrap"`; position and state columns are fixed and the title column grows. Checked from element properties and the tests, not from a drawn terminal.
- Must not: the only new control toggles the key `queue` in `openGroups`. No queue write exists in the pane. The draft-an-answer code is not in the diff.

Fail soft
- `queueView` cannot throw on the shapes tested. `readQueue` rejects duplicate ticket ids and unqueued runs are merged by id, so row keys do not collide. `queueOf` in `lib/cli/fleet.js` now loads the queue module inside its `try`. A state written before this change has no `queue` field and draws nothing.

UI gate: not configured for this project, so no screenshots were taken.

### Verdict: CONFIRM

### Non-blocking notes

For the owner
- On today's queue the closed list is roughly 66 wrapped lines at 40 columns, 42 at 60 and 32 at 100 (estimated from text lengths). Because it sits above the selected lane's detail, the detail and its draft-an-answer controls are now well below the fold. Options: cap the reason length, fewer planned rows, or the list after the detail.
- The pane was not looked at in a running Claude Code session. Look at the dock layout once.
- Also unsettled by the ticket or the queue design: the five-row cut, the header and the older and unreadable wording, the plan note left out, the list also drawn inline.

Other
- The moved `require` in `lib/cli/fleet.js` has no test of its own.
