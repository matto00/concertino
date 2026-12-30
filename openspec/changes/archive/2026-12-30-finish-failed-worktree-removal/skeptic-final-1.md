## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed head: cd8b2ea963a576028b5e7c87aeb3bf41953eeb9a. Diff base resolved live: b49638d4348674437d8c01500d0deaf8849be710.

### What I verified (with evidence)

- **Gate `npm test`**: `run-gate.sh` answered REUSED for this commit. The log it names shows 200 of 200 files passed, 0 failed, 0 not run, exit status 0, including `cleanup.test.sh` and `cleanup-worktree-removal.test.sh`.
- **Spot check**: `run-gate.sh --spot-check CON-274` reran the suite: 200 of 200 passed, `SPOT-CHECK PASS test`.
- **The test file can fail**: in a scratch copy I removed `[ -z "$WT_UNSAFE" ]` from the `rm` guard, so the pre-removal checks no longer block. The new test file gave 248 passed, 255 failed.
- **Rendered copy**: `diff core/scripts/cleanup.sh scripts/concertino/cleanup.sh` differs only by the sync header line.
- **`openspec validate finish-failed-worktree-removal --strict`**: valid.
- **Public repository**: no added line in the diff matches a home, user or scratch path.
- **AC1 (fast-forward still attempted)**: `remove_worktree` no longer exits; branch deletion is gated on `WT_OK != fail`; `fail` for the leftover comes after `attempt_fast_forward` and the re-render, before `run.end`. Covered by the "untracked file" case (`base=updated`, local main equals remote).
- **AC2 (leftover removed when safe)**: `rm -rf` runs only when git failed, something remains, `wt_precheck` left `WT_UNSAFE` empty and `wt_postcheck` passes. My own clean control: exit 0, folder gone.
- **AC3 (delete only when shown safe)**: my own probes in scratch repositories, using the test's fixture and `git` stand-in. Each kept the folder and the precious file and named a reason: untracked nested repository, intent-to-add file, staged-only file, file name with a newline, `core.ignoreStat` with a hidden edit, same-size same-mtime edit under `core.checkStat=minimal` and `core.trustctime=false`, tracked file replaced by a link, unpersisted and differing reports under `openspec/changes/`, a nested worktree inside an ignored folder, a locked worktree (real git), a detached HEAD, another lane's worktree passed with this ticket's id, and `CONCERTINO_WORKTREE_BASE` of `.`, `..` or `/`. The parent folder of several lanes passed as the worktree also failed with the folder and file kept (refused at repository derivation).
- **AC4 (no link following, main checkout untouched)**: the only deletion is `rm -rf -- "$WORKTREE_PATH"` on a canonical non-link directory, with no `chmod`. The fixture's symlink and `cp -al` hard link are checked by `main_intact` in the passing suite. Mount points are refused; I confirmed that bash `printf %b` decodes the `\040`, `\011`, `\012` and `\134` escapes of `mountinfo`.
- **Persisted-report allowance is reachable**: `persist-evidence.sh` stores at `runs/<id>/evidence/<worktree-relative path>`, the path `cleanup.sh` compares. A redacted copy differs, which refuses (the safe direction).
- **Changed existing test**: the one reversed assertion in `cleanup.test.sh` matches AC1.

### Verdict: CONFIRM

### Non-blocking notes

- The fallback is checked and then deletes; a writer whose working directory is elsewhere can add a file in between. `design.md` records this.
- A modified tracked `workflow-state.md` and ignored content (including a nested repository inside an ignored folder) are deleted by the fallback. Both are stated choices, and a successful `git worktree remove --force` deletes them too.
- `git worktree remove --force` itself still discards uncommitted work when it succeeds. This change does not alter that; `ticket.md` keeps it out of scope.
- A repository whose rendered files are untracked and not ignored in the worktree, or that uses any `filter` attribute, never gets the fallback. It fails with the path named, which is the intended direction.
