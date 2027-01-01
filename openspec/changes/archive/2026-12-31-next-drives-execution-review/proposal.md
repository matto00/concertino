## Why

The rules for building and review are the densest part of the orchestrator prompt and the source of most ordering
mistakes. `concertino next` (CON-331) already decides them in code from the run's log, but no role calls it.

## What Changes

- The orchestrator follows `concertino next` and `concertino done` from the first executor to the last review.
- The prompt text for that stretch is deleted: the execution loop, verdict handling, the final gate, the budget rules,
  the execution counters and the legacy state conversion.
- `next` gets the steps it lacks: applying a passing review's `Fix before merge` list; no reviewer over uncommitted
  changes; a new review when a refusal was fixed only in planning documents; no unproven worktree path in any answer.
- `next` hands each step the values the orchestrator used to keep (counts, ports, flags, debug budget).
- `workflow-state.md` loses its budget fields and counters. Standing constraints stay where they are.
- **BREAKING** (internal): `check-cycle-budget.sh` is removed; `next` counts from the log.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `next-action`: notes step, uncommitted changes, planning-only fixes, step values, the orchestrator follows it.
- `cycle-counters`: the counters are counted from the log; the state-file budget check is removed.
- `blocking-rule`: who checks what changed while a `Fix before merge` list is applied.
- `gate-report-numbering`: where the evaluator's report header gets its count.

## Impact

`lib/next/*`, the orchestrator, executor and evaluator role sources, the workflow-state template, the script copies
under `scripts/concertino/`, tests, and `docs/next-replay.md`. Projects get the new prompt at their next
`concertino sync`; a project that sets `skipSync` (helio does) keeps the old one until someone syncs it.

## After the merge

Three criteria of the ticket can only be shown once this prompt is in use: five deliveries here, ten in helio, and
orchestrator tokens per ticket before and after. **The driver checks them** and records them **as a comment on
CON-341**.

**Tokens.** The command is `concertino report tokens --json --out=<repository>`. The figure is
`tickets[].byRole.orchestrator` of the tickets whose `status` is `complete`: the four kinds (input, cache write, cache
read, output), each as its own mean, never summed. Tickets of one speed are compared with each other.

`.concertino/baselines/tokens-2026-12-29.json` holds no figure to compare with: 123 merged tickets, none of them
complete. On 2026-12-31, before this change merged, the same command showed 17 complete tickets of 146 in this
repository, with an orchestrator mean of 176 input, 549,780 cache write, 23,685,398 cache read and 85,776 output.

- **Before:** just before a repository takes this prompt (here: before the sync that follows the merge; helio: before
  it is synced), the driver runs the command and records the complete tickets, their number and the four means.
- **After:** the driver runs it again once the deliveries are done, over the complete tickets whose run started after
  that sync. Delivered tickets that are not complete are counted and named, never averaged.
- A repository with cost tracking off has no records, so it gives no figure.

**The deliveries.** For each of the five and the ten, in `.concertino/runs/<ticket>/events.jsonl`:

- there is a `run.end` with `status=delivered`;
- no evaluator pass was made stale by order: the last evaluator `PASS` before each final-gate verdict names the same
  `head_sha`, or the two commits differ only under `openspec/`;
- no manual nudge: the driver sent the orchestrator nothing but `RESUME`. The log cannot show this, so the driver says
  it from its own session.

The comment has one line per ticket with these three answers.
