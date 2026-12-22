## 1. State, script and test

- [x] 1.1 Write `test/scripts/check-cycle-budget.test.sh`, record that it fails before the fix, and add it to the `package.json` test chain
- [x] 1.2 Add `core/scripts/check-cycle-budget.sh`, list it wherever scripts are enumerated for sync, and commit its rendered copy in `scripts/concertino/` (do not change `.claude/settings.json` or the agent guard)
- [x] 1.3 Replace `CYCLE` with `EXECUTOR_RUNS` and `EVAL_CYCLES` in `core/workflow-state.template.md`; comment what `SKEPTIC_CYCLE` counts

## 2. Roles

- [x] 2.1 Update `orchestrator.md`: increments, budget check through the script and every result branch (design Decision 4), owner grant, legacy resume (4a), evaluator input, resume wording, event fields
- [x] 2.2 Update `evaluator.md`: input, report heading, final-cycle rule
- [x] 2.3 Search adapters, skills and other roles for the old field and update

## 3. Consumers

- [x] 3.1 Reducer, drill-down, fleet rows and `lib/cli/fleet.js`: new fields, legacy `cycle` tolerated
- [x] 3.2 Fleet pane (`hooks/fleet-pane/`, `types/index.d.ts`): same
- [x] 3.3 Rename the budget escalation context label
- [x] 3.4 Tests for new events and legacy `cycle` events; docs (`core/scripts/README.md`, `docs/dashboard.md`)
