## Skeptic Report — design gate (round 2, skeptic-design-2.md)

Reviewed commit fca200d6062247ded63686e0d5683a80ec7897a5.

### What I verified (with evidence)

**Round 1's five changes are met.**

1. A late answer without an id: Decision 2 checks the latest raise first (exit 2, the older one listed). The spec requirement, its scenario "A late answer after the dashboard won" and the coverage map agree.
2. A reply typed for X: Decision 6 fixes the target when the box opens, for both boxes. Tests with a poll between typing and Enter are listed, and the wizard step resets.
3. A raise whose line has no id: Decision 7 and the reducer rule cover it. Both tests are in the map.
4. More than two positional arguments are refused, in the design, the spec and the tests.
5. `multi-part-escalation` and `escalation-bubble-up` are MODIFIED with the exception for a newer raise.

**Cold review.**

- Read in full or at the relevant parts: `answer.js`, `store.js`, `controllers/escalation.js`, `reducer.js`, `watch.js`, `screens/fleet/metrics.js`, `emit-event.sh` (from line 600), `gate-verdicts.cjs`, the escalation parts of `core/roles/orchestrator.md`, `adapters/claude-code/command.md`, the fleet-driver skill and the specs that name `answer.json` or `concertino answer`.
- `openspec validate answer-targets-escalation --strict`: valid. No MODIFIED requirement loses a scenario (compared by script).
- `git show a82d670:core/scripts/emit-event.sh` and helio's rendered script have the same sha256 (8bc337fc...). The new CLI needs only its generic event write, so the live fleet keeps working.
- 465 real run logs: one `escalation.answered` without an id exists after a raise with an id (HEL-2030, written by hand). The case in change 1 has not happened there yet.
- Fixture on this commit's code, in a temporary git repo with a linked worktree. T-2 has two open raises, both with ids:

```
$ concertino answer t-2 proceed-to-delivery --channel=chat        (main checkout, lower case)
answered t-2 — escalation.answered recorded      rc=0
$ concertino answer T-2 proceed-to-delivery --channel=chat        (cwd = the run's worktree)
answered T-2 — escalation.answered recorded      rc=0
```

  Both events are in the main checkout's `runs/T-2/events.jsonl`, without an `escalation_id`. The files went to `runs/t-2/answer.json` and to `<worktree>/.concertino/runs/T-2/answer.json`, which no waiter reads.
  With a final-gate REFUTE in front of these events, `gate-verdicts.cjs` prints `GATE|final|override|REFUTE|x|proceed-to-delivery`.

### Verdict: REFUTE

### Change Requests

1. **The row "no id, no raise in the log: recorded without an id" is still a way around the ruling, because the command reads one log and writes to another.**
   - `cmdAnswer` reads `<cwd or --out>/.concertino/runs/<ticket as typed>/`. `emit-event.sh` writes to the main checkout (`main_checkout()`) and changes the ticket to upper case. From a run's worktree, or with a lower-case ticket, the CLI sees no raise. It then takes the "unchanged" row, prints "answered" and exits 0.
   - The plan keeps this. Two escalations are open, no id is given, and an answer without an id is recorded. That breaks criteria 2 and 3.
   - Decision 8 counts an answer without an id as today, so `proceed-to-delivery` sent this way clears a refused final gate. Decision 6 lets it clear the shown escalation. Decision 1 leaves both raises open. The fixture above shows the write and the override.
   - The existing spec does not ask for this: it allows a missing id only when the ticket's log holds no raise at all, and this log holds two.

   Required:
   - State in Decision 2 that the raises are read from, and the answer file is stored in, the same run directory that `emit-event.sh` writes the event to: same checkout, same ticket spelling. If the command cannot establish that, it refuses, exits non-zero and says that nothing was recorded.
   - Resolving both as `emit-event.sh` does, or refusing with a message that names the right directory and spelling, are both fine. The design must choose one, and must say what `--out` means then.
   - Keep the no-raise row for a log that really holds no raise.
   - Add the rule to the spec delta and the coverage map. Tests: two open raises, no id, (a) a lower-case ticket and (b) run from a linked worktree. In each case no event without an id is recorded and the gate stays refused. Both are red on today's code.

### Non-blocking notes

- Decision 4 says a value that starts with `--` "was never recordable". That is not true. `concertino answer T-3 "--squash merge, yes"` records today (fixture, rc=0), because the parser matches only a bare `--name` or `--name=value`. The new refusal is loud, so it is acceptable, but correct the sentence. Or refuse only arguments without a space, which keeps such answers working.
- `--escalation-id X --escalation-id Y`: the parser keeps the last one without a message. Refuse an option given twice; it is the same class as Decision 4.
- Decision 7: use the process's own id for `escalation.answered` and `escalation.malformed`. `try_resolve` reads the newest raise again (`read_raised_field escalation_id`), so a malformed `answers/<X>.json` would be reported against Y. The telemetry delta already asks for "the raise it waits for". Add a test for the malformed case.
- Decision 7, "reads the logged line back": look for the own id in the log, not at the last raise. Another raise can land in between, and its line has an id.
- When the dashboard answered Y but no waiter has logged it yet, and X is open, a late answer without an id now gets the list (exit 1), not "already answered". Nothing lands wrong: Y's printed command then gives exit 2. Checking `answer.json` as well would give the clearer message.
- `lib/cli/completion.js` does list options for `answer` (lines 31, 32 and 49), so task 2.4's "if" can go. The header comment in `bin/concertino` (line 11) also shows the command line.
- Nothing is over-built. The per-escalation file, the gate rule and the waiter rule are each needed.
