## 1. Prove red

- [x] 1.1 Add long-text tests through the real scripts: assert-phase.sh delivery (gate-chain change whose long list is of paths the classifier prints, i.e. many changed files under `.husky/`; evidence missing must FAIL), triage-followup.sh overlap, setup-worktree.sh with an existing worktree in a long list, the port-owner lookup of start-servers.sh and stop-servers.sh, pkg_is_named. A real port cannot have that many sockets: stub `awk` (answering only the /proc/net/tcp call) and use a PATH without `lsof`, with the matching inode sorting first after `sort -u`, and run the function taken from the real script, not a copy. Run all on the unfixed code and record the failures.
- [x] 1.2 Add the guard test (design decision 4). Its own cases: flags same-line, trailing-`|`, `|&`, backslash continuation, a comment line between, `| LC_ALL=C grep -q`, `| egrep -q`, `| fgrep -q`, `| command grep -q`, `-e pat -q`, `--quiet`, `--silent`; does not flag `a || grep -q x file`, a here-string, `grep -q x file`, `| grep -c .`, a comment. It asserts the scanned file count and fails on the unfixed code.

## 2. Fix

- [x] 2.1 assert-phase.sh: `case` for the gate-chain line; here-string for the member-of line.
- [x] 2.2 setup-worktree.sh, triage-followup.sh, start-servers.sh, stop-servers.sh, lib/worktree-packages.sh, squash-branch.sh, lib/git-child-env.selftest.sh: per design decisions 2 and 3.
- [x] 2.3 Render the worktree with `concertino sync --out` and keep only the rendered copies of the changed scripts.

## 3. Verify

- [x] 3.1 New tests green; full `npm test` green.
