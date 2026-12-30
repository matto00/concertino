## 1. Config and hook wiring

- [x] 1.1 Schema and `withDefaults`: `costTracking.tokens` (D1); tests for fresh, `{}`, `enabled` true/false, and `migrate`
- [x] 1.2 `claude-settings.js`: three hooks, replace the old command, remove only ours when off; tests with a project's own hooks, alone and sharing an entry
- [x] 1.3 Render the dollar flag into `.concertino.env`; update the hook check in `config.js` and `doctor.js`
- [x] 1.4 Test: `concertino init` then `sync` in a temp dir wires the hooks with no config edit

## 2. Recording

- [x] 2.1 Rework `report-cost.sh` (logic in a new `core/scripts/lib/*.cjs`) per D2-D4
- [x] 2.2 Tests on fixture transcripts: duplicate message ids, output growing across lines of one id (within one firing and between two), backticked `TICKET_ID`, two hooks at once, resume, repeated firing, dollars off/on, each attribution rule and segment end, unrelated session, no transcript text in any event or output
- [x] 2.3 Real probe in a throwaway temp project (its own `.claude/settings.json`, cheap model, `claude -p`): payload and transcript shapes for a resumed sub-agent and an inline command; compare recorded totals with a per-`message.id` count. Report what differs from the fixtures; if it cannot run, say so

## 3. Metric and views

- [x] 3.1 `lib/token-metrics.js` per D5, with tests for complete, partial, legacy, missing and empty cases, and a delivered run with no `agent.spawn` events; fixtures use the real event shape
- [x] 3.2 `concertino report tokens [--json]` and help text
- [x] 3.3 METRICS expanded-tier rows; reducer, spend and drill-down per D7; tests

## 4. Docs

- [x] 4.1 `docs/config-reference.md` (defaults, how to switch off, what is read, limits), `docs/dashboard.md`, scripts README; rendered copies of changed core scripts as the repo's drift checks require
