## Skeptic Report — design gate (round 2, skeptic-design-2.md)

### What I verified (with evidence)
- Spawn location: `assert-cwd.sh` printed `READY ambient=/home/matt/Development/concertino branch=bug/stale-server-reuse-freshness/CON-155`.
- Base: `git rev-parse HEAD origin/main` both `a9431f5a18c99bf4510f879a2b68a2c5ebb59b4b`. The only worktree change is the untracked change directory.
- Premise holds on this base: `scripts/concertino/start-servers.sh` reuses on a passing health probe plus the CON-165 cwd check and logs `already healthy ... reusing`. Nothing checks freshness. `core/scripts/start-servers.sh` differs from that copy only by the sync header and `set` line.
- Read: ticket.md, proposal.md, design.md, tasks.md, the spec delta, the existing spec, skeptic-design-1.md, `stop-servers.sh`, `lib/git-child-env.sh`, `.gitignore`, and the call sites and test references found by grep.
- `openspec validate reuse-only-fresh-dev-servers`: `Change 'reuse-only-fresh-dev-servers' is valid`.
- Round 1 change requests, all addressed:
  1. The AC1 limitation is stated in design.md with the failing sequence and the correct reason, carried into proposal.md and task 3.1, and required in the PR body.
  2. Design 4 names the only non-zero port that may reach `stop-servers.sh`, passes `0` otherwise, never passes the positional ports, and task 2.3 tests the foreign listener on the positional port. This matches what `stop-servers.sh` does (step 2 signals every listener on each non-zero port).
  3. Design 2 hashes the unexpanded command, cwd, resolved health URL, `DEV_PORT` and `BACKEND_PORT`.
- Acceptance criteria coverage: AC1 (tasks 1.1-1.3, 2.1, qualified as above), AC2 (1.2, 2.2), AC3 (2.1, 2.5), AC4 (design 5, same rule for the frontend, 2.1).
- No servers or tests were run and no process was signalled. Load 2.4, 52 GB available at the time of the check.

No planned change touches permissions, `.claude/settings.json` or the agent guard.

### Verdict: CONFIRM

### Non-blocking notes
- Fingerprint implementation (design 1): seed the temporary index so that tracked-but-git-ignored files are still covered (an empty index plus `git add -A` skips them), and drop the excluded paths from the index entirely. A pathspec that only limits `git add` leaves the seeded HEAD copies of `openspec/changes/` in the tree, so committing a review report would change the fingerprint. Task 2.2 should include committing an `openspec/changes/` edit, not only editing it.
- Design 2: make sure the old record is truncated or removed when the launcher identity is written, so a failed launch cannot leave the previous fingerprint in place.
- `test/scripts/now-ms.test.sh` (reuse block) greps `already healthy`; task 2.4 names it, do not miss it.
- A start command that itself rewrites a non-ignored file will restart the server on every run. That is the accepted over-restart cost; worth one line in the README.
