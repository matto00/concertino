# Changed files

## Source

- `core/scripts/emit-event.sh` — every verdict records `clean`/`dirty`; caller values dropped
- `core/scripts/lib/verdict-findings.cjs` — measures the run's worktree (D1, D2)
- `core/scripts/lib/gate-records.cjs` — the status check shared with run-gate (`dirtyEntry`)
- `core/scripts/lib/verdict-repeats.cjs` — `clean`/`dirty` are not identity
- `core/scripts/lib/own-worktree.cjs` — which worktree a run log may name, shared with `next`
- `core/scripts/lib/gate-verdicts.cjs` — a passing verdict needs `clean: true`; `lastFinal`
- `core/scripts/lib/stack.cjs` — "that does not count"
- `core/scripts/check-gate-verdicts.sh` — the two messages and the override line
- `core/scripts/assert-phase.sh` — a failed `git status` fails
- `core/scripts/check-stack-readiness.sh` — the same, and the comment
- `core/scripts/stack.sh` — failed status, tree and lockfile-hash reads stop
- `core/scripts/cleanup.sh` — failed status or worktree list fails the fast-forward
- `core/scripts/lib/stack-common.sh` — unreadable trees count as raced
- `core/scripts/test-gate-in-isolation.sh` — the tripwire and bareness reads must succeed
- `core/scripts/squash-branch.sh` — both names of a rename, submodule moves, failed listing
- `core/scripts/README.md` — the rule, and runs already under way
- `lib/next/verdicts.js` — `unclean`
- `lib/next/decide.js` — an unclean pass is reviewed again
- `lib/next/done.js` — an unclean pass does not complete a review
- `lib/next/facts.js` — `status` with `--ignore-submodules=none`
- `lib/next/replay.js` — the clean-worktree inference
- `core/roles/executor.md` — `--no-renames` in the handoff listing
- `core/roles/evaluator.md` — the worktree record
- `core/roles/skeptic.md` — the worktree record
- `core/roles/orchestrator.md` — commit before the fold-in design gate; step 0a reason
- `docs/ticket-stacks.md` — a CONFIRM that does not count; offered members
- `docs/next-replay.md` — the inference line

## Rendered copy

- `scripts/concertino/emit-event.sh`
- `scripts/concertino/lib/verdict-findings.cjs`
- `scripts/concertino/lib/gate-records.cjs`
- `scripts/concertino/lib/verdict-repeats.cjs`
- `scripts/concertino/lib/own-worktree.cjs`
- `scripts/concertino/lib/gate-verdicts.cjs`
- `scripts/concertino/lib/stack.cjs`
- `scripts/concertino/check-gate-verdicts.sh`
- `scripts/concertino/assert-phase.sh`
- `scripts/concertino/check-stack-readiness.sh`
- `scripts/concertino/stack.sh`
- `scripts/concertino/cleanup.sh`
- `scripts/concertino/lib/stack-common.sh`
- `scripts/concertino/test-gate-in-isolation.sh`
- `scripts/concertino/squash-branch.sh`
- `scripts/concertino/README.md`

## Tests

- `test/verdict-clean.test.js`
- `test/stack-verdict-clean.test.js`
- `test/scripts/silent-git.test.sh`
- `test/verdict-findings.test.js`
- `test/verdict-repeats.test.js`
- `test/spec-review.test.js`
- `test/next-decide.test.js`
- `test/next-owner.test.js`
- `test/next-run.test.js`
- `test/next-safe.test.js`
- `test/next-sweep.test.js`
- `test/scripts/check-gate-verdicts.test.sh`
- `test/scripts/check-merge-readiness.test.sh`
- `test/scripts/emit-event.test.sh`
- `test/scripts/merge-pr.test.sh`
- `test/scripts/squash-branch.test.sh`
- `test/scripts/stack-review-landing.test.sh`
- `test/scripts/stack.test.sh`
- `test/scripts/submodule-ignore.test.sh`
- `test/scripts/lib/gate-run.sh`
- `test/scripts/lib/stack-world.sh`
