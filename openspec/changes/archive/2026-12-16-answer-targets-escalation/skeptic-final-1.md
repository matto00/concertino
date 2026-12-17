## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed commit 0e256c16e67e51ad65a87a324a1a58de51bddf11 against origin/main 8e320051c84d03814f27ac4c419e14b5b34aec1c (fetched again before the verdict). No browser UI.

### What I verified (with evidence)

**Tests, run by me.** The whole `npm test` chain once, read to its end: exit 0; node part 4289 of 4289 pass, 0 skipped. `openspec validate --strict`: valid. The rendered copies of emit-event.sh, gate-verdicts.cjs and README.md are byte-identical to core. The frozen older script is byte-identical to commit a82d670 and to helio's render of today.

**The command by hand, in temporary repositories, with today's and with the frozen older script.** Same results with both, except where design Decision 9 says so.

| Case | Result |
|---|---|
| raise, answer, raise, answer | both recorded, right ids |
| answer again | exit 2, nothing recorded |
| two open, no id, lower-case ticket, value with a quote, `$` and spaces | exit 1, both listed, commands quoted correctly |
| both by id; then the same id again | each on its own raise; exit 2 |
| latest answered, older open, no id | exit 2, older one listed, not answered |
| two-part question with one part stored, then a newer raise | old part discarded with an event; by id it names the missing part, then completes |
| linked worktree, sub-directory | one log, right id |
| no repository, bad ticket, third word, `--escalation_id`, id without value, `--no`, too long | exit 1, nothing recorded |

**Race: X open, no-id answer against a new raise Y, 120 rounds with varied delay.**

| Command and script | X's answer recorded on Y | Recorded on X | Refused |
|---|---|---|---|
| main's command, older script | 92 | 28 | 0 |
| new command, older script | 0 | 25 | 95 |
| new command, new script | 0 | 18 | 102 |

100 more rounds with the raise later: all on X. No round left an `answer.json` of X for Y.

**Waiters (new script).**
- `--await` on X does not take Y's answer. It then takes X's own, for one question and for two parts, with one event.
- `--wait-only` on Y stays open while X is answered.
- A waiter whose raise line was cut resolves while it is the latest. After a newer raise it keeps waiting.
- With the older script, X's waiter takes Y's answer, as today.

**CON-306 is not worse.** One answer to the latest raise is still logged twice (cli, then dashboard), with both scripts. An answer to an older raise is logged once.

**Gates.** REFUTE, then `proceed-to-delivery` by id to an escalation raised before it: the final gate stays refused. Main's gate-verdicts.cjs clears it on the same log. A later escalation answered with the same word clears it.

**Dashboard.** My own probe with the real store, reducer and controller:
- A reply box opened for X refuses after Y is raised, before and after the poll. It keeps the text and says that nothing was recorded.
- The wizard restarts at Y's first part. An answer to X leaves Y shown.
- The banner box refuses in the same way. A fresh key goes to the raise on screen.

**Replay over the 468 real run logs (read only).** Of 345 cli, chat and self-approved answers, 330 get the same target. 12 would now be refused as "several open", which is the owner's ruling. One had no raise and is unchanged. Two were written by hand without an id.

### Criteria, ruling and design

| Item | Code | Test |
|---|---|---|
| 1 both answered, right ids | answer.js, escalations.js `pickTarget`, store.js `resolveTarget` | answer-targets.test.js (both orders) |
| 2 owner's ruling | `pickTarget` kind `several`, `formatOpenList` | answer-targets.test.js runs each printed command |
| 3 never a wrong raise | `refuseTarget`, `parseAnswerArgv`, `locate` | answer-targets.test.js |
| 4 red first | | evidence/red.txt: 54 of 67 fail on the old code. The race on main's command reproduces the fault. |
| 5 old runs and files | `answer.json` path unchanged | existing suites, answer-targets-old-render.test.js |
| Decisions 1 to 5 | escalations.js, answer.js, store.js | escalations, answer-targets and store-targets tests |
| Decision 6 | reducer.js, controllers/escalation.js, watch.js | reducer-targets, escalation-targets and watch tests |
| Decision 7 | emit-event.sh `try_resolve`, `raise_info` | escalation-waiter-target.test.sh |
| Decision 8 | gate-verdicts.cjs `raisedBefore` | check-gate-verdicts.test.sh |
| Decision 9 | generic event write only | answer-targets-old-render.test.js |

Evidence files: the red run holds raw output with the right failures. The mutation script edits real lines and restores them; every result it lists is red. Texts (help, README files, orchestrator.md, command.md, skill, dashboard.md) match the behaviour I saw, apart from notes 1 and 2.

### Verdict: CONFIRM

### Non-blocking notes
1. An open raise without an id can never be closed while later raises carry ids: "it must be raised again" adds a second raise but does not close the first. Every later answer for that ticket then needs `--escalation-id`. It is safe and rare (a raise line cut at 4000 bytes). The list could say so.
2. When the dashboard has answered the latest escalation but no waiter has logged it yet, and an older one is open, a no-id answer gets exit 1, not 2. The list then still shows the answered one as open. orchestrator.md calls exit 1 "not a lost race". Nothing is lost: the command with the id then gives exit 2.
3. For the merge message: helio HEL-1859 still has an abandoned first raise open (id ending fe86b8), and HEL-1716 one whose answer was logged without an id (id ending 102181). After another raise there, an answer without an id is refused and both are listed.
4. Until helio syncs, its older gate script and waiter keep today's behaviour (Decision 9). The PR must say so.
5. `raisedBefore` in gate-verdicts.cjs returns true when the raise came after the verdict and before the answer. The name suggests the opposite of what matters.
