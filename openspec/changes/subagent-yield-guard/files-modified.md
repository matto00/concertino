# Files modified

- `core/scripts/yield-guard.cjs` — new hook script (record on PostToolUse, block on SubagentStop)
- `scripts/concertino/yield-guard.cjs` — tracked render of the new script
- `core/scripts/README.md` — table row for the script
- `scripts/concertino/README.md` — tracked render of the README
- `lib/cli/yield-guard.js` — new: settings, hook merge and doctor check
- `lib/cli/agent-guard.js` — the handler merge is now per event and per feature (`setHandler`, `removeHandlers`), shared with the yield guard
- `lib/cli/claude-settings.js` — the planner applies the yield guard
- `lib/cli/doctor.js` — "Yield guard" section
- `lib/config.js` — `yieldGuard` defaults and validation
- `config/concertino.schema.json` — `yieldGuard` block
- `test/yield-guard.test.js`, `test/yield-guard-render.test.js` — new tests
- `test/config.test.js` — schema section order
- `docs/yield-guard.md` — new
- `docs/config-reference.md` — `yieldGuard` section and top-level row

`types/index.d.ts` holds no config types, so task 2.1 changed nothing there.

## Debugging record

1. **Root cause:** the rendered-script lint layer rejects an unused catch binding, and the new script had `catch (_)`.
   **Probe:** `npm test`. **Output:** `scripts/concertino/yield-guard.cjs:81 no-unused-vars _`. After `catch {`, the lint test passes.
2. **Root cause:** `core/scripts/README.md` was edited without its tracked render.
   **Probe:** `bash test/scripts/rendered-scripts-drift.test.sh`. **Output:** `README.md` under content differs; 20 passed, 0 failed after copying the render.
