## Context

See ticket.md: only the drift gate part of CON-210 is open. The manifest is gitignored, so it is absent from a fresh clone and from CI, and present in the main checkout and in worktrees (setup-worktree.sh copies it from the main checkout).

In this repo `scripts/concertino/` is tracked while the manifest is written only by `concertino sync`. Git therefore updates scripts without updating the manifest: it is stale after any merge touching a rendered script until the next sync, and every new worktree inherits that. The main checkout is in that state today (`cleanup.sh`, `prior-reports.sh`). Such staleness is expected drift and must not fail `npm test` in lanes that changed nothing. The ticket asks for a failure on **unexpected** drift.

## Decisions

1. **Extend the existing gate** (`test/scripts/rendered-scripts-drift.test.sh`, already in `npm test`), in a second function beside `run_drift_check`, driven against scratch git repositories for mutations (with inherited `GIT_*` scrubbed, as `lib/git-child-env.sh` does).
2. **Always (CI included):** `git check-ignore -q` succeeds for the manifest path and `git ls-files` does not list it.
3. **Only when the file exists**, two classes.
   - Unexpected drift, fails:
     - it does not parse, or lacks a `files` object, a `digest` string or a `rendered` list;
     - `digest` is not the aggregate of its own `files` entries;
     - a `files` hash differs from the script on disk (or names no file on disk) AND matches no committed version of that path in any ref. A deleted script whose hash is committed is not this failure, but sync also lists it in `rendered`, so the missing-path rule below fails it;
     - a `.sh` file on disk has no `files` entry and is not committed with its current content;
     - `rendered` lacks the manifest's own path, or lacks the rendered path of a `core/scripts/**` file that git does not track (no worktree would receive it);
     - a `rendered` path does not exist (setup-worktree.sh would fail on it).
   - Expected staleness, a printed NOTE naming the paths, exit status unaffected: a script on disk that differs from its recorded hash where that hash is a committed version of the path; a committed script the manifest does not yet list.
   "Committed version" is any blob of `scripts/concertino/<f>` reachable from `git log --all`, so a worktree branched before the main checkout's last sync is also covered.
   When absent, the content checks are reported as skipped.
4. **Reuse sync's digest code:** export `computeInstrumentationManifest` from `lib/cli/emit.js` for the current-tree hashes; never re-implement the file walk. The internal `digest` check aggregates the manifest's own entries the same way; if that needs the aggregation as its own function, extract it in `emit.js` and have both use it.
5. **Failure text**, asserted by a mutation case: it names `scripts/concertino/.instrumentation-manifest.json`, lists what differs, then says: "remedy: run 'concertino sync' in the main checkout. In a worktree: concertino sync --config=<main checkout>/concertino.config.json --out=<worktree>; a problem inherited from the main checkout is cleared by syncing the main checkout. The manifest is gitignored: do not commit it." The NOTE names the same commands.

## Risks

- Expected staleness stays visible only as a NOTE. Accepted: failing on it would break every unrelated lane after a merge, and `setup-worktree.sh` already records it at run start as `schema.change` (CON-191).
- A patched rendered script that was also committed is not caught here; the script drift half of the same gate already fails on it.
- A merge that deletes or renames a rendered file fails the gate until a sync, although git alone caused it. Kept deliberately: `setup-worktree.sh` refuses such a manifest, so no new run can start until the sync anyway. Task 1.3 covers it with a mutation case.
- CI cannot check the content half (no manifest there). Accepted: the file is machine-local by design.
