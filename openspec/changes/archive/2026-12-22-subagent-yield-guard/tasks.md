## 1. Hook script

- [x] 1.1 `core/scripts/yield-guard.cjs` per design decisions 1-6 and 8; export the decision function for tests
- [x] 1.2 Unit tests: record paths (async Agent, SendMessage resume, blocking Agent ignored), block, other parent, other role, namespaced type, per-child max wait, resume after expiry blocks again, unknown payload, unsafe ids, state-dir `.gitignore`, run as a process. Fixtures use real payload shapes
- [x] 1.3 Add the script to `core/scripts/README.md` and add the tracked copy `scripts/concertino/yield-guard.cjs`

## 2. Rendering and config

- [x] 2.1 `yieldGuard` defaults and validation (`enabled` boolean, `maxWaitMinutes` positive integer) in `lib/config.js`; types; `config/concertino.schema.json`; `schemaSectionOrder` in `test/config.test.js`
- [x] 2.2 `lib/cli/yield-guard.js` merge wired into `planClaudeSettings`; confirm the script reaches a project on sync
- [x] 2.3 `concertino doctor` warns when enabled but not wired or the script is missing
- [x] 2.4 Tests: default wires no hook (script file still ships), enable adds both entries, re-sync idempotent, disable removes only ours, coexists with agent guard and cost hooks, `diff` agrees with `sync`

## 3. Docs

- [x] 3.1 `docs/yield-guard.md` (what it does, how to enable, limits, spike evidence) and `docs/config-reference.md`

## 4. Demonstration

- [x] 4.1 In a throwaway scratch project (never this repo's or `~/.claude` settings): `concertino sync` with the guard enabled, a fixture agent named `concertino-orchestrator` that yields; using the shipped block reason unchanged; cover both a background launch and a `SendMessage` resume, each with the guard off and on, in `openspec/changes/subagent-yield-guard/demonstration.md`
- [x] 4.2 `npm test` green
