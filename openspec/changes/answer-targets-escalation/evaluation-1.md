## Evaluation Report — Cycle 1 (evaluation-1.md)

Reviewed commit faef9972432c44a8a20df570cb57a894d0210516 against origin/main 8e320051c84d03814f27ac4c419e14b5b34aec1c.

### Phase 1: Spec Review — FAIL

- The list shows an empty question for a multi-part escalation when the caller gave `--sub` (change request 1). The spec asks for "its id, its question and a ready-to-run command".
- One row of the coverage map has no test behind part of its code (change request 2). Task 1.1 is ticked.
- One role text says the opposite of what the command does (change request 3).

Everything else holds. All five criteria, with the owner's ruling in place of criterion 2, are implemented. Nothing is out of scope: CON-215, CON-284 and CON-306 are untouched. C1 holds in every refusal I ran. `files-modified.md` names every changed file except the plan documents themselves.

### Phase 2: Code Review — PASS, with the gaps named above

My own gate runs:

- Whole `npm test` chain, once, in the worktree: exit 0. Node part: 4285 tests, 4285 pass. The last suite also passed (197 passed, 0 failed).
- `openspec validate answer-targets-escalation --strict`: valid.
- The three copies under `scripts/concertino/` are byte-identical to `core/scripts/` (`cmp`).
- The frozen older script has sha256 8bc337fc..., the same as `git show a82d670:core/scripts/emit-event.sh` and as helio's render. Its `lib/auditor-lease.sh` is also identical.
- `evidence/red.txt` was committed in 8faa785, before any fix. That commit holds tests, fixtures and package.json only. It shows 54 of 67 node tests red, plus red gate and waiter cases. Later commits added cases to the new tests and weakened none.
- `evidence/mutations.txt`: 52 mutations, all caught, none survived, none failed to apply.

### Coverage map

"Mine" is a mutation I made in a copy of HEAD. "M.." is from evidence/mutations.txt.

| Row | Code | Test | Fails without the code |
|---|---|---|---|
| 1, both answered with the right id | answer.js `pickTarget` use, store.js `resolveTarget` | answer-targets: by id, both orders | yes (mine: id left out of the event, single and multi-part; M17) |
| 1, one after another | unchanged | answer-targets, old-render | guard, green before and after |
| 2, several open, no id | escalations.js `pickTarget` | answer-targets: "several open and no id" | yes (M01) |
| 2 and 3, one log | answer.js `locate`, `mainCheckout` | answer-targets: lower case, worktree, `--out`, no repository, bad ticket, no script | yes (M11 to M15) |
| 2, one open | `pickTarget` | answer-targets | guard |
| 2 and 3, latest answered | `pickTarget`, `refuseTarget` | answer-targets: exit 2, older one listed, gate still refused | yes (M02, M26) |
| 3, not attributable | `parseAnswerArgv`, `pickTarget` | answer-targets: ids and options | yes (M03 to M09) |
| 5, old files and old script | store.js | answer-targets, old-render | yes (M52) |
| Never another gate | gate-verdicts.cjs `raisedBefore` | check-gate-verdicts G1 to G6 | yes (M50, M51) |
| Dashboard state | reducer.js `isOtherRaise` | reducer-targets | yes (mine: timeout and malformed separately; M35 to M37) |
| Dashboard write | store.js, controllers/escalation.js | store-targets, escalation-targets | yes (M30 to M43) |
| Dashboard write, the call in the poll loop | watch.js:790 | none | **NO: my mutation survives** |
| Waiter | emit-event.sh `try_resolve`, `raise_info` | escalation-waiter-target W1 to W7 | yes (mine: no event while latest; M44 to M49) |
| The list | escalations.js `formatOpenList` | answer-targets, escalations | yes, except `--sub` (change request 1) |
| Still open | answer.js `missing` | answer-targets | yes (M27) |
| Too long | answer.js `checkSize` | answer-targets | yes (mine: single and multi-part separately; M10) |
| `--channel` | answer.js | answer-targets, four channels by id | yes (M25 for the printed command) |

### The command, tried by hand

Run in temporary repositories (path with a space, linked worktree), with today's and with the frozen older script. Both gave the same results apart from ids and times.

- One open: recorded with its id. A second answer: exit 2.
- Two open, no id, also in lower case and from a worktree: exit 1, log checksum unchanged, both listed.
- Printed commands run as printed, with a value holding quotes, spaces and `$(...)`, also from the worktree. Each landed on its own id.
- Late answer after the latest was answered: exit 2, older one listed, nothing written.
- `--escalation_id`, `-escalation-id`, a long dash, `--chanel`, no value, empty value, unknown id: exit 1, nothing recorded.
- Multi-part older than a single question: both parts recorded by id, one answered event with both values.
- Two open, value with `--sub 2`: the question line was empty. See change request 1.

### Phase 3: UI Review — N/A

There is no browser UI.

### Overall: FAIL

### Change Requests

1. **`lib/ui/escalations.js`, `formatOpenList`, the `ctx.sub !== undefined` branch: the list shows no question.** Real output of `concertino answer CON-9 y --sub 2` with two escalations open:

   ```
     CON-9-1797462157858-c97096  raised 2026-12-16 23:02:37 UTC
         question: 
         concertino answer CON-9 y --escalation-id CON-9-1797462157858-c97096 --sub 2
   ```

   The branch prints `r.question`, which a multi-part raise does not have: `orchestrator.md` tells the caller to leave it out, and all 100 multi-part raises in the real helio and concertino logs have none. The documented command for a multi-part answer always carries `--sub`, so this is the normal case. With two multi-part escalations open, only ids and times tell them apart, which invites the wrong pick this ticket is about. Print the text of the sub-question that `--sub` names. When `--sub` is not a valid number for that escalation, list its sub-questions as in the case without `--sub`. Extend the test "a caller who gave --sub gets one command": assert the question text, and assert that the command for the single-question escalation has no `--sub` (adding it there survives every test today, and the printed command would then be refused).

2. **`lib/ui/watch.js:790`: the call to `resyncShown` has no test.** I removed the call and all answer, escalation, store, reducer and watch tests stayed green. The existing test calls `controller.resyncShown` itself. The coverage map promises this in `watch.test.js` ("a raise and a poll between typing and Enter ... wizard step after a new raise"), and that file was not changed. Without the call, a newer multi-part escalation opens at the old one's step. Add a test that goes through the real poll loop: wizard on step 2 of X, Y is raised, one poll, the wizard shows step 1 of Y. It must fail when the call is removed.

3. **`adapters/claude-code/command.md`, step 3: the sentence is wrong.** "(add `--escalation-id <id>` when several are open: it then refuses, records nothing and lists them)" says that the command refuses when the id is given. It refuses when the id is missing. Say: "with several open and no `--escalation-id <id>`, it records nothing and lists them".

### Non-blocking Suggestions

- `evidence/full-suite.txt` is 1.2 MB and 29818 lines. The archived ones are 2 to 20 KB. Cut it to the summary lines and the exit code before it is merged.
- `core/scripts/emit-event.sh`: the comment "Shared by --await's and --wait-only's poll loops" described `try_resolve` and now sits above `event_escalation_id`. Move it down to `try_resolve_from`.
- Two small pieces of the waiter have no test that notices their removal: deleting the `.answer-snap.<pid>` file, and the malformed marker next to the waiter's own file instead of `answer.json`.
- `gate-verdicts.cjs`: a raise that comes after its own answer would also pass the tests if it counted. The code is right; only the order is not pinned.
- `answeredLineBytes` takes the project name from the environment or the folder, but `emit-event.sh` may take a longer one from its config file. The margin is about 10 bytes when a session id is set. This matters only for an answer within a few bytes of the limit.
- An escalation that was abandoned in an earlier run of the same ticket still counts as open after a new `run.start`, because the log is shared. The owner accepted the rule for an abandoned escalation; the PR text could name this case.
- The design says the existing suites are unchanged. `test/answer.test.js` changed in its setup, for good reasons that `files-modified.md` states.
