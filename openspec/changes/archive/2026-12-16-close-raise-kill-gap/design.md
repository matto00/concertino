## Context

Line numbers are those of `core/scripts/emit-event.sh` on baddb9a. `--await` writes `escalation.raised` (1251), then starts two or more node processes (`discard_stale_answer`, `raise_info`, the sub-question count), and only then runs `trap on_kill TERM INT` (1317). Until then TERM has its default effect: bash dies at once and nothing is recorded.

There is a second gap at the other end. `try_resolve_from` runs `trap - TERM INT` (1081, 1120) and then starts node processes before it writes `escalation.answered`. A kill there records neither event.

## Decisions

### Decision 1: the handler is installed before the raise, and a phase variable tells it what is true

`--await` only: `trap on_kill TERM INT` runs after the id is made and before `write_escalation_raised`. `AWAIT_PHASE` has four values:

| Phase | Set | What a TERM/INT does |
| --- | --- | --- |
| `before` | with the trap | exit 1, nothing written |
| `writing` | in the line before the append | remember the signal (`KILL_PENDING=1`) and return |
| `raised` | after a successful append | close the question (Decision 2) |
| `waiting` | just before the poll loop | close the question, taking a stored answer first (Decision 2) |

All places that append the raise line go through one function, `append_raise <line>`. It is also where a remembered signal is acted on: after a successful append it sets `raised` and, if `KILL_PENDING` is 1, calls the handler. After a failed append it sets the phase back to `before`, so a remembered signal, like the failed write, ends in exit 1 with nothing written. `write_line` is shared with other events, so its raise call must go through the same function without changing it for other kinds. For `--raise-only` the function only appends: there is no trap and no phase.

**Why a phase and not only a flag.** Bash runs a trap between commands. With a plain flag set after the append, a signal between the append and the flag would find "not raised" and record nothing: the same gap, only smaller. In `writing` the handler decides nothing, so there is no such moment. What each moment gives:

- during the append: `printf` is a builtin and its one `write(2)` to a regular file is not cut short by a signal; the trap runs after the command. One raise, one timeout.
- between the append and the phase change: remembered, then acted on. One raise, one timeout.
- between the phase change and the check of `KILL_PENDING`: the phase is `raised`, so the handler acts at once and exits. One raise, one timeout.
- between `writing` and the append (no command in between, a few microseconds): bash cannot take the next command back. The question is written and closed at once by its timeout. The signal came before the question, yet two events are written; what cannot happen is a timeout without a question or a question without a timeout. This is the one deviation from the literal text of criterion 2, and any script that appends after a check has it.

**Alternative considered**: the handler looks in the log for its own id. Rejected as the main mechanism: a raise line cut at the size limit carries no id (the case of W7.5).

### Decision 2: one function closes a question that got no answer

`close_unanswered` is used by the handler (phases `raised` and `waiting`) and by the deadline at the end of the script:

1. `trap '' TERM INT`: the script itself ignores later signals, so two signals give one timeout. If the second signal arrives before this first command, bash may run the handler inside the handler; the inner one finishes and exits, so there is still one event. **Children are not all protected.** `awk`, `grep`, `cp` and `sleep` keep an inherited ignore, but node resets it at start, so a signal to the whole process group can still kill a node child (the design gate reproduced this). No step below may read a dead child as "no answer".
2. Look in the log for an `escalation.answered` or `escalation.timeout` of this question, with `awk`, not node. The check prints `closed` or `open`. On `closed`, write nothing and exit 1. Any other output is repeated, at most 3 times; if no word ever comes, the log cannot be read and the timeout is written, because an open question is the defect of this ticket. Matching on the raw line is safe: this script writes every event of the log, kind and id are flat fields, and a quote inside a text is escaped in JSON. "Of this question" means the same `escalation_id`. For a raise line without an id it means an event without an id that follows this call's own raise (number `OWN_RAISE_N`; while that is not set yet, the latest raise without an id) and comes before the next raise. (An answered event without an id for a question that has one is not matched. Only hand-written events look like that; the roles record through `concertino answer`.)
3. In phase `waiting`, call `try_resolve`. If a complete answer for this question is stored (the dashboard writes only `answer.json`, and this script writes the event), it is recorded as answered, printed, and the exit status is 0, as in the poll loop. `try_resolve` uses node and returns the same status for "no answer" and for a dead node, so while it returns 1 and `answer.json` or `answers/<own id>.json` exists, it is called again, at most 3 times in all. A partly answered or malformed file costs those two extra calls. Three signals that each hit a node child can still end in a timeout with an unread answer file; nothing in the log is then wrong, and the answer was never recorded there. Before `waiting` this step is not done: `answer.json` can still be a leftover that `discard_stale_answer` has not removed.
4. Otherwise write one `escalation.timeout` and exit 1. Building the line uses only bash and `tr`, which keeps the ignore.

At the deadline, when `concertino answer` logged the answer within the last second, step 2 exits 1 without printing it. No event is wrong, and the caller's next step (`concertino answer`) says "already answered".

The id for the event must be right from the moment the line is in the log, because the handler can run before `raise_info` has been read: `append_raise` empties `ESCALATION_ID` when the appended line does not hold `"escalation_id":"<id>"`. In JSON a quote inside a text is escaped, so question text cannot imitate that. `OWN_RAISE_N` may still be unset at that time; the handler must work without it (`set -u` is on).

**Remaining limit.** Between step 2 and step 4 another process can record an answer (`concertino answer`, or the dashboard writing the file after step 3). That is some tens of milliseconds between two processes with no shared lock. It exists today at the deadline for a full second. A late answer after a timeout is legal in the spec; here the order could be the other way round. Not closed by this change.

A second limit concerns oversized questions, whose raise line has no id. In the few node calls after such a raise, `OWN_RAISE_N` is not set yet. If another oversized question of the same ticket is raised and closed within that time, a kill takes that closing event for its own and writes no timeout. The same short window has the other direction: if the first question was already answered, the newer raise hides that answer and a kill writes a timeout after it.

SIGKILL cannot be handled. SIGHUP is not handled today and stays that way.

### Decision 3: recording an answer is not interrupted

In `try_resolve_from`, `trap - TERM INT` becomes `trap '' TERM INT` when the call is `--await` (`AWAIT_OWN=1`). The signal is ignored for the few commands that write the answered event and print the answer, and the script exits 0 by itself. The sub-answers are printed by a node child, which a signal to the process group can kill; `--await` then exits 1 instead of reporting success with an empty answer (a real `exit`, never `return 1`: a return would let a repeat record the answer a second time). `--wait-only` has no handler and is left exactly as it is: a kill leaves the question open for the next poll, as its spec demands. So the function must not start ignoring signals there.

### Decision 4: the other paths

- `--await` with `sub_questions`: the same code path, covered by the same fix, tested.
- `--wait-only`: no trap by design (CON-76 Decision 1c). Unchanged.
- `--raise-only`: a kill after the raise leaves the question open, which is what this mode is for. No timeout belongs there. (A kill between the raise and the removal of a leftover `answer.json` is a different defect, reported, not fixed here.)
- "Always exits 0" for ordinary events stays as it is (CON-215).

### Decision 5: the tests stop the script at chosen commands

No sleep decides a result. Two methods, in a new suite `test/scripts/escalation-kill-window.test.sh`:

- **Held gap.** A `node` wrapper first on `PATH` runs the real node, but on its first call after the log holds an `escalation.raised` it writes a "reached" file and waits for a "release" file. The test sends TERM at that point, then releases. On baddb9a bash dies at once and the timeout is always missing.
- **Sweep.** `BASH_ENV` points at a file that sets a `DEBUG` trap (with `functrace`), which sends the signal to the script itself before a chosen command. It is active only in the script's own process, not in subshells, child scripts or the `node` wrapper. The script is started under `set -m`, because bash cannot trap an INT that was ignored at start. The suite sends TERM once at every distinct source line the script reaches from the trap's installation to the poll loop, and at every line from a stored answer to the exit. The set of lines is discovered by a recording run, not hard-coded, and the suite fails if the recording is empty or does not include the append, so it cannot pass by testing nothing. Recording and replay use the same settings, so every recorded line is reached again, and each replay checks that its signal was really sent.
- **Cost.** The full sweep runs for the single question with TERM and for the stored answer with TERM. The other cases use chosen points (first command after the append, start of polling, held gap). The target is under 60 seconds for the suite.

Expected for every point: the number of raises is 0 or 1; with 0 there is no event at all; with 1 there is exactly one closing event, a timeout, or `escalation.answered` once an answer is stored; every log line is valid JSON; the process is gone.

Cases: single question, oversized question (no id), `sub_questions`; TERM and INT; two signals to the script; a second signal to the process group while a child of the handler is held, once with the answer in the log and once with the answer only stored (no timeout in either); answer recorded by `concertino answer` before the kill; `answer.json` stored but not yet read; a leftover `answer.json` from before the raise, which must never be recorded as the answer; the deadline path with an answer already in the log.

Other tests of CON-216 with a timing assumption, found by reading: W5 and W7 to W7.3 write `answer.json` as soon as the raise line is visible, while `discard_stale_answer` may not have run yet; the answer is then thrown away and the test waits for nothing. They get a defined point to wait for (put a leftover `answer.json` in place first and wait until the script has logged `escalation.answer_discarded`). W7.4 to W7.5 stay as they are: kill at once, no sleep.

**Known and unchanged:** for the latest question, `concertino answer` and the poll loop each record an `escalation.answered`, so there can be two. Cases that answer with the command assert "no timeout", not "one closing event".

**What the group-signal tests need:** a held bash wrapper ignores the second signal, so the signal must hit a running node (or the wrapper must die of it), and the test checks that the child really died.

## Acceptance criteria

| Criterion | Code | Test |
| --- | --- | --- |
| 1 kill after the raise gives one timeout | Decisions 1, 2, 3 | held gap, sweep, two signals |
| 2 kill before the raise gives nothing | Decision 1, `before` and `writing` | sweep, points before the append |
| 3 no timeout after an answer | Decision 2 steps 2 and 3, Decision 3 | answer cases of the sweep |
| 4 a test that fails on today's main every time | none | held gap; red output in `evidence/red.txt` |
| 5 W7.5 is reliable without a longer sleep | Decision 1 | W7.5 unchanged, 50 runs under load |

## Compatibility

No event gains or loses a field, so CON-191's `schema.change` (which reports drift of rendered scripts and is written by `setup-worktree.sh` itself) needs nothing here. `lib/` is not touched. The helio lanes use this checkout's CLI with an older rendered `emit-event.sh`; `test/answer-targets-old-render.test.js` already runs the CLI against an older render and must still pass.

## Risks

- A killed call now lives a little longer (up to a few short child processes, as against one `write` today) before it exits. A caller that follows TERM with KILL within that time still loses the event. The order keeps the normal case short; the suite reports the measured time.
- A killed call can now exit 0 when the answer was already stored. The answer is in the log, which is what the caller's next step reads.
