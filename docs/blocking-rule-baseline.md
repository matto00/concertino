# Blocking rule: the baseline

The figures the blocking rule (CON-328) is measured against: helio before the
rule. Totals only. After 10 helio tickets, and again after 30, rounds per
ticket, gate re-runs after the PR and defects found after merge are reported
together. The rule does not stay if defects found after merge rise.

## Command

Run over a saved copy of helio's run logs, with the defect list compiled from
its ticket provider. `--since` keeps the tickets delivered inside the defect
window.

```bash
concertino report rounds --runs=<saved runs folder> --since=2026-11-29 --defects=<defect list>
```

A later report uses the same command with `--since=<the day the rule was
installed>` and `--first=10` or `--first=30`, and a defect list compiled by the
counting rule below.

## Figures

312 delivered tickets, first delivery 2026-11-30 to 2026-12-29. They include
test, CI and refactoring tickets.

| Review verdicts per delivered ticket | All  | Refusals |
| ------------------------------------ | ---- | -------- |
| Design skeptic                       | 2.62 | 1.55     |
| Evaluator                            | 2.50 | 0.74     |
| Final skeptic                        | 1.61 | 0.33     |
| All                                  | 6.73 | 2.62     |

| Gate re-runs after the PR      | Share               |
| ------------------------------ | ------------------- |
| Tickets that opened a PR       | 106 of 308 (34%)    |
| Runs that opened a PR          | 105 of 309 (34%)    |

Finding classes: none recorded, as verdicts carried none before this rule.

| Defects found after merge                     | Per 100 delivered tickets |
| --------------------------------------------- | ------------------------- |
| All in the window (65)                        | 20.8                      |
| Created within 1 day of delivery (by date)    | 16.0                      |
| Created within 2 days of delivery (by date)   | 17.0                      |

Days of observation after delivery: 0 to 29, mean 16.2. A shorter observation
gives defects less time to show, so compare a 10-ticket or 30-ticket report
with the 1-day and 2-day rows, not with the total.

## Counting rule

- A ticket counts if it was created after a delivered ticket merged, and it
  reports wrong behaviour which that ticket caused, built in, or left in what it
  set out to fix.
- A ticket of mixed leftovers counts once if one item is such a fault, visible
  layout faults included.
- The cause comes from the ticket text, else from which delivered ticket first
  built the faulty part (title or read-only git history); otherwise the case is
  unclear.
- Not counted: older faults, ideas, tidy-ups, missing tests, and tickets filed
  before the merge.

## Limits of the list

- Window: defect tickets created 2026-11-29 to 2026-12-29 (UTC), archived
  tickets included.
- The compiler's estimate of the true number is 50 to 80; 65 is what the rule
  counted.
- 39 unclear cases and 54 cases that were only about tests or CI are left out.
- 82 tickets labelled Bug and 125 of the 355 without that label (chosen by
  title) were read; the other 230 were judged by title only. Mostly the first 9
  to 14 lines of a description were read, not always the whole text.
- For 14 defects the cause was taken from git history or a ticket title, not
  from the defect's text.
- 12 of the defect tickets are tickets of mixed small leftovers.
- Only 22 of the 65 carry the Bug label, which was hardly used on tickets
  created before 2026-12-16. Compare by the same method, not by label.
- One defect was filed after its ticket merged but before that run ended.
