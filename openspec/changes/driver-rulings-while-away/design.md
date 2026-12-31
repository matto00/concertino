## Context

`concertino rule` (`lib/ask/rule.js`) accepts a ruling only when the escalation's exact option set is a rule in
`answer-policy.json`. `answer-verify.cjs` (`delegated`) applies the same test when a run reads a ruling. Gate checks never
read the log: only a verified owner form answer passes a gate.

## Decisions

### 1. The mark and what it proves

The raise carries `internal=true` and `undo="<one line>"` (`emit-event.sh` already writes unknown fields; no change to
it). The mark proves one thing: the raising agent chose to mark the question. It does **not** prove the choice is
internal, reversible, or outside the owner's list (what the product's user sees, security, data, cost, dependencies,
permissions, merge rules, scope). No code can judge that from a question. What guards those is the raiser following its
role, the driver reading the question and context before ruling (already required), and the list the owner reads
afterwards. The docs say this.

How the mark travels: the executor, evaluator and skeptic do not emit escalations; they return a
`Question / Options / Context` block. That block gets two optional lines, `Internal: yes` and `Undo: <one line>`. The
orchestrator copies them into `internal=true` and `undo=` when it raises for them, and never adds them to a sub-agent's
question. For its own questions it marks them itself. The auditor has no such lines.

### 2. Refusals the mark cannot override

An exact-set policy rule is matched first and behaves as today. Otherwise the marked class applies, and `rule` refuses:

| Refused when | Checked by |
| --- | --- |
| no `internal=true`, or no `undo` | raise |
| several parts | raise (existing) |
| raised by any role but orchestrator, executor, evaluator, skeptic (so never the auditor's merge questions or a script's) | raise |
| fewer than 2 options | raise |
| any option is a token of the policy (every gate and extra-round option), or a token the roles reserve: `halt`, `retry`, `fallback`, `update-again`, `human-merge`, `rework-after-split`, `as-recommended`, `leave-open`, `approve`, `deny` | raise |
| any option contains the word `halt`, `stop`, `cancel`, `abort`, `proceed`, `extend`, `merge`, `ship` or `deliver` (an option's words: lower-cased, split on every run of anything but letters and digits; a token is compared with those words joined by `-`, and one of several words also counts inside them) | raise |
| the option being chosen contains the word `park` or `wait` | the choice |
| the latest verdict of any reviewer and gate since the last delivery is anything but `PASS`, `CONFIRM` or `MERGE` (`ESCALATION` and `ESCALATION-RAISE` verdicts are skipped) | log |
| the owner is not away (decision 3) | away state |
| the orchestrator was not spawned; the owner already answered in a form | log (existing) |

`park` and `wait` do not end a run: they leave it waiting for the owner, which is what a refusal does. So a question may
offer them (`allow-worktree-render|park`), but the driver can never record one, and so never stops a run by ruling.

The mark field alone opens the class. Matching on option text can only refuse, never accept: it is a backstop, not the
test. Only the listed tokens and words are refused, so a question that halts a run or passes something in other words is
accepted when marked. That is the limit of decision 1. The raise-only refusals live in one exported function in
`answer-verify.cjs` (`internalRefusal`), used by `rule` and by `verify`, so a run accepts exactly what `rule` may write
from the raise. `verify` checks neither away nor verdicts: it reads what `rule` wrote (a hand-written log line is the same
named limit as for today's rulings).

The refused-gate test is about the log, not the question, so no wording gets past it. Its cost: after the owner passes a
refused gate, that run's marked questions stay the owner's until the gate has a passing verdict.

### 3. Away

- `concertino away open` raises a form question in the run log `AWAY-0` with options `start-away,stay` and prints its id.
  The driver asks it with `concertino ask` like any question. `start-away` is added to `gatePassing` in the policy, so it
  has fixed words (naming the limit and what the driver may then do), free text never closes it, and `rule` can never
  choose it.
- Away is open only while `verify` of the newest `start-away` answer says `owner` and the answer carries no note: a
  note may hold a condition, which no code can judge, so it opens nothing and the question is raised again. So a driver cannot open it itself
  short of forging the transcript (the existing CON-339 limit). Nothing the log alone says opens it.
- It ends at the first of: 12 hours after the form answer's time as `verify` reads it from the transcript
  (`parts[0].since`, never a log line's `t`, so no later line extends it); `concertino away close` (appends `away.closed`; anyone may, it only
  takes power away); any other `owner` or `form-hook` answer line in any run log after the opening (the owner is there).
  The bedtime away form is therefore asked last.
- Times in the log: the answer line (opened), `away.closed`, and `away_since` on every marked ruling.
- `AWAY-0` is not a ticket. `store.listTickets` leaves it out, so fleet, pane, dashboard, queue, reports and prune never
  show or remove it; `findRaise` adds it so `ask` finds it. It has no `run.start`, so `cleanup.sh`'s live-run check and
  the stack and gate scripts ignore it.

Pending the owner's answer (escalation raised on this ticket): the form as the way in, the 12 hours, and ending on any
other answered form. Each is one constant or one clause.

### 4. The list

`concertino away` prints the state, then every `answer_source=driver` answer in every run log since the latest opening:
ticket, question, choice, reason, undo. Undo is the raise's `undo`; for the policy rules it is a fixed `undo` text added
to each rule. Pruned runs are not listed.

### 5. Readers of what changes

| Reader | Change |
| --- | --- |
| `answer-verify.cjs` `delegated` | accepts a marked ruling through `internalRefusal` |
| `lib/ask/rule.js` `checkRendered` | for a marked ruling also requires the rendered `answer-verify.cjs` to know the class, else "run `concertino sync`" |
| `lib/ask/register.js` `show` | prints `internal` and `undo`; `findRaise` includes `AWAY-0` |
| `lib/ask/record.js` | reads `gatePassing` generically; for the away log its note says to `verify` and names no run to resume |
| `lib/ask/register.js` `buildQuestion` | reads `gatePassing` generically; the `--means` refusal says the description is fixed by the policy |
| orchestrator role | when to mark, copying a sub-agent's mark; the exit 10 row names the marked choice |
| executor, evaluator, skeptic roles | two optional lines in the `ESCALATION` block (this lengthens them) |
| fleet-driver skill, "What you may record as your own ruling" | adds the marked class: only while away, after reading question and context, and never for a subject on the owner's list |
| skeptic, evaluator, auditor roles; fleet pane; dashboard history | none: each already names any `answer_source=driver` as a driver ruling |
| `lib/next` | none: a marked ruling is handed back to the work like any answer, and every option set `next` itself raises with a control token also offers `halt`, so the class refuses those |
| `openspec/specs/driver-rulings` | "nothing but the options affects the result" is modified |
| docs, help, completion, `bin` header, fleet-driver skill | name the command and the class |

The owner's `overnight-routine` skill is unchanged. It defers to the project's driver skill, which says to open away.

## Recorded escalations, replayed

A scratch script ran the rule over all 154 recorded escalations of this repository. None carries the mark.

- As recorded: 42 match a policy rule (unchanged), 112 are the owner's.
- Worst case, all of them marked: 98 still refused (reserved token 42, policy token 32, several parts 10, word 9,
  refused gate 5), 14 pass. All 57 gate or budget questions (by their text) are refused. (This ticket's own three-part
  question, raised since, is one more refusal.)
- Of the 14, an agent following the role would mark 2 or 3 (`allow-worktree-render|park`, the case this ticket was written
  for; `run-cleanup|driver-cleans-up`; perhaps a `yes|no` hygiene question). The other 11 are user-visible, scope,
  permission or design choices that only an honest mark keeps out. Older logs among them carry no verdicts.

## Risks

- A raiser marks what it should not. Accepted limit, stated in the docs; the list shows it and `undo` reverses it.
- The owner is back but concertino cannot see it (no form answered). The driver closes; the 12 hours bound it.
- Forged files: this is not a security boundary. One thing is wider than before: `emit-event.sh` lets any caller write
  `answer_source=driver`, and `verify` checks neither away nor verdicts, so one direct emit on any marked question gives
  exit 10 while the owner is there. Before, that worked only for the four policy option sets. The docs say so.
