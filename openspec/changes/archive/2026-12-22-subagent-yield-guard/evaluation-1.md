## Evaluation Report — Cycle 1 (evaluation-1.md)

Reviewed HEAD `5646aa6d5dfbf10b7ac4b3a550598921c2297ffe` against live base
`a262e2e521fbd3ec8b3a466f3531cce9b7a6c241`.

### Phase 1: Spec Review — PASS
Issues: none.

- AC1-AC3: `core/scripts/yield-guard.cjs` records per orchestrator and blocks per child with a
  240 minute default limit. AC4 does not apply. AC5: off by default, two hook entries only when
  enabled, the script ships inert.
- AC2 was checked against the raw logs, not only `demonstration.md`: the hook entries in
  `settings.shipped-on.json`, the four `*.jsonl` logs and `decisions.log` in the scratch project
  match the reported events, ids and times. The live runs were not repeated by this review.
- AC5's wording is this run's reading of "opt-in" and is not owner-approved. `ticket.md` says so;
  the PR description needs to say so too.
- Tasks match the diff. `openspec validate subagent-yield-guard --strict` passes. No scope creep:
  the `agent-guard.js` change is the generalisation the yield merge reuses, with guard behaviour
  unchanged. `CONSTRAINTS` is empty.

### Phase 2: Code Review — PASS
Issues: none.

- `nice -n 19 taskset -c 0-2 npm test`, run by this review in the worktree: exit 0, node tests
  4796 pass / 0 fail, shell suites report no failures. Peak 1-minute load 5.89 sampled during the
  run, lowest available memory 46 GB.
- `scripts/concertino/yield-guard.cjs` differs from the core script only by the sync header.
- Ids are restricted before they become a file name; input errors fail open with a note on stderr.
- The added `SubagentStop` blocks re-fire `report-cost.sh` when cost tracking is on; that script
  keeps a per-agent cursor for repeated firings (read, not exercised live).

### Phase 3: UI Review — N/A
No UI in this project.

### Overall: PASS

### Non-blocking Suggestions
- `lib/cli/yield-guard.js` `checkYieldWiring` checks that the hooks exist, not that their
  `--max-wait-minutes` or matcher match the config; a stale value reads as "ok" (`diff` shows it).
