## Evaluation Report — Cycle 2 (evaluation-2.md)

Reviewed commit 46de726e17f22fadba5f5599bf066f1dfdc42cd2 against origin/main 8e320051c84d03814f27ac4c419e14b5b34aec1c. In depth: the diff since faef997. The rest was reviewed in evaluation-1.md.

### Phase 1: Spec Review — PASS
Issues: none.

### Phase 2: Code Review — PASS
Issues: none.

The three change requests of cycle 1 are met:

1. **The list names the sub-question.** With `--sub 2` the entry of a multi-part escalation now reads `sub-question 2: p2?`. A `--sub` that does not fit lists every sub-question with its own command. The command for a single-question escalation has no `--sub`, and a test says so. My mutation that adds it there survived in cycle 1 and is now caught.
2. **The poll loop is tested.** The new case in `test/watch.test.js` drives the real `watch()`: step 2 of X, Y is raised, one poll, step 1 of Y. Removing the call in `watch.js` turns it red. I repeated this mutation myself.
3. **`adapters/claude-code/command.md`** now says that the command refuses when the id is missing. A test pins the sentence.

The notes of cycle 1 that were taken up:

- The comment sits above `try_resolve_from` again.
- The size margin is 100 bytes larger and tested.
- `full-suite.txt` is cut to its summary lines.
- The snapshot removal, the place of the malformed marker and the raise-before-answer order are each tested. My mutations for these three survived in cycle 1 and are now caught.

My own runs:

- Whole `npm test` chain, once, in the worktree: exit 0. Node part: 4289 tests, 4289 pass.
- Before that, the touched suites one by one: answer, escalation, store, reducer and watch tests (411 of 411), waiter (30), gate verdicts (201), raise and wait (29), emit-event (246), escalation loop (75), rendered scripts drift (19). No failure.
- The command by hand, the same script as in cycle 1, with today's and with the frozen older `emit-event.sh`: apart from ids and times, the only difference is the question line of change request 1.
- `core/scripts` and `scripts/concertino` copies are byte-identical. `openspec validate --strict` is valid.
- C1 still holds: the diff changes no refusal path except the text of the list.

### Phase 3: UI Review — N/A
There is no browser UI.

### Overall: PASS

### Non-blocking Suggestions
- `emit-event.sh`, `on_kill`: the removal of `.answer-snap.<pid>` was taken out. A waiter killed in the short moment between the copy and its check can now leave that file in the run folder. Nothing reads it and the folder is not tracked, so it does no harm.
- The design still says that the existing suites are unchanged, and it does not name the case of an escalation abandoned in an earlier run of the same ticket. The PR text can say both.
