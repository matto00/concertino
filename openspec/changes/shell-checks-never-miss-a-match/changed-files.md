## Changed files

- `core/scripts/assert-phase.sh` — gate-chain line found with `case`; member-of line with a here-string.
- `core/scripts/setup-worktree.sh` — the worktree list is captured first (a failed list stops setup), then searched with a here-string.
- `core/scripts/triage-followup.sh` — overlap search uses a here-string.
- `core/scripts/start-servers.sh` — port-owner search uses a here-string.
- `core/scripts/stop-servers.sh` — same.
- `core/scripts/lib/worktree-packages.sh` — `pkg_is_named` uses a here-string.
- `core/scripts/squash-branch.sh` — four one-line searches use here-strings.
- `core/scripts/lib/git-child-env.selftest.sh` — two one-line searches use here-strings.
- `scripts/concertino/assert-phase.sh` — rendered copy.
- `scripts/concertino/setup-worktree.sh` — rendered copy.
- `scripts/concertino/triage-followup.sh` — rendered copy.
- `scripts/concertino/start-servers.sh` — rendered copy.
- `scripts/concertino/stop-servers.sh` — rendered copy.
- `scripts/concertino/lib/worktree-packages.sh` — rendered copy.
- `scripts/concertino/squash-branch.sh` — rendered copy.
- `scripts/concertino/lib/git-child-env.selftest.sh` — rendered copy.
- `test/scripts/long-text.test.sh` — new: each search on long text, through the real script or function.
- `test/shipped-shell-quiet-grep.test.js` — new: fails when a shipped shell file pipes into a quiet grep.

## Root cause and probe

Root cause (shell layer): under `pipefail`, `grep -q` exits at its first match, the writer gets a broken pipe, and the pipeline reports failure although the line was found.

Probe: the two new tests, run on the unfixed scripts.

`bash test/scripts/long-text.test.sh`, exit 1 (result lines, with the expected/got lines that are short):

```
  ok   gate-chain: control: the classifier says yes first
  ok   gate-chain: control: and prints a long list
  FAIL gate-chain: a long list of files still needs the evidence
  ok   overlap: control: the diff list is long
  FAIL overlap: a file early in a long diff counts
  ok   worktree: control: the first setup passes
  ok   worktree: control: the worktree list is long
  FAIL worktree: the existing worktree is found in a long list
       expected [0] got [128]
  FAIL worktree: and reused
  FAIL worktree: a failed list fails setup
       expected [1] got [128]
  FAIL worktree: and says why
  ok   port: control: the function is in start-servers.sh
  ok   port: control: the inode list is long
  FAIL port: start-servers.sh finds the owner among many sockets
       expected [found] got [got '', wanted 1369145]
  ok   port: control: the function is in stop-servers.sh
  ok   port: control: the inode list is long
  FAIL port: stop-servers.sh finds the owner among many sockets
       expected [found] got [got '', wanted 1375425]
  FAIL packages: the first of many named folders is named
       expected [0] got [141]
  ok   packages: control: another folder is not
passed: 10, failed: 9
```

`node --test test/shipped-shell-quiet-grep.test.js`, exit 1 (the two rule tests passed, the scan failed):

```
not ok 3 - no shipped shell file pipes into a quiet grep
    +   'core/scripts/assert-phase.sh:310',
    +   'core/scripts/assert-phase.sh:398',
    +   'core/scripts/lib/git-child-env.selftest.sh:243',
    +   'core/scripts/lib/worktree-packages.sh:29',
    +   'core/scripts/setup-worktree.sh:426',
    +   'core/scripts/squash-branch.sh:356',
    +   'core/scripts/squash-branch.sh:358',
    +   'core/scripts/squash-branch.sh:665',
    +   'core/scripts/squash-branch.sh:669',
    +   'core/scripts/start-servers.sh:137',
    +   'core/scripts/stop-servers.sh:127',
    +   'core/scripts/triage-followup.sh:155'
# pass 2
# fail 1
```

After the fix: `long-text.test.sh` 19 passed, 0 failed; the node test 3 passed, 0 failed.
