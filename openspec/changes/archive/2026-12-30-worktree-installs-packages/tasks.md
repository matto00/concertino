## 1. Scripts

- [x] 1.1 Add `core/scripts/lib/installed-tree.cjs` (design decision 3) with an exit status for match, mismatch, unverifiable and nothing-to-install
- [x] 1.2 Rewrite the `linkModules` loop in `core/scripts/setup-worktree.sh` per decisions 2, 4, 7 and 9; update the header comment
- [x] 1.3 Add the unnamed-folder warning (decision 6) and the scratch guard (decision 8)
- [x] 1.4 `stack.sh`: use the check in `refresh_modules`, drop `CONCERTINO_STRICT_MODULES`, clear pending markers where it installs
- [x] 1.5 Update the rendered copies under `scripts/concertino/` the way the repository does it
- [x] 1.6 `assert-phase.sh setup` fails while an install marker is pending

## 2. Tests

- [x] 2.4 Cover stale markers (folder unnamed or no longer npm) and a shrinkwrap-only folder, in setup and in `stack.sh`. Make the stack test's fixture lock files valid JSON; do not relax its copy control

- [x] 2.1 New shell test with a stand-in `npm` and local fixtures covering every spec scenario, the non-npm cases (including pnpm/yarn/bun), a workspaces lock file, the pending marker against `assert-phase.sh setup`, and `GIT_*` stripping; add it to the `test` script in `package.json`
- [x] 2.2 Keep `stack.test.sh` and the other setup-worktree tests passing
- [x] 2.3 Verify the installed-tree check against a real project's installed folders, read-only, and measure the times of decision 9

## 4. Settled after the design gate (skeptic-design-3 notes; binding)

- [x] 4.1 Say in the spec requirement and `docs/config-reference.md` that an existing folder with no pending marker is kept, even when the lock file changed since
- [x] 4.2 A decision 2a failure also writes the pending marker, so `assert-phase.sh setup` fails on a re-run; it clears like any other
- [x] 4.3 A redone folder that ends at "nothing to install" counts as success and removes its marker
- [x] 4.4 When the guard needs its own `.gitignore`, it also covers `node_modules/` and `package-lock.json` in that folder

## 3. Docs

- [x] 3.1 `docs/config-reference.md`, the `linkModules` schema description, `docs/ticket-stacks.md` if affected, both scripts READMEs; measured times written down. Keep additions small
