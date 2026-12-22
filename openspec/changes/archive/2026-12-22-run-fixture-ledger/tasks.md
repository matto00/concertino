## Standing Constraints

- [C1] No Linear write tool may be called for the rest of this run; record intended changes under LINEAR_SKIPPED.

## 1. Script

- [x] 1.1 `core/scripts/fixtures.sh`: `record`, `check`, `teardown` per design 2-8
- [x] 1.2 `test/scripts/fixtures.test.sh` per design "Testing", red arm first; add it to `npm test`
- [x] 1.3 Mutation proof: break the post-delete `exists` check (and the other-run guard) in a temp copy, show the test fails, restore; keep the transcript in the report

- [x] 1.4 From the design gate, each with a test: upper-case `TICKET` as `emit-event.sh` does; an id that was `release`d and is still returned by `probe` must not fail as unrecorded for ever; define how `fixtures.sh` finds the worktree when given only `TICKET`; project commands get closed stdin and a bounded timeout

## 2. Config and rendering

- [x] 2.1 `devData` in `config/concertino.schema.json` and `lib/config.js` validation (delete and exists together; exempt needs kind and reason)
- [x] 2.2 `lib/cli/render.js`: write the variables only when configured; tests
- [x] 2.3 Ship `fixtures.sh` wherever scripts are rendered or listed

## 3. Lifecycle

- [x] 3.1 `core/scripts/cleanup.sh`: teardown step, refusal, override, `fixtures=` field; tests
- [x] 3.4 `lib/ui/retention.js`: keep runs with a live claim; test
- [x] 3.2 Role rules in executor, evaluator, skeptic
- [x] 3.3 Orchestrator: teardown at Delivery and on halt/park; report modified and exempt in the closing comment

## 4. Docs and renders

- [x] 4.1 `docs/config-reference.md` and `core/scripts/README.md`, stating the unrecorded-row limit
- [x] 4.2 Re-render this repo's tracked copies; `.claude/settings.json` must not change
