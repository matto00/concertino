## Evaluation Report — EVAL_CYCLES=0 (evaluation-1.md)

Reviewed commit: 308b226d60a2484b77b425f2145c6775e4c41406, diff base 183a72e9eaf5da07370bf50ff699971992eaa6d7 (resolved live).

### Phase 1: Spec Review — PASS
Issues: none blocking.

- Done when: listing order and reasons, derived states, the six commands, mandatory reasons, concurrent `next`, claim lapse, atomic write, unreadable-file error, `fleet --json` field and the fleet-driver skill are all present and tested. The "helio night" criterion is out of this PR by the split criterion; the PR body must say it is still to be checked.
- Must not "start a lane, or run a command found in it": `dispatchCheck` runs only the project's own `scripts/concertino/follow-up-policy.cjs` with a validated ticket id and no shell. Gate text is never executed.
- Must not "let the queue clear a gate": `gate.met` is the queue's own wait condition; no concertino gate, verdict or script reads the queue.
- Must not "store status in the file", judged directly: no `state` is written. `claim` and `refused` are stored. `refused` does drive a `held` reading, so it was examined: it is a dated record of one answer from an external check that a read is not allowed to run, the reason says when it was seen ("refused at HH:MM"), `next` never trusts it (`lib/cli/queue.js`, `claimStep` evaluates with `refused: null`), and a pass clears it. It does not track the run or merge lifecycle: landed, live and claimed all take precedence in `evaluate`. The ticket's own design draft also asks for the entry to stay "with the reason". Judged within the Must not. Accepted consequence: after the owner unparks a ticket, reads show `held` (with the old time) until a `next` with a free lane checks again.
- Driver conditions: silent runs stay listed (queued and unqueued, `running` and `needs-you`) and do not count as busy; the required naming cases are in `test/queue-state.test.js`; refused handling is as above.
- `git diff --name-only` over `core/`, `scripts/` and `adapters/` is empty, so `stack.sh`, `lib/stack.cjs`, `check-merge-readiness.sh` and rendered copies are unchanged.
- Scope: shared-file edits are small and local. The added lines contain no home paths or e-mail addresses.
- Tasks are marked done and match the code. `CONSTRAINTS` is empty.

### Phase 2: Code Review — PASS
Issues: none blocking.

- Gate, run fresh in the worktree (`nice -n 19 taskset -c 0,1,2 npm test`): exit 0; node tests 4926 pass, 0 fail, 0 skipped, and the shell suites after it passed. No `gates.json` exists here, so `run-gate.sh` was not used.
- Read `lib/queue/file.js`, `lib/queue/state.js`, `lib/cli/queue.js`, the shared-file diffs and the four new test files. Clear separation (file / derivation / commands), reuse of `computeRunEnd`, `reduce`, `escalationOf` and `readTicketDoc`, errors surface at the boundary, control bytes are stripped from text output.
- Tests use temporary directories only and cover real concurrent processes and SIGKILL at five write points.
- No skipped commit hook was disclosed or found to be disclosed as needed.

### Phase 3: UI Review — N/A
Issues: none.

### Overall: PASS

### Non-blocking Suggestions
- `openspec/changes/concertino-queue/design.md` D6 still says the refused reason reads "Refused by queue next at ..."; the code prints "refused at HH:MM" (as the Driver conditions section of the same file says). Align the D6 sentence.
- `lib/cli/fleet.js` `buildSnapshot` also computes the queue (including a `git log`) for the plain table `fleet`, which does not render it.
