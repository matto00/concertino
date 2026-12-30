## Context

Measured in throwaway repositories with git 2.98.0:

- `.gitmodules` `ignore = all` hides a moved submodule from `git diff` (two-dot and three-dot, with and without a pathspec), `git diff-tree`, `git diff --cached`, and `git status --porcelain` when the move is not staged. A staged move is still listed by `git status`.
- The repository's `diff.ignoreSubmodules=all` hides it from `git diff` but not from `git diff-tree`.
- `--ignore-submodules=none` on the command line wins over both.
- `git ls-tree` is not affected, and `git rev-list` and `git log -- <path>` still select a commit that moves the submodule (`git log --name-only` does not list its name).
- `git add` skips a submodule with `ignore = all` unless given `-f`.

## Goals / Non-Goals

**Goals:** every comparison in the inventory below that decides something sees a moved submodule, whether a script runs it or a reviewing role is told to run it. No decision gets easier to pass.

**Non-Goals:** `squash-branch.sh`; other git settings; what `git add` does with an ignored submodule.

## Inventory

Every `git diff`, `diff-tree`, `diff-index`, `status` and `show` call in `core/scripts` (tests and `git-child-env.selftest.sh` aside), found with `git grep`.

Gets the option:

| File | Call | What it decides |
| --- | --- | --- |
| `check-gate-verdicts.sh` | two `diff-tree` (stack) | which paths the stack's commits own, so STALE |
| `check-gate-verdicts.sh` | two `diff` (single PR, path lists) | which paths the branch owns, so STALE |
| `check-gate-verdicts.sh` | `diff reviewed head` | STALE |
| `lib/protected-paths.sh` | `diff` per pattern | protected path, single PR and stack |
| `check-gate-chain-change.sh` | two `diff` | whether the gate-chain evidence is required at delivery |
| `assert-phase.sh` | `status --porcelain` | delivery and stack-offer: nothing uncommitted |
| `stack.sh` | three `status --porcelain` (offer, rebuild, open) | refuses when the worktree differs from what was reviewed |
| `stack.sh` | the printed `git diff <below> <commit>` in the review notes | what the stack's reviewer is told to read |
| `check-stack-readiness.sh` | `status --porcelain --untracked-files=no` | stack readiness |
| `lib/ticket-state.sh` | `diff-tree` in `ts_state_commit_id` | whether a local base commit is only a ticket-state write; a hidden submodule move would be dropped by the replay |
| `cleanup.sh` | `diff <base> <branch>` | whether the branch counts as merged and is deleted |

Does not get it:

| File | Call | Why |
| --- | --- | --- |
| `squash-branch.sh` | `diff --cached --name-only` | **Needs it** (a staged submodule move escapes the declared-files check). Left out: CON-325 is changing the file; handed to CON-352 |
| `squash-branch.sh` | `diff --quiet`, `show` | one declaration file |
| `lib/ticket-state.sh` | two `diff --raw` in `ts_is_pending_state_write` | one path that was first checked to be a regular file |
| `lib/ticket-state.sh` | two `diff` in `ts_is_clean` | already pass `--ignore-submodules=untracked`, which shows a move |
| `lib/gate-records.cjs` | `status` | already passes `none` |
| `set-ticket-state.sh` | `diff --quiet` | one ticket file |
| `stack.sh` | `diff --diff-filter=AMR` | finds `ticket.md` files under the archive folder |
| `cleanup.sh` | `status` before the base fast-forward | not a merge, stale, squash or protected decision; a fast-forward does not write submodule work trees |
| `triage-followup.sh` | `diff` | advice about a follow-up, gates nothing |
| `test-gate-in-isolation.sh` | `status` | compares a fixture repository it creates itself |
| `merge-pr.sh`, `lib/stack-common.sh`, `assert-phase.sh` | `log` listings | report and warning text after or beside the decision. `merge-pr.sh` uses `log --cherry-pick` for a rebase merge, whose patch matching can leave an ignored submodule move out of the RACED list even with the option; the list never changes the exit status |

`lib/spec-review.cjs` uses `ls-tree` and `cat-file`; `stack.sh` `merge-tree` performs a merge. Neither reads the ignore setting.

### Commands the roles are told to run

A reviewer approves what these show, and a submodule moved before the review is stale for no script, so they all get the option.

| File | Command | What rests on it |
| --- | --- | --- |
| `core/roles/auditor.md` | `git diff "$BASE_SHA"..."<the audited head>"` | the acceptance-criteria merge condition |
| `core/roles/skeptic.md` | `git diff "$BASE_SHA"...HEAD` | the final gate |
| `core/roles/evaluator.md` | `git diff "$BASE_SHA"...HEAD`, the stack's `git diff <below> <commit>`, `git diff --name-only "$BASE_SHA"...HEAD` | the evaluator verdict and which checks it runs |
| `core/roles/executor.md` | two `git diff --name-only "$BASE_SHA"...HEAD` | which gates run |
| `core/laws/verification-before-completion.md` | `git diff --name-only "$BASE_SHA"...HEAD` | which verification is required |

The `git diff` mentions in `core/roles/orchestrator.md` and at `evaluator.md`'s note on an empty base are prose that warns about a wrong base, not commands to run. `gh pr diff` does not read the local ignore setting. The rendered role files are not tracked in this repository, so the render step commits `scripts/concertino/` only.

## Decisions

- **The option on each call, no helper.** No helper exists, the calls go through three different git wrappers, and `-c diff.ignoreSubmodules=none` would not override `.gitmodules`. The option goes directly after the subcommand (and after existing flags), so the edits stay one token each and merge easily with CON-339.
- **A protected pattern that points inside a submodule matches the moved submodule.** Git reports a moved submodule as the one path of the submodule, so `vendor/sub/**` or `vendor/sub/key.pem` matched nothing. `protected_paths_match` therefore also takes the changed entries of mode 160000 (added, moved or removed) and matches one when the pattern can reach at or below its path: the pattern and the path are compared segment by segment, a `**` segment reaches everything, and a pattern that goes on past the path counts. A pattern that starts with `**` so matches every moved submodule; what is inside is not looked at, and this errs towards a human merge. Empty and `.` segments of the pattern are dropped first, as git drops them, and a segment with `**` or with more than a plain class (git can read either across `/`) reaches everything that starts with its literal beginning. A failing listing fails the check. This adds matches only: git's own pathspec result is kept as it is. Without submodule entries nothing changes.
- **`none` everywhere, including `status`.** With no ignore setting, `none` is what git already does, so nothing changes there. A repository that sets `ignore = dirty` or `untracked` to tolerate files inside a submodule will now have those reported by the clean-tree checks. This is the stricter direction, it matches `lib/gate-records.cjs`, and the ticket names `none`.
- **One new test file**, `test/scripts/submodule-ignore.test.sh`, instead of new cases in the existing files that CON-339 and CON-325 are changing. Behavior cases, each with `ignore = all` and each failing without the fix: STALE for a single PR; STALE for a stack; a protected path; the delivery clean-tree check, with an UNSTAGED move (a staged one is already reported today); a ticket-state commit that also moves a submodule; cleanup keeping a branch that differs from the base only in a submodule. For the other sites, including the role and law commands, a source check asserts that each listed command carries the option. The submodule is added with `git -c protocol.file.allow=always` on that one command, and a move is staged with `git add -f`.

## Risks / Trade-offs

- The printed command in the stack's review notes is also run by a test, taken from the written `stack.md`: a check on the text alone did not notice a broken command line.
- `check-gate-chain-change.sh` sees that a submodule moved, not that a hook script inside it changed. Older than this change; not handled here.

- A new comparison added later can miss the option. The source check covers the listed sites only; a repository-wide rule is a possible follow-up.
- `git merge` and `git add` behavior is unchanged.

## Gate-Chain Implications Checklist

This repository has no `.husky/` hooks, and the change adds none. No gate-chain script is touched.
