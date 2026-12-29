# Scaled delivery

Status: draft for review, 2026-12-28. Replaces the trigger in CON-267.

## Why

Every helio run used the same speed, whatever the ticket. CON-267 proposes classes after planning. A sample of 82 tickets
and the diffs of 421 deliveries support that timing, and correct two assumptions.

- **Ticket text can raise the process but not lower it.** Classified from text, "light" maintenance tickets took a median
  5.3 h and "heavy" ones 1.7 h. For bugs and follow-ups text separated heavy from the rest but not light from standard.
- **What the change touches does predict cost.**

| Changed lines | Tickets | Median hours | Design round 1 refused | Evaluator failed | Final gate refused |
| ------------- | ------- | ------------ | ---------------------- | ---------------- | ------------------ |
| under 50 | 34 | 1.6 | 49% (under 150) | 29% | 3% |
| 50 to 150 | 39 | 1.9 | | 38% | 13% |
| 150 to 400 | 91 | 2.2 | 59% | 37% | 9% |
| 400 to 1,000 | 94 | 2.8 | 87% | 55% | 19% |
| over 1,000 | 163 | 4.6 | 95% | 75% | 31% |

(Percentages are the share of tickets where it happened at least once. Migrations are the hardest kind: 5.9 h, 87%, 33%.)

## Profiles

| | `mechanical` | `standard` | `critical` |
| - | - | - | - |
| For | Behaviour must not change: splits, moves, renames, advisory bumps | Everything else | A risk surface is materially changed |
| Plan | Ticket plus the check command | Full, or one page when small | Full, with a risk section |
| Design gate | none | yes | yes |
| Evaluator | none | yes | yes |
| Final skeptic | yes, and it runs the check | yes | yes |
| Dev servers | only if a UI file changed | only if a UI file changed | as today |

"Small" means one known cause, up to 150 changed lines and 3 source files. An unknown cause, a flaky test included, is
never small: a one-line timing fix in the sample took four design rounds.

**Owner decision, 2026-12-28:** only `mechanical` may merge without all three reviews. A separate `small` profile that
skipped them was considered and rejected. Those tickets are 9% of hours, and 6 of 73 past ones had a final refusal.

**The final skeptic runs on every profile.** Every project gate, CI and the merge checks also stay.

Risk surfaces: auth and permissions, untrusted input, secrets, migrations, data deletion, breaking or externally used
contracts, CI and merge rules. "Any public contract" is too wide: it made 14 of 16 feature tickets critical.

## Choosing

1. **At the ticket.** `Surfaces:` and labels can only raise the floor.
2. **After the plan**, from its file list and size estimate, by path rules in the config. No model decides.
3. **Before the PR**, against the real diff. If it outgrew its profile, the skipped steps run now.

A profile only goes up during a run. The owner or driver can raise one by hand. Only the owner can lower one.

`mechanical` needs a check that can prove behaviour did not change, named in the ticket: for a split, line limits, the
same test names and results, and identical built output. No check, no `mechanical`. It also runs a search first for tests
and scripts that name the moved paths, which caused two of the sampled overruns.

Profiles replace the `fast` / `default` / `slow` speeds. Model choice becomes a field of the profile, which is where
CON-266 plugs in.

## The merge gate must change

`check-gate-verdicts.sh` requires three verdicts and says no setting turns a gate off. `mechanical` is the one exception,
approved by the owner on 2026-12-28.

- The gate script works out the profile itself, from the real diff. A profile recorded by an agent can only make it stricter.
- It reads the profile rules from the **base branch**, so a change cannot relax the rules for itself.
- It needs the named check passing at that exact commit, run through `run-gate.sh`.
- Any doubt, such as an unreadable rule or an unknown path, means `standard`.
- Changes to concertino's own gates, roles or profile rules are always `critical`.

A `mechanical` run still writes `tasks.md` and `changed-files.md`, because the constraint and squash checks read them.

## What to expect

The gains to look for:

- **Paperwork.** Nine sampled splits added about 231,000 lines of change documents for 70,000 lines of source.
- **Mechanical work.** Eleven of 16 sampled maintenance tickets fit a standing job, and took 48.8 of 59.3 hours.
- **Attention.** Review effort goes to the 39% of tickets that use 59% of the hours.

## Standing jobs

Recurring chores stop being one ticket each. A scheduled driver session runs one job: file splits, security advisories,
dead code, small parked tidy-ups. One job, one standing ticket, one PR per run, always `mechanical`, always with its check
script. If the check fails, it files a normal ticket and stops. Start with file splits, whose check bundle must be
written first. The schedule is the owner's to set.

## Approaches considered

| Approach | Trade-off |
| -------- | --------- |
| **Path and size rules after planning (picked)** | Predictable and testable. Rough at the edges, which step 3 catches |
| Classify from the ticket | Simplest, and the sample shows it does not work downwards |
| Let the orchestrator judge | Flexible, but an agent choosing its own scrutiny is a conflict of interest |
| Owner picks a speed per ticket | Exists today, and was used on none of 466 recorded runs |

## Done when

- The chosen profile, the rule that chose it and each skipped step are events, shown in the fleet pane.
- A diff that outgrows `mechanical` cannot merge until the design review, the evaluator and the skeptic have run.
- Replaying the 421 deliveries shows which profile each would have had. **Every refusal among the would-be `mechanical`
  ones is read by hand first,** including HEL-1967, where a split caused a real regression. The check must catch it.
- After 30 tickets, results per profile are compared with the table above.
