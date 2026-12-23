## Skeptic Report — design gate (round 2, skeptic-design-2.md)

### What I verified (with evidence)
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md`, the spec delta, the current `openspec/specs/cleanup-branch-deletion/spec.md` and `skeptic-design-1.md`. `openspec validate cleanup-exact-branch-ref --strict` reports the change valid.
- Round 1 change request is resolved. Decision 6 and task 1.4 now require core script plus the single `concertino:sync` marker line. `diff core/scripts/cleanup.sh scripts/concertino/cleanup.sh` shows exactly that one line (`1a2`). `proposal.md` Impact says the copy is tracked.
- Both round 1 notes on the design are taken up: decision 7 normalises both paths with `path.resolve`, and task 2.4 covers a `run.start` for a different worktree path.
- The assumed record exists: this run's `events.jsonl` has a `run.start` with `ticket`, `branch` and `worktree`. `setup-worktree.sh` builds `worktree` as `${REPO_ROOT}/${WORKTREE_BASE}/${BRANCH}` and passes both fields to `emit-event.sh`, which upper-cases the ticket id, matching `lease_canonicalize`.
- `core/scripts/cleanup.sh`: the absent-worktree path already has a canonicalised `WORKTREE_PATH` and a verified `REPO_ROOT`, so decisions 1-4 have their inputs. No new sourced lib is needed, so the test fixture's copy list still suffices.
- AC1: decisions 1-2. AC2: decisions 3-4. AC3: tasks 2.2 and 2.3. AC4: decisions 2 and 5 (exactly one distinct branch; base-branch refusal; empty two-dot diff). No placeholders, and the artifacts do not contradict each other.

### Verdict: CONFIRM

### Non-blocking notes
- Task 1.3: the comments to update are near `core/scripts/cleanup.sh:341` and `:530`. Cases 6.4 and 6.5 in `test/scripts/cleanup.test.sh` (from line 867) are the ones that depend on the old fallback.
- A tag with the same name as the branch is the reason for `refs/heads/` in decision 5. No task tests it; a small case would be cheap.
- CON-157 (PR #170) overlap is already recorded under Risks.
