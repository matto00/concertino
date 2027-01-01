# Driver rulings

A driver session may decide a few escalations itself. It records them as its own, so the log never shows them as the
owner's answer or as an orchestrator approving itself.

```
concertino rule <escalation-id> <option> --reason "<why>" [--out=DIR]
```

It appends `escalation.answered` with `answer_source=driver` and the reason, and wakes a waiter if there is one. Exit
status: 0 recorded, 1 refused, 2 already answered. Every refusal records nothing.

A run no longer waits (docs/form-answers.md): read the question with `concertino ask <escalation-id> --show`, rule or
ask by form, then check `concertino verify <escalation-id>` (exit 10 for a ruling) and send the run `RESUME <ticket>`.

## What the driver may rule

`core/scripts/lib/answer-policy.json` decides, by the exact set of options the escalation offers. Anything it does not
list is the owner's.

| Options offered | The driver may choose |
| --- | --- |
| `fold-in`, `standalone`, `discard` | any of the three |
| `proceed-to-execution`, `extend-design-gate`, `halt` | `extend-design-gate`, once |
| `proceed-past-evaluation`, `extend-evaluator-gate`, `halt` | `extend-evaluator-gate`, once |
| `proceed-to-delivery`, `extend-final-gate`, `halt` | `extend-final-gate`, once |

"Once" is per gate per run: after any answer to a question offering that extra round, by anyone, the next one is the
owner's. A timeout does not count. The count starts again after a delivery.

A question its raiser marked may also be ruled while the owner is away (below).

Also refused: `halt`, any option that passes a refused gate, a question with several parts, a question the owner already
answered in a form, and a split between two final reviewers (it offers `proceed-to-delivery`, `rework-after-split`,
`halt`, which matches no rule). A split answered `rework-after-split` does not count as the final gate's extra round, so
a later final-gate budget escalation in the same run can still get the driver's one round.

A driver ruling clears no gate. Only the owner's verified form answer does (docs/form-answers.md), and `concertino
verify` exits 10, not 0, for a ruling.

## Marked choices, while the owner is away

A raiser marks a question `internal=true undo="<how to reverse it>"` when the choice is internal and easy to undo. An
executor, evaluator or skeptic writes `Internal: yes` and `Undo:` lines in its `ESCALATION` report, which the
orchestrator copies. A raiser does not mark, and the driver does not rule, a question that touches something the user of
the product sees, security, data, cost, dependencies, permissions, merge rules or scope.

`rule` accepts an offered option of a marked question only when the owner is away, and refuses when:

- the mark or the undo text is missing;
- it has several parts, fewer than two options, or a raiser other than orchestrator, executor, evaluator or skeptic;
- any option is one of the policy's (a gate, an extra round, a triage) or `halt`, `retry`, `fallback`, `update-again`,
  `human-merge`, `rework-after-split`, `as-recommended`, `leave-open`, `approve` or `deny`, or holds one of those that
  has several words. An option is read as its words (letters and digits, any case), so punctuation hides nothing;
- any option has the word `halt`, `stop`, `cancel`, `abort`, `proceed`, `extend`, `merge`, `ship` or `deliver`;
- the chosen option has the word `park` or `wait`;
- the latest verdict of any reviewer at any gate since the last delivery does not pass (`ESCALATION` verdicts aside). So
  a marked question raised during a fix round is the owner's.

A question whose options are exactly a row of the table above follows that row, marked or not.

**What the mark does not prove.** It shows only that the raiser chose to mark the question, not that the choice is
internal, reversible or outside the subjects above. No code can judge that. The words refused are a backstop: a question
that halts a run or passes something in other words is accepted when marked. What guards it is the raiser following its
role, the driver reading the question and context, and the list you read afterwards.

### Away

```
concertino away open     # raises the question you answer by form
concertino away close    # ends it
concertino away          # the state, and every driver ruling since it last opened
```

You are away only once you have answered the `start-away` form, and `concertino verify` of that answer says it is yours.
No log line opens it. An answer with a note does not open it, because the note may hold a condition: run `away open`
again. It ends at the first of: 12 hours after that answer, `away close`, or any other concertino form
you answer. The list names each ruling's ticket, question, choice, reason and how to undo it; runs already pruned are not
in it. The away log (`.concertino/runs/AWAY-0/`) is no ticket and no run.

`concertino verify` of a ruling on a marked question looks at those periods again. It exits 10 only when every driver
line of the question is timed inside a period, at or after its start and before its end; the period may have ended
since. Otherwise it exits 12, also when the away log is missing or a log cannot be read. A later `start-away` line ends
the period before it from that line's time on, whether or not it verifies. A ruling on an option set of the table above
needs no away period.

## Stack runs

A `STACK-<n>` run follows the same rules, counted in its own log. A ruling clears none of its gates and none of its
members' gates. The count is per run: a stack that is closed and built again is a new run with new round budgets, and so
is each member's own run.

## Spawned orchestrators only

The orchestrator records `run.topology` (`spawned` or `root`) every time it enters its role. `rule` refuses unless every
such record since the run started says `spawned`. An `--inline` run and a run
rendered before this has no such record or says `root`: the owner decides.

## When a ruling cannot be logged

No run goes on with a ruling that is not in the log. If the event cannot be written, nothing is left behind and the
question stays open. If `rule` is killed between writing the answer file and the event, the question stays open, and later
answers report the file to remove (with `rule.lock`, in the run folder). Nothing replaces that file automatically.

## Limits

This records and refuses honestly made calls. **It is not a security boundary.** Agents run as the same user as the
owner: any of them can write the run log or an answer file, emit `run.topology`, or (for a question without the form
stamp) record an answer with `concertino answer`.

A forged `answer_source=driver` line passes no review and no merge. `verify` does not check who wrote it, the verdicts
or the topology, so it still reads as a ruling:

- on an option set of the table above, at any time;
- on a marked question, when the time written in it falls inside a real away period, even if it was written later;
- on a marked question, when the lines that ended a period were edited or removed. A run pruned after the period takes
  its answers with it, so the period reads longer, though never past 12 hours.

A forged line can end an away period and never opens one. A ruling that was honestly made on a marked question reads as a
mismatch (exit 12) once the away log or the transcript of your `start-away` answer is gone, after an upgrade of
concertino changed the description of `start-away`, or when you answered a form between `rule`'s check and its write.
Raise the question again.

- The command matches the options, not the question's wording. Whoever raises a question chooses its options, so the
  driver must still read it.
- The topology rests on the orchestrator role being followed. An inline session that skips the record is not detected.
- The design gate raises its three options early when one change request survives a round. The driver may grant its one
  extra round there too.

Run `concertino sync` in a project before using `rule`; it refuses rendered scripts that predate driver rulings.
`concertino answer --channel=self-approved` is no longer accepted.
