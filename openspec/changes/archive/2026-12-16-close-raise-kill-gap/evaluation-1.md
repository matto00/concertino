## Evaluation Report — Cycle 1 (evaluation-1.md)

Reviewed head: `381ca3bc22b90c08e34afd9cab371c2b1f1fed07`. Base, resolved live: `baddb9ab32b0afe0eb95797d64d6652e6d9fe24f`.
The review began on 16be652. The diff 16be652..381ca3b only touches `evidence/` and `files-modified.md`, so test runs made on 16be652 cover the same script and suites. The full chain, mutants, probes and slow runs were made on 381ca3b.

### Phase 1: Spec Review — FAIL

| Criterion | Result |
| --- | --- |
| 1 one timeout for a kill after the raise | **Not met** for an oversized question when an earlier oversized question of the ticket is already closed (CR 1) |
| 2 nothing for a kill before the raise | Code is right by reading. **The suite does not test it** (CR 2) |
| 3 no timeout after a recorded answer | Met |
| 4 a test that fails on main every time | Met: base script gives 51 failing checks, the held-gap cases among them |
| 5 W7.5 reliable without a longer sleep | Met: W7.4/W7.5 are unchanged and kill at once; the same window is held open deterministically by `held gap big` |

On criterion 5: W7.5 not failing on the old script in 60 local runs means the load run alone proves nothing about it. The proof is `held gap big`, which is W7.5's case with the window held open: red on base, green here.

Scope, tasks, `files-modified.md`: no issues. Constraints C1 to C5: honoured.

### Phase 2: Code Review — FAIL

Gates, all run by me, serially, under nice 19:

- New suite on the branch: 101 passed, 0 failed. Against the baddb9a script: 53 passed, 51 failed (expected red).
- Waiter suite 30/0, escalation-raise-wait 29/0, escalation-loop 75/0, emit-event 246/0, `answer-targets-old-render.test.js` 7/0.
- Full `npm test` chain, split: 60 parts, every exit code 0.
- `openspec validate close-raise-kill-gap --type change`: valid.
- Mutations re-run on copies: trap-after-the-raise, flag-not-writing-phase, no-log-check, trap-reset-before-answered. All caught, same counts as `evidence/mutations.txt`.

Points asked about:

- **Sleeps**: no result depends on one. Sleeps only pace bounded waits that fail loudly.
- **Slow CI**: pinned to 2 cores shared with 3 busy processes, the new suite passed 3 of 3 (37 to 42 s) and the waiter suite 2 of 2. Not run on a real CI runner.
- **`--wait-only` / `--raise-only`**: same events, output and exit status on both scripts for raise, wait killed while polling, single answer, sub-answers and deadline.
- **Two copies**: byte-identical.
- **Anchors**: changing the `discard_stale_answer` line, the `AWAIT_OWN=1` line or the poll loop each makes the suite exit 1 with a named anchor failure. Not vacuous.

Issues: CR 1 and CR 2.

### Phase 3: UI Review — N/A

### Overall: FAIL

### Change Requests

1. **A killed oversized question can still lose its timeout.** `core/scripts/emit-event.sh:1306-1314` (`log_state`).
   While `OWN_RAISE_N` is unset, the check tracks "the latest raise without an id", but `closed` is never reset when a later such raise is seen. The closing event of an *earlier* oversized question then counts for the new one: `log_state` prints `closed`, and the handler exits 1 without a timeout. This is the defect of the ticket, and it breaks the spec's "applies equally to ... oversized escalations".

   Reproduced 10 of 10, with one earlier oversized question already timed out on the same ticket:
   - signal to the process group while the first node after the raise runs: 5 of 5;
   - signal to the script alone, with a leftover `answer.json` (node then runs inside `discard_stale_answer`): 5 of 5.

   Log each time: `raised, timeout, raised`. Without the earlier question the timeout is written.

   Fix: in the raised branch, reset `closed` when `id == ""`, `n == 0` and the line is the one now tracked, for example after line 1308: `if (id == "" && n == 0 && track) closed = 0`. With that line on a copy, the same 10 runs all gave `raised, timeout, raised, timeout`. Copy the change to `scripts/concertino/emit-event.sh`. Add this case to the new suite, red on the current head first.

2. **No test fails when a kill before the raise writes events (criterion 2).** `test/scripts/escalation-kill-window.test.sh:296` and `:314-316`.
   Mutant: in `on_kill`, replace `before)  exit 1 ;;` with `before)  KILL_PENDING=1; return 0 ;;`, so that a kill before the raise writes the question and a timeout. The suite still passes 101 of 101.
   Cause: the sweep accepts either `0/0/0` or `1/1/0` at every point, and the "had points before the raise" check is satisfied by lines before the trap is installed, where bash simply dies. The same holds for `points()` at `A_ID`.
   Fix: for points after `trap on_kill TERM INT` and before `AWAIT_PHASE=writing` takes effect, require `0/0/0` and exit status 1. Allow `1/1/0` only from the append on. Order them by the recorded execution order, not by line number, because `append_raise` sits above the trap in the file. Add the mutant to `evidence/mutate.py` and `mutations.txt`.

### Non-blocking Suggestions

- `escalation-kill-window.test.sh:296`: `R_BEFORE_OK` is never set. `:22,154`: `PIDS` is filled and never read. Remove both.
- `:338-343` (leftover answer) and `:356` (answered by the command) do not check `FIRED`. If the signal were never sent, the harness's own TERM would give the expected tally. Other cases cover the same lines today, so this is only a guard for later edits.
- `:394`: `child` is read as soon as `reached` exists, which can be before its content is written; the "held node is dead" check is then skipped silently. Write the file under another name and rename it.
- `:156`: the comment says tenths of a second; the step is 0.02 s.
- `evidence/load-runner.sh` and `chain-runner.py` hold absolute paths of this machine and will not run elsewhere.
