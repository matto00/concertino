## 1. Recording

- [x] 1.1 `emit-event.sh`: fill `gate` for evaluator/auditor spawn and resume when absent
- [x] 1.2 `lib/usage.cjs`: record `agent.return` on `SubagentStop` for concertino role agents (D3)
- [x] 1.3 `core/roles/orchestrator.md`: gate, agent_id, reason, failed-call return, budget.grant (D1); name `RUN-FACT` lines in the Phase 4 report

## 2. Reading

- [x] 2.1 `core/scripts/lib/run-facts.cjs`: join (D2) and checks (D4)
- [x] 2.2 `cleanup.sh`: report gaps before `run.end`
- [x] 2.3 Dashboard: move `agent.return` tier, show its outcome and `budget.grant` in the drill-down

## 3. Offset and docs

- [x] 3.1 Remove duplicated prompt text; record core and rendered word counts before and after
- [x] 3.2 Correct the "31 of 40" sentence and add the recording-first line
- [x] 3.3 `core/scripts/README.md` and event docs

## 4. Tests

- [x] 4.1 `test/run-facts.test.js`: join, outcome, hook, check, old-format log; the join cases include (a) a killed spawn followed by an errored spawn recorded by hook and backstop, (b) a resume without `agent_id` and one with an id nothing returned with, one with a stale id (stays open and is named), two parallel spawns, and a second stop
- [x] 4.2 Replay the check and the dashboard fold over the saved logs (read only; commit nothing from them)
