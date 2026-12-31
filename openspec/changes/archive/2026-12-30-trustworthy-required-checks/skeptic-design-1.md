## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### Spawn-cwd guard
`assert-cwd.sh` printed `FAIL cwd-mismatch`: the ambient cwd was the worktree of
another lane (CON-331). The orchestrator's brief said this could happen and told
me to use absolute paths, so I did not treat it as a mis-spawn and went on. The
guard did not pass. I checked the target directly instead: `git -C` shows the
toplevel is the CON-368 worktree, on `bug/trustworthy-required-checks/CON-368`,
at e682f0a5a203d24df981a95c630aec9f0d83f480. All reads and this one write are in
that worktree.

### What I verified (with evidence)
- `prior-reports.sh` answered `READY count=0`: no earlier design report.
- Ticket read from Linear (CON-368). `ticket.md` carries the same three "Done
  when" lines and the "Must not". Each has a design decision and tasks: 1 by D1
  and tasks 1.1-1.2, 2 by D2 and 2.1-2.3, 3 by D3-D5 and 3.1-3.5 and 4.1.
- `openspec validate trustworthy-required-checks --strict` answered valid. Both
  modified capabilities exist under `openspec/specs`.
- D1: `.github/workflows/pr-ci.yml` and the current test
  (`test/runner.test.js`, the `pr-ci.yml runs every part` test) match single
  patterns only, so an added `continue-on-error: true` or a changed collecting
  line passes today (read from code). A whole-text equality closes this.
- D2: `core/scripts/lib/ci-gate.sh` pipes the rollup into the judge, and the
  three fakes of case M answer without reading stdin. The only other `node` call
  in `check-pr-mergeable.sh` is behind a recorded run, which `ci_case` does not
  make, so `cat >/dev/null` does not reach an inherited stdin in case M. I did
  not reproduce the flake; task 2.1 does.
- D3: `test/run.js` starts one process group per file and removes its run folder
  in a `finally`, as the design says.
- D5: `test/queue-fixture.js` `project()` uses a bare `mkdtempSync`;
  `test/support/answer-fixture.js` `newWorktree()` creates `lane-<root>` beside
  the root. Both as described.
- No tracked file outside `openspec/` contains `con-project` or `con-outside`,
  the two names the ticket notes call untraced.

### Stated selection criterion
D1: "A list of forbidden words (`continue-on-error`, `|| true`, `set +e`, `if:`,
`shell:`, `defaults:`, `exit 0`, a later step) is open ended; an equality is
not."
D3: "This covers all current and future files without editing them."
D4: "Rejected: comparing `/tmp` before and after (blames other lanes locally; in
CI it makes a check red for any folder an unrelated runner process makes)".

### Verdict: CONFIRM

No placeholder, contradiction, uncovered acceptance line or work outside the
ticket was found. The notes below do not block.

### Non-blocking notes
1. D4.2 names only `unset TMPDIR`. `TMPDIR=/tmp`, `delete env.TMPDIR`,
   `env -u TMPDIR`, `mktemp -p /tmp` and `path.join('/tmp', ...)` are the other
   ordinary ways around it, and the spec already says a file that names `/tmp`
   as the place or unsets `TMPDIR` fails. Cover them as positive cases. The
   check must not flag the `${TMPDIR:-/tmp}` fallback in
   `test/scripts/lib/tmp-scratch.sh` line 23.
2. D3, making a tree writable: change modes on real directories only (`lstat`),
   never through a symlink. Test fixtures make symlinks, and `chmod` follows
   them out of the temp folder.
3. D3, "A folder that still cannot be removed fails that file": no task tests
   this branch. Also, the existing `finally` removes the whole run folder with
   `rmSync`, which would throw on that same folder and lose the summary. Guard
   it, and test the branch, for example with a remove function passed to
   `main()`.
4. tmux creates `/tmp/tmux-<uid>` when `TMUX_TMPDIR` is unset
   (`test/reap.test.js` uses a real server). On a fresh CI runner that may be a
   new folder after a full run. The strace step 3.5 should show it; say in the
   handoff how it was settled.
5. Task 3.5 should record the `strace` result for `con-project-` and
   `con-outside-`, since the ticket notes name them and the design does not.
