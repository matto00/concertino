## Standing Constraints

- [C1] Run `uptime` and `free -g` before every test run and every 3 minutes during long ones; tests under `nice -n 19`, at most 2 parallel workers, long suites in chunks, shell suites in the foreground; pause and poll if 1-minute load > 10 or available memory < 8 GB.
- [C2] Never kill a process, never use `timeout` wrappers, never look up parent/child processes. Never touch helio or tessera.service, the CON-157/CON-222/CON-225 worktrees or PRs #170/#180/#181. Never read or print secrets files or dump the environment. Edit files only with Write/Edit. No Linear writes. A refused tool call is parked and reported, never retried another way.
- [C3] Tests use scratch repos only; never run `init` against, or edit the `.gitignore` of, a real repository outside this worktree (never `~/Development/concertino-sandbox`).

## 1. Implementation

- [x] 1.1 Add `lib/cli/gitignore.js` (design D1-D3) and call it from `cmdInit` (D4); print one line saying what was added or that nothing was needed.
- [x] 1.2 Add the doctor check (D5).
- [x] 1.3 Update `docs/config-reference.md` ("Rendered output": what `init` ignores, setup (a) consequence, fresh clone needs `sync`, keeping the config tracked) and `docs/adapting-to-your-project.md`.

## 2. Tests (scratch directories under the OS temp dir only)

- [x] 2.1 `test/init-gitignore.test.js`: fresh repo (assert with `git check-ignore`, both ignored and not-ignored paths), re-run byte-identical, partial/negated/CRLF/no-final-newline existing files, an existing `.concertino/roles/` ignore and `/scripts/*` + `!/scripts/concertino/` (both asserted with `git check-ignore`), the setup-(b) docs block line change, this repo's own `.gitignore` copied into a scratch dir gains nothing, non-git dir, doctor warns / ok / silent with unchanged exit status.
- [x] 2.2 Scratch-repo end-to-end: `init`, commit, run `setup-worktree.sh`, assert success and that ignored rendered files are in the worktree.
- [x] 2.3 Run the new test and the related existing suites, then the `npm test` gate.
