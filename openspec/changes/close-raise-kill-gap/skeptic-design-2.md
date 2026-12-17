## Skeptic Report — design gate (round 2, skeptic-design-2.md)

Reviewed at baddb9ab32b0afe0eb95797d64d6652e6d9fe24f plus the uncommitted change dir. bash 5.3.20, gawk 5.4.1.

### What I verified (with evidence)

- **Round 1's change request is answered.**
  - The claim that all children ignore the signals is gone. The design now says node does not and `awk`, `grep`, `cp` and `sleep` do. Probed under `trap '' TERM INT` with a TERM and an INT to the process group: `awk`, also inside `$(...)`, finishes and prints its word; node dies (143 / 130) with empty output.
  - The log check uses `awk` and an explicit word (`closed` / `open`), repeated at most 3 times, and says what happens if no word comes.
  - `try_resolve` is repeated at most 3 times while an answer file exists. A dead `raise_info` (empty status) falls through to a return of 1, so the repeat covers it too. The remaining limit (three signals, each hitting a node child) is stated.
  - Task 3.2 sends the second signal to the process group, once with the answer in the log and once with it only stored. Task 3.3 has the matching mutations.
- **The raw-line match is safe.** `json_escape` escapes quotes, kind and id are flat fields, and `concertino answer` writes its event through this script. It refuses an answer whose line would be cut (`checkSize`), so it cannot lose the id that way.
- **Building the timeout line starts no node** on bash 5 (`now_ms` uses EPOCHREALTIME, `json_string` uses `tr`).
- **All raise appends go through three places** (the direct append, the `write_line` fallbacks, the truncated-context append). The plan covers them. Emptying `ESCALATION_ID` inside `append_raise` agrees with what `discard_stale_answer` and `raise_info` do later.
- **Phase logic, nested handler, DEBUG sweep**: unchanged in substance since round 1, which ran them on a prototype. I re-read them against the script and found no new hole; I did not rebuild the prototype.
- **Criteria 1 to 5** each have code and a test in the table. The one deviation from criterion 2 (a signal in the instant before the append) is disclosed and cannot leave an orphan.
- `openspec validate close-raise-kill-gap --type change`: valid. The MODIFIED requirement header matches the existing spec.

### Verdict: CONFIRM

### Non-blocking notes

1. **Decision 3, "exits 1" must be `exit`, not `return 1`.** If `try_resolve_from` returns 1 after the answered event is written and only the print failed, the poll loop or the repeat in Decision 2 step 3 records `escalation.answered` again.
2. **`concertino answer` on the latest question already gives two `escalation.answered` events** on baddb9a: one from the CLI, one from the waiter that reads `answer.json` (reproduced once). So the CLI-answer cases must assert "no timeout", not "exactly one closing event", or they fail for a reason outside this ticket. The same limits the spec sentence "exactly one closing event"; a short exception there would be more honest.
3. **Raise without an id.** "The latest raise without an id" picks the wrong raise when two oversized questions are open: the older waiter would take the newer one's answer as its own closing event. Use `OWN_RAISE_N` when it is set and fall back to "the latest" only while it is not.
4. **A held wrapper can make the stored-answer test empty.** If the wrapper is a bash script it ignores the second signal, and the real node started after the release is never hit. The signal must reach a running node, or the wrapper must die. The mutation "a single `try_resolve` call" shows whether it does. The mutation "empty output reads as open" needs an `awk` that dies or prints nothing, because a real one survives.
5. A kill that ends in step 2 (`closed`) after `try_resolve` was interrupted can leave `.answer-snap.<pid>`, as today. Remove it in `close_unanswered` if it costs one line.
