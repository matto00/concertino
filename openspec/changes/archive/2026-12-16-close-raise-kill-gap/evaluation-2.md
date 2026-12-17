## Evaluation Report — Cycle 2 (evaluation-2.md)

Reviewed head: `ba43752aff0156dd1af8833667aa36f51e5b9ebd`. Base, resolved live: `baddb9ab32b0afe0eb95797d64d6652e6d9fe24f`.
Surface: the diff 381ca3b..ba43752, on top of cycle 1's review.

### Phase 1: Spec Review — PASS

Both change requests of evaluation-1 are resolved.

1. **Earlier closed oversized question** (`core/scripts/emit-event.sh`, `log_state`). A raise without an id that becomes the tracked one now resets `closed`. My own probe, which lost the timeout 10 of 10 on 381ca3b, records it 10 of 10 here: 5 with a signal to the process group, 5 with a signal to the script and a leftover `answer.json`. The new cases are red on the cycle 1 script in all three runs of `evidence/red-cycle2.txt`.
2. **A kill before the raise** (`test/scripts/escalation-kill-window.test.sh`). The sweep now follows execution order and requires an empty log before the append, and exit 1 once the handler is installed. Evaluation-1's mutant is caught (7 failing checks). So are three more of mine: the signal swallowed (23), the phase starting as `writing` (7), and exit 0 instead of 1 (4).

Criteria 1 to 5 are met, apart from the limit below. Scope, tasks, `files-modified.md` and constraints C1 to C5: no issues.

**Known limit, accepted.** While `OWN_RAISE_N` is unset, a *later* id-less raise that is also already closed can still be read as this question. That needs two oversized questions on one ticket, with the second raised and closed within the few node calls after the first one's raise. The executor states it in `evidence/mutations.txt`. I did not reproduce it.

### Phase 2: Code Review — PASS

All run by me, under nice 19:

- New suite: 161 passed, 0 failed. Against the baddb9a script: 87 passed, 74 failed (expected red).
- Waiter suite 30/0, escalation-raise-wait 29/0, escalation-loop 75/0, emit-event 246/0, `answer-targets-old-render.test.js` 7/0.
- Full `npm test` chain, split: 60 parts, every exit code 0.
- Pinned to 2 cores shared with 3 busy processes: new suite 3 of 3 (45 to 48 s).
- `openspec validate close-raise-kill-gap --type change`: valid.
- The two copies of `emit-event.sh` are byte-identical.
- Removing the new reset line is caught (8 failing checks).

Deviation: my mutant loop passed the 600 s tool limit, moved to the background, and overlapped the chain and the runs after it. So for a while two test processes ran at once, against the brief. It adds load and does not weaken the passes.

Issues: none blocking.

### Phase 3: UI Review — N/A

### Overall: PASS

### Non-blocking Suggestions

- One mutant of mine survives: resetting `closed` at *every* raise (`closed = 0` without the condition). It would let a killed waiter write a timeout after its recorded answer when a newer question was raised in between. By reading, the committed code is right, because the reset needs `id == ""`. A case "answered by `concertino answer`, then a newer raise, then the kill: no timeout" would pin it.
- Move the known limit from `evidence/mutations.txt` to "Remaining limit" in `design.md`, where a reader will look for it.
