## 1. Script

- [x] 1.1 Add `core/scripts/run-gate.sh` per design decisions 2-6, and its rendered copy `scripts/concertino/run-gate.sh`
- [x] 1.2 Document it in `core/scripts/README.md` (and the rendered README)

## 2. Sync and roles

- [x] 2.1 Make `concertino sync` write `scripts/concertino/gates.json` with derived ids (decisions 3 and 8); ignore it like `speeds.json` (`.gitignore`, `lib/cli/gitignore.js`, `docs/config-reference.md`, `lib/cli/diff.js`), and test that after `init` in a fresh repo `gates.json` is ignored
- [x] 2.2 Change the `gates` block in `lib/cli/render.js` to call the script (decision 7); adjust surrounding role text only where it would contradict this

## 3. Tests

- [x] 3.1 Add `test/scripts/run-gate.test.sh`: pass, fail (status, exit code, first_error redacted and bounded), unknown id, run from a worktree, run by absolute path from a cwd with no `scripts/concertino/`, emit failure leaves exit status
- [x] 3.2 Test two same-named gates, an id collision (configured `test-2` beside two `test`), and a project synced with `--config=PATH`
- [x] 3.3 Cover the rendered role text for each harness, and add new tests to the `npm test` chain
