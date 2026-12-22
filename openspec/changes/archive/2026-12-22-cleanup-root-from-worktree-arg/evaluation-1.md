## Evaluation Report — EVAL_CYCLES=0 (evaluation-1.md)

Reviewed: `121260ade9bcb149deba690472c55c64e30aeb4f` against base `d34927e5bf346c6e6c14060627964a8e05fc1af2`
(resolved live with `resolve-review-base.sh`). The only uncommitted change was `workflow-state.md`.

Provenance, as given to this gate: the `cleanup.sh` edit was made by the driver session, which reports
the owner's approval. This gate reviewed it on its merits and did not edit source.

### Phase 1: Spec Review — PASS
Issues: none.

- AC1 (cwd outside the target): cases 2.1 and 2.2 in `test/scripts/cleanup.test.sh` pass.
- AC2 (cross-repo test): 2.1 asserts B's worktree, branch, `run.end` and main, and that A is unchanged.
  It uses throwaway repositories only.
- AC3 (underivable root): 2.3 and 2.6 pass; `root_fail` names the path and the reason.
- AC4 (safe failure): every refusal reports all four RESULT fields as `not-attempted`.
- All tasks are marked done and match the diff. `CONSTRAINTS` is empty. No scope creep found.

### Phase 2: Code Review — PASS
Issues: none blocking.

Gates, run by this evaluator:
- `npm test` under `nice -n 19 taskset -c 0,1`: exit 0 in 614 s; node tests 4796 pass, 0 fail; no shell
  suite reported a failure. An earlier attempt hit this evaluator's own 560 s command timeout
  (exit 124, no FAIL lines up to that point) and was rerun in full.
- `core/scripts/cleanup.sh` and `scripts/concertino/cleanup.sh` differ only in the sync header line.

Auditor-lease evidence:
- In-repo: `phase4-teardown-guard` 8.1-8.5 and 9.1-9.6 all pass.
- Cross-repo: `cleanup.test.sh` "lease in B, cwd A" (refuses, names the lease, worktree remains) and
  "poisoned GIT_*" (lease still honoured) pass.

Mutation checks on scratch copies of HEAD (one change each, applied with `git apply`):

| Mutant | cleanup.test.sh | phase4-teardown-guard |
|---|---|---|
| base `cleanup.sh` (d34927e) | 203 passed, 32 failed | 58 passed, 0 failed |
| lease refusal disabled | 5 failed (2.4 and 2.5 lease cases) | 46 passed, 12 failed (8.x, 9.x) |
| `cd "$REPO_ROOT"` removed | 13 failed (includes 2.4, 2.5) | not run |
| `GIT_*` unset removed | 4 failed (2.5) | not run |

So the lease refusal is load-bearing in both settings, and both the `cd` and the `GIT_*` strip are
needed for the cross-repo refusal to hold.

Code review: resolution runs before `stop-servers.sh`, `fuser -k`, the lease guard and removal. The
candidate main checkout is verified to own the derived common dir. `lease_resolve_root` then runs from
that verified root, so it matches where the lease writer puts the lease.

### Phase 3: UI Review — N/A
No UI review is configured for this project.

### Overall: PASS

### Non-blocking Suggestions

1. **git older than 2.31 now fails every cleanup** (`core/scripts/cleanup.sh:213`,
   `--path-format=absolute`). Older `rev-parse` echoes an unknown option and exits 0 (confirmed on 2.56
   with a made-up option), so `_canon_dir` receives two lines and fails. Emulating that echo in a scratch
   copy gave: `cannot derive the repository root from <path>: its git common dir cannot be read`, all
   RESULT fields `not-attempted`, exit 1, worktree left in place. It fails closed, so nothing is at risk,
   but Phase-4 cleanup would never succeed there, the message does not mention git's version, and no
   version requirement was found in the README, docs, `core`, `bin` or `lib`. Affected: Debian 11
   (2.30), Ubuntu 20.04 (2.25). This machine has 2.56.0.
   Possible fix, needing the owner's go-ahead like any edit to this file: drop the flag and canonicalise
   relative to the queried directory, for example
   `c="$(_rp "$1" --git-common-dir)" || return 1; ( cd -P "$1" && cd -P "$c" && pwd -P )`,
   then sync the rendered copy. Alternatively, document a git 2.31 minimum.
