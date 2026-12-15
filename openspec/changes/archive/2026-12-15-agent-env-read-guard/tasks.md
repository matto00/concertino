## 1. Red first

- [x] 1.1 Write `test/agent-guard.test.js`, `test/agent-guard-render.test.js` and the redaction cases in `test/scripts/persist-evidence.test.sh` before any implementation; run them, save the raw failing output to `openspec/changes/agent-env-read-guard/evidence/red.txt`, commit tests and output.

## 2. Guard

- [x] 2.1 `core/scripts/lib/shell-words.cjs`: tokenizer (D3)
- [x] 2.2 `core/scripts/agent-guard.cjs`: rules, refusal text, failure behaviour (D2-D6)
- [x] 2.3 `core/scripts/env-keys.cjs` (D10)
- [x] 2.4 `test/agent-guard-mutation.test.js`: one mutation per rule

## 3. Render

- [x] 3.1 `agentGuard` in `lib/config.js`, `config/concertino.schema.json` (D8)
- [x] 3.2 `lib/cli/agent-guard.js`; wire into emit, diff, doctor, help (D7)
- [x] 3.3 Malformed settings file is left untouched, with a warning and a non-zero exit (D7)
- [x] 3.4 OpenCode plugin and Codex hooks file (D7)
- [x] 3.5 `test/scripts/agent-guard-render.test.sh`, added to the `npm test` chain

## 4. Redaction

- [x] 4.1 `core/scripts/redact-secrets.cjs`; use it in `persist-evidence.sh` (D9)

## 5. Prompts and docs

- [x] 5.1 `{{block:secretsRule}}` in all five roles; fleet-driver lane-brief section (D11)
- [x] 5.2 `docs/agent-guard.md`, `docs/config-reference.md`, `docs/harness-capabilities.md`, `core/scripts/README.md`, README pointer

## 6. Finish

- [x] 6.1 Copy new and changed `core/scripts/` files to `scripts/concertino/`
- [x] 6.2 Confirm `.claude/settings.json` is unchanged on the branch
- [x] 6.3 Full `npm test` green

## Standing Constraints

- [C1] Never read, grep, source or print a real `.env`, `.env.*` or `.concertino.env`, and never dump an environment. Tests use invented values in temp directories.
- [C2] Never install the hook into live settings: not `.claude/settings.json` in this repo, the main checkout, helio or the home directory. No sync at this repo's root.
- [C3] Run everything under `nice -n 19`, one test process at a time.
