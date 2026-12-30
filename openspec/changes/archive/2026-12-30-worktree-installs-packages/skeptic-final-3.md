## Skeptic Report — final gate (round 3, skeptic-final-3.md)

Reviewed HEAD `8541869351f0bb3a89834a051c4ab69949b8b903` against the live review base `a1b9eefff8f04db9da371cd28d6e0d9ebbba3ad3` (`origin/main` after a fetch; no newer commit there).

### What I verified (with evidence)

- Read ticket.md, the binding spec, design.md, both earlier final-gate reports, `evaluation-5.md` (as claims), and the diff of the scripts, docs, schema and library.
- **Changes since the round 2 review (`04ad6a3`).** No change to this ticket's scripts, tests, config or docs. The new content is the merges of `main` and the archived spec. `openspec/specs/worktree-packages/spec.md` matches the reviewed spec delta apart from the requirements heading. The `package.json` conflict of the first merge was resolved to `node test/run.js`; the runner leaves no file out, and `worktree-packages.test.sh` ran under it.
- The rendered scripts and the library under `scripts/concertino/` differ from `core/scripts/` only by the sync header line.
- **`npm test`, run fresh:** exit 0; 197 of 197 files passed, 0 failed, 0 not run. `worktree-packages.test.sh` 85 passed, 0 failed.
- **The tests can fail.** In three disposable copies of `core` and `test`, each with one mechanism disabled: the installed-tree check (the 5.x cases fail), the pending-marker redo (3.5 fails), and the dot-entries rule (5 of the 11.x cases fail).
- **End to end with the real `npm`,** offline, with local tarball dependencies and a throwaway project:
  - A matching main checkout is copied.
  - A main checkout changed by `npm install --no-save` is detected, and `npm ci` installs only the lock file's package. `git status` in the worktree stays clean.
  - A second setup installs nothing.
  - With the guard in place, `npm install` in a scratch subfolder left the root `package.json` and lock file unchanged. Without a guard, `npm prefix` resolves to the main checkout.
- **Acceptance criteria.**
  1. Named folders are installed or setup fails: the `pkg_populate` loop and `pkg_missing` in `core/scripts/setup-worktree.sh`, with `assert-phase.sh setup` failing on a pending marker. Times are written down in `docs/config-reference.md`.
  2. Lock file: only `npm ci`, with a backup, compare and restore in `pkg_install`.
  3. No npm: a folder that is not an npm folder gets a note only; suite cases cover pnpm, yarn and bun.
  4. Guard: `write_scratch_guard` writes only where git ignores the file and never over an existing one; checked with the real `npm` above.
- The added lines of the diff hold no local machine path (the pattern does find a planted line) and no private project name. No closing keyword in the commit messages.
- Not re-run this round: the timing measurements and the read-only check against a real project.
- UI review: none configured.

### Verdict: CONFIRM

### Non-blocking notes

- The notes of round 2 still apply: the cache-only condition in `refresh_modules` has no case in `stack.test.sh`, and `pkg_install` checks only that the folder exists after `npm ci`.
- `evaluation-5.md` is still untracked in the worktree and needs to be committed with this report at delivery.
