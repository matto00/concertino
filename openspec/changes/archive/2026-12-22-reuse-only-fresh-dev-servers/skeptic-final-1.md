## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed commit: 92691ba908683afed1dd255bc4ebee4e8c05c6ec, base origin/main a9431f5a18c99bf4510f879a2b68a2c5ebb59b4b (fetched during this review; unmoved).

### What I verified (with evidence)

- Spawn cwd: `assert-cwd.sh` printed `READY ... branch=bug/stale-server-reuse-freshness/CON-155`.
- Read the whole of `core/scripts/start-servers.sh`, `stop-servers.sh`, the new freshness suite, the fake server, the other test and doc diffs, and the change artifacts.
- Full `npm test` chain, run by me under `nice -n 19`: `node --test --test-concurrency=2` 4770 pass, 0 fail; all 62 shell suites rc=0, run one at a time. Neither known flake appeared.
- AC1 (no reuse of an older server): `start-servers.sh` lines 423-450 require record, fingerprint, config hash and listener identity to match. Met for code changes, with the qualification below.
- AC2 (stronger, named check): line 447 logs `launch record matches (code fingerprint <12>, listener pid <n>)`; line 442 names the shared-port case. No "already healthy" message is left in the script.
- AC3 (mutation-proven): with the fingerprint comparison replaced by `false` in a scratch copy, the freshness suite reports 57 passed, 10 failed, including "code changed: backend serves the new code" (got v1). Unmutated: 0 failed.
- AC4 (frontend): the same `start_one` path serves both labels (lines 467-470); the suite's "code changed: frontend serves the new code" goes red under the mutation.
- My own probes (scratch fakes, OS-assigned free ports, cleanup by recorded pid), all behaving as designed:
  - wrapper shell as leader with the listener as its child (npm-like): reused unchanged, restarted and serving v2 after an edit, reused again;
  - wrapper that exits leaving the server in its group: same sequence, correct;
  - deleted tracked file, chmod: restart; `git add` with identical content: reuse; tracked file replaced by a directory: fingerprint not computable, restart rather than reuse;
  - start cwd containing a space: correct.
- Rendered copies under `scripts/concertino/` differ from `core/` only by the sync header; drift and rendered-copy suites pass. The diff does not touch `.claude/settings.json`, the agent guard or `lib/merge-settings.cjs`, and widens no permission.
- `openspec validate reuse-only-fresh-dev-servers`: valid.
- No UI. I did not run start-servers.sh or stop-servers.sh against the worktree config, a real port or helio.
- Resources: peak 1-minute load sampled 2.78, lowest available memory 49 GB.

### Verdict: CONFIRM

### Non-blocking notes

1. The PR body must carry the AC1 limitation (check is on code, not build output; git-ignored inputs not detected), as design.md requires.
2. It should also say that a health port held by a user-owned process outside the worktree and outside the launched group now fails on the first launch.
3. `start-servers.sh:430`: a record with no fingerprint (the launch never became healthy, the server came up later) logs "the code changed since it was launched". The restart is right; the stated reason is not.
4. In the leaderless-group restart, `stop-servers.sh` prints "note: refusing to signal pid N" for the dead leader (seen in my probe). Cosmetic.
5. From reading only, not run: without `/proc` and `setsid` (macOS), a listener that is a child of the launcher cannot be attributed, so a code change would end in FAIL rather than a restart. Loud, not a stale reuse.
6. Two concurrent invocations on one worktree: the second can now stop a server the first is still booting. Follows from design 4.
7. `evaluation-2.md` is untracked and `workflow-state.md` modified in the worktree; delivery should pick them up as usual.
