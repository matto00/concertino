# Design

## Context, checked on main 8e32005

Already works: escalations raised one after another. Each raise discards the previous `answer.json`, and each answer carries the right `escalation_id` (fixture run, and helio HEL-2043 with 6 raises and 6 answers).

Still broken, reproduced on a fixture repo with two `--raise-only` raises:

```
answered T-2 — escalation.answered recorded      rc=0
already answered — already answered              rc=2
   escalation.raised   6e23ed first   (options a,b)
   escalation.raised   f14337 second  (options c,d)
   escalation.answered f14337 a       <- the first question's answer, on the second
```

`--escalation-id bogus` is ignored without a message.

Real logs (461 runs in helio and concertino, read only): 8 answers without an id were given while several escalations were open (HEL-1859, HEL-1961, HEL-2028, CON-192), all meant for the latest raise.

## Decisions

### 1. What "open" means
One pure function in a new module, `lib/ui/escalations.js`, takes the events of a run and returns every raise in log order: id, time, question, options, sub-questions, `latest`, `open`. The CLI, `store.js` and the tests use it.

- A raise with an id is closed only by an `escalation.answered` with that id, anywhere after it.
- A raise without an id (before CON-188, or a line cut at the size limit) is closed by the next `escalation.answered` without an id; that answer closes the most recent open raise without an id. This is the pairing `fleet/metrics.js` already uses.
- A timeout does not close a raise: the documented chat fallback answers after a timeout.
- `escalation.answer_discarded` and `escalation.malformed` do not close a raise.

### 2. One log, then one escalation
Today the command reads `<--out or cwd>/.concertino/runs/<ticket as typed>/`, while `emit-event.sh` writes to the main checkout and upper-cases the ticket. From a run's worktree, or with `con-216`, the command sees no raise and records an answer without an id. So the command first finds the log that `emit-event.sh` writes to, in the same way that script does:
- The root is the main checkout of the repository that holds `--out` (or the current directory): the parent of `git rev-parse --git-common-dir`, asked from that directory. `--out` therefore means "any directory of the project's repository, a worktree included".
- The ticket must match the pattern `emit-event.sh` accepts and is then upper-cased.
- Raises are read, answers stored and the event written under that one root and spelling, with the main checkout's `scripts/concertino/emit-event.sh`, or the one under `--out` when the main checkout has none.
- If the directory is in no git repository, the ticket has another form, or no `emit-event.sh` is found, today's command prints "answered" although no event is written. It now refuses with exit 1 and says that nothing was recorded.

Then the escalation:

| Call | Result |
|---|---|
| `--escalation-id X`, X open | answers X |
| `--escalation-id X`, X already answered | exit 2, "already answered", nothing recorded |
| `--escalation-id X`, X not in this ticket's log (also: no raise at all), or the value is empty or missing | exit 1, nothing recorded, open escalations listed |
| no id, the latest raise is the only open one | answers it, as today |
| no id, the latest raise and an older one open | exit 1, nothing recorded, open escalations listed (owner's ruling) |
| no id, the latest raise is already answered | exit 2, "already answered", nothing recorded; older open escalations, if any, are listed |
| no id, that log holds no raise at all | unchanged: the answer is recorded without an id (existing specs require it) |

The last row but one matters when an older escalation was abandoned: the dashboard answers the latest one, and the chat reply to the same question then arrives without an id. Today that is refused with exit 2 and the orchestrator relies on it. Answering "the only open one" would record the reply on the abandoned question. So the command first checks whether the latest raise is answered (exit 2, however many older ones are open), and only then whether an older one is open as well (exit 1).

The shape checks (`--sub`, `--total`, single or multi-part) use the chosen escalation, not the last raise. `--channel` is checked first, as today.

### 3. The list
Printed on stderr. One entry per open escalation, oldest first: id, UTC time, the question (control characters removed, clipped to 200 characters), options, and a command. The command is complete: `concertino answer <ticket> <value> --escalation-id <id>` plus the caller's `--channel`, `--sub` and `--out` when given, every part quoted with `lib/ui/shquote.js` when it needs quoting. For a multi-part escalation, when the caller gave no `--sub`, there is one command per sub-question, each with its text. `--sub`/`--total` is left out of the command for a single-question escalation, and `--total` always, since it is derived. An open raise without an id cannot be named: the entry says so and that it must be raised again.

With exit 2 the list comes after a sentence that the given value belonged to the question already answered, so that nobody runs a printed command without thinking.

An answer whose event line would pass the size limit of `emit-event.sh` (4000 bytes) is refused before any write, because that script would drop its text and its id. For several parts this counts the parts already stored.

Every refusal of this command, old and new, contains the words "nothing was recorded".

### 4. Unknown options
`parseAnswerArgv` accepts any `--name`, and `--escalation_id` (underscore) even becomes a positional, so a misspelled id option would be dropped and the answer would go to whichever escalation is open. The command refuses any argument that starts with `--` and is not `--sub`, `--total`, `--channel`, `--out`, `--escalation-id` or `--help`. The known options are matched first (`"--out=/home/my dir"`). Any other argument that starts with `--` and contains white space is a value, not an option (`"--squash merge, yes"` is recorded today and stays recordable). An option without a value and an option given twice are refused too.

More than two positional arguments are refused too: `-escalation-id X` or a pasted long dash would otherwise become extra words that are dropped, and so would the rest of an unquoted answer. The message says to quote the value.

### 5. Where an answer is stored
- Latest raise: `answer.json`, exactly the bytes written today. The dashboard and every poll loop, old or new, read this file as the latest raise's answer.
- Any other raise: `.concertino/runs/<T>/answers/<escalation_id>.json`, same shapes, same guarantees (`wx` for one question, write-then-rename for sub-answers). Writing it to `answer.json` instead would make a poll loop take it as the latest raise's answer.

`store.writeAnswer`, `writeSubAnswer` and `readSubAnswers` take an optional `escalationId`. With it, the store reads the log itself and picks the file. Without it, they behave as today. The id must be one from the log, so it can never be a path. `prune` removes the whole run directory, so the new files need no extra rule.

Sub-answers stored in `answer.json` for a raise that is then followed by a newer raise are discarded by the newer raise, as today (`escalation.answer_discarded` is logged). The older escalation stays open and is answered again by id; the command's "still open" line then names the numbers of the parts that are still missing.

### 6. Dashboard
- The dashboard passes the id of the escalation on screen. When a newer raise is in the log, `store` refuses (`reason: 'superseded'`) and the screen shows that nothing was recorded, using the error path it already has. A raise without an id is compared by its time instead, so the dashboard also refuses when that raise is no longer the last one. The CLI passes the id in the same way but with `allowOlder`, since it names its target on purpose.
- A reply box fixes its target when it opens. `open-reply` and `banner-open-reply` store the id of the escalation the human is looking at, and the submit uses that id, not the one on screen at that moment. Otherwise a raise that lands while the human types would receive the text typed for the previous question. Option keys and wizard steps use the id of the run state the key was drawn from. When the shown escalation changes, the wizard step starts again from that escalation's own recorded answers. A refused reply keeps the typed text and shows the message.
- `reducer.js`: `escalation.answered`, `.timeout` and `.malformed` act on the shown escalation unless the event's id belongs to ANOTHER raise of this run. An event without an id, or with an id that no raise in the log has (an older render whose raise line was cut), acts as today. The set of known ids stays inside the fold and is not part of the run object that `concertino fleet` prints.
- The dashboard still shows only the latest raise. It does not list older open ones: an abandoned escalation would light NEEDS YOU for ever. Those are answered from the CLI.

### 7. Waiters in emit-event.sh
- `--await` knows its own id but today resolves whatever is in `answer.json`. If another raise came later, that is the other question's answer. On each poll `--await` reads the answer file first and then checks that its raise is still the latest; only then does it use what it read. If a newer raise exists, it uses `answers/<own id>.json` instead, for one question and for several. Only `concertino answer` writes that file, and it records `escalation.answered` itself, so this path prints the answer and exits 0 without writing a second event. That keeps CON-306 from getting worse.
- A raise line that was cut at the size limit carries no id. After the raise, the waiter looks for its own id in the log (not at the last raise, because another may have landed); when no raise has it, it drops its own and writes its events without one, its timeout included. It still resolves from `answer.json` only while no later `escalation.raised` line exists; after that it keeps waiting until its timeout, because no file can be named for it.
- Every event this waiter writes carries its own id, not the newest raise's: `try_resolve` reads the newest raise again today, so a malformed `answers/<X>.json` would be reported against `Y`.
- `--wait-only` keeps waiting for the latest raise. Its caller has no id to give, because `--raise-only` prints none (CON-215 territory).
- Exit codes, stdout and the normal write path do not change.

### 8. Gates
`gate-verdicts.cjs` accepts any exact token answered after the gate's latest verdict. With old escalations answerable by id, an answer to an escalation raised BEFORE that verdict could clear it. So when the answer has an `escalation_id`, the raise with that id must be in the log after the verdict too. An answer without an id counts as today. Checked against the real logs: 6 recorded token answers with an id, and every raise came after the verdict it clears, so no past delivery changes its result.

### 9. Old renders and the live fleet
The CLI runs from this repository's main checkout against helio's older `emit-event.sh`. It uses only that script's generic event write. A test runs the new CLI with frozen copies of that older script and of every file it sources (commit a82d670, byte-identical to helio's render) for: one escalation, one after another, two open by id, multi-part, `--wait-only` on the latest while an older one is answered by id, and an `answer.json` already on disk.
With an older render, Decisions 7 and 8 are absent until the consuming repo syncs. Until then an answer by id to an escalation raised before the latest verdict could clear that gate there. This is stated in the PR.

### 10. Not changed
CON-306 is neither fixed nor made worse: the latest raise keeps its path, and answers to older raises are logged once. setup-worktree, cleanup, watchdog, the fleet CLI and the report do not resolve escalations; they were read and need no change (cleanup's own `--await` benefits from Decision 7). `schema.change` (CON-191) needs no manual event: setup emits it when the digest of the rendered scripts changes.

## Coverage map

| Clause | Code | Test |
|---|---|---|
| 1 both open ones answered, right ids | answer.js, store.js | answer.test.js: two open, by id, both orders |
| 1 sequential | unchanged | answer.test.js: raise, answer, raise, answer |
| 2 (ruling) several open, no id | answer.js | exit non-zero, log and files byte-identical, each printed command run as printed and recorded on its id |
| 2 and 3, one log | answer.js | two open, no id: lower-case ticket; run from a linked worktree; `--out` at a worktree: refused, no event without an id, gate still refused. One open, same three ways: recorded with its id in the main checkout. No repository, bad ticket form, no script: refused |
| 2 one open | answer.js | the latest is the only open one |
| 2 and 3, latest answered, older one open | answer.js | a late answer without an id, and with `proceed-to-delivery`: exit 2, files identical, the older one listed, gate still refused |
| 3 cannot be attributed | answer.js | unknown id, answered id, empty id, misspelled option (`--escalation_id`, `-escalation-id`, long dash), option without value, option twice, third positional, a `--` value with spaces still recorded, id with no raise |
| 4 red first | | evidence/red.txt from the tests on the unfixed code |
| 5 single runs, old files | store.js | existing suites unchanged; answer.json on disk; frozen old script |
| Never clears another gate | gate-verdicts.cjs | check-gate-verdicts.test.sh: raise before the verdict, after it, multi-part, no id |
| Dashboard state | reducer.js | reducer.test.js: other raise's answer and timeout, unknown id, no id |
| Dashboard write | store.js, controllers | store.test.js; watch.test.js: a raise and a poll between typing and Enter, for the screen and the banner; wizard step after a new raise |
| Waiter takes only its own answer | emit-event.sh | escalation-raise-wait.test.sh: newer raise answered, then own answered, single and multi-part; one event per answer; a malformed own file reported with its own id; an oversized question still resolves and its timeout clears the dashboard |
| The list | answer.js | one command per sub-question; control characters and length; quoting of a value with quotes and spaces; `--out` with a space |
| "Still open" line | answer.js | names the missing parts |
| Too long an answer | answer.js | refused before any write, single and multi-part |
| `--channel` kept | answer.js | each channel by id on an older raise |

## Risks
- A run with an abandoned escalation now refuses each answer without an id until that one is answered too. The owner accepted this.
- Between reading the log and writing the file a new raise can land. The window exists today (milliseconds); the store re-reads the log directly before the write, so it does not grow.
- X is answered in `answer.json` and Y is raised within the same second, before X's waiter polls: Y's raise discards the file. The waiter then waits until its timeout. Today it could take Y's answer instead, so this is better, but not perfect.
- A run that polls with `--wait-only` never receives an answer given by id to an older escalation. Whoever records such an answer passes it on; the orchestrator text says so.
- A hand-written `escalation.answered` without an id for a raise that has one leaves that escalation open (one case in the logs, HEL-2030). It can be answered by id.
