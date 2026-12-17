## Skeptic Report — design gate (round 3, skeptic-design-3.md)

Reviewed commit 90596c6a73875bf3299b2e38283f0351b41ed493.

### What I verified (with evidence)

**Round 2's required change is met.** Decision 2 reads the raises, stores the answer and writes the event under one root and one spelling, found the way `emit-event.sh` finds them (`main_checkout()` and the upper-casing, read in the script). `--out` has a stated meaning. When the directory, the ticket form or the script is missing, the command refuses. The no-raise row is limited to a log that holds no raise. The spec delta, its scenarios and the coverage map have the lower-case and linked-worktree cases. Round 2's notes are taken over as well (value with spaces, option twice, own id on every waiter event).

**Round 1's five required changes are still met** in this version: latest raise checked first, reply box target fixed at opening, the raise without an id, the positional limit, the two MODIFIED specs.

**Cold review.** I read `answer.js`, `store.js`, `controllers/escalation.js`, the key handling in `watch.js`, `banner.js` and `screens/escalation.js`, the escalation part of `reducer.js`, `metrics.js`, `gate-verdicts.cjs`, `emit-event.sh` from line 60 to the end, the raise and resolution sections of `orchestrator.md`, `test/answer.test.js` and the specs that name an answer.

- Wrong escalation: I followed each row of the Decision 2 table, the option-key, reply-box, banner and wizard paths, and the waiter. With escalations that carry an id, none lets an answer land on another one.
- Waiter order: reading the file first and checking "latest" second is right. `Y`'s answer can only exist after `Y`'s raise line, so the check finds it.
- Wrong gate: an answer with an id needs a raise after the verdict. An answer without an id is only recorded for a log with no raise, or for a raise without an id.
- One open escalation: same path, same file, same bytes, same event. The fixtures in `answer.test.js` are git repositories with the script, with tickets of the accepted form, so the new refusals do not touch them.
- Live fleet: `git show a82d670:core/scripts/emit-event.sh` and helio's rendered script have the same sha256 (8bc337fc...). The CLI uses only the generic write, which that script has.
- `metrics.js` pairs answers by id, so answers out of order do not disturb the history. `orchestrator.md` relies on exit 2 for a lost race, and the plan keeps it.
- `openspec validate answer-targets-escalation --strict`: valid. `core/scripts` and `scripts/concertino` copies are byte-identical now, and the latter are tracked, so task 3.4 is right.
- 465 real logs, 436 raises, 409 answers: no raise and no answer was ever cut at the size limit. The longest answer line has 1103 bytes of 4000. Notes 1 and 2 below are therefore edge cases, not blockers.

### Verdict: CONFIRM

### Non-blocking notes

1. **A raise without an id: design and spec differ.** Decision 7 says such a waiter "behaves exactly as today", which would let it take a newer raise's answer. Decision 6 says a raise without an id on screen "passes none: today's behaviour", which would let a typed reply land on a newer raise. The specs say the opposite without exception ("only while its own raise is the latest", "SHALL be refused ... when a newer escalation was raised"). Follow the specs: the waiter keeps waiting once a later raise line exists, and the dashboard refuses when the shown raise is no longer the last one (compare the raise time when there is no id). Correct the two sentences.
2. **A very long answer.** `write_line` drops all fields of a line over 4000 bytes, the id too. An answer of that size to an older escalation is logged without an id, so the reducer clears the newer escalation on screen. The risk text "it can be answered again by id" is then also wrong, because `answers/<id>.json` exists and the store refuses. The simplest fix is to refuse an answer that cannot fit, before any write.
3. **Order of the option check.** `"--out=/home/my dir"` starts with `--` and contains white space. Match the known options first, and treat only the rest with white space as a value. Add that case to the test.
4. **Coverage.** Name tests for: one printed command per sub-question of a multi-part escalation; the numbers of the missing parts in the "still open" line; control characters in a listed question.
5. **Exit 2 with a list.** The printed command carries the value that was meant for the latest question. Let the message say that the value belonged to the question already answered, so an agent does not run the command without thinking. Task 4.1 covers the role text; the CLI text should say it too.
6. Nothing is over-built.
