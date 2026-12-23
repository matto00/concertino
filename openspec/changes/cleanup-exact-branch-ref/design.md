## Context

`core/scripts/cleanup.sh` resolves `BRANCH` in two ways. Worktree present: read from `git worktree list --porcelain` (already exact, unchanged). Worktree absent: `git branch --list "*/${T}"`, deleting when exactly one matches. `setup-worktree.sh` emits `run.start` with `branch=` and `worktree=` into `<main checkout>/.concertino/runs/<TICKET>/events.jsonl`, which outlives the worktree.

## Goals / Non-Goals

Goals: exact-ref resolution on the absent path; decline and say why otherwise; keep the existing guards.

Non-goals: the worktree-present resolution; changing how `run.start` is written; a new record file; CON-157.

## Decisions

1. **Source of the exact ref: the run log.** Read `${REPO_ROOT}/.concertino/runs/<ID>/events.jsonl`, where `<ID>` is `lease_canonicalize "$T"` (already sourced; same canonicalisation emit-event.sh uses). Alternatives: a fifth CLI argument (changes the contract at every call site and trusts the caller's memory); `workflow-state.md` (lives inside the absent worktree).
2. **Record selection.** Take the lines whose `kind` is `run.start`, whose `ticket` is `<ID>` and whose `worktree` equals `WORKTREE_PATH` (the value the script has already canonicalised; trailing slash ignored). Collect the distinct non-empty `branch` values. Resolve only when there is exactly one (this is the single-match guard). Zero or several: decline. Parse as JSON with `node` (as `check-gate-verdicts.sh` does), not by text matching; unparsable lines are skipped; a missing `node` or a failing parse declines.
3. **The ref must exist.** `git show-ref --verify --quiet "refs/heads/<branch>"`; otherwise decline ("recorded branch does not exist locally").
4. **Decline is non-fatal.** Print one stderr line, `cleanup.sh: note: not deleting a branch for <T>: <reason>`, leave `BRANCH` empty so `branch_local=skipped branch_remote=skipped`, exit status unaffected. A leftover branch is cheap. The line must not start with `RESULT`.
5. **Guards unchanged.** Not the base branch; `git diff <remote>/<base> <branch>` empty; worktree removal first. The diff and the `push --delete` use `refs/heads/<branch>`, so a tag of the same name cannot be what is compared or deleted. `git branch -D` already takes a branch name only.
6. **Rendered copy.** Edit `core/scripts/cleanup.sh`; make the tracked `scripts/concertino/cleanup.sh` equal what `concertino sync` produces: the core script plus the single `concertino:sync ... do not edit by hand` marker line after the shebang. Keep that marker; `diff` between the two files must show only that line. The script's sourced libs are unchanged, so no new file needs delivering.
7. **Path comparison.** Normalise both sides of the worktree comparison inside the parse (`path.resolve`), so a recorded doubled or trailing slash still matches.

## Risks / Trade-offs

- A run with no log (pruned, hand-made worktree, ticket id omitted and basename not the ticket) keeps its branch. Accepted: the ticket asks for this.
- If the repository was moved or is reached through a different path than the one recorded, the worktree comparison fails and cleanup declines. Accepted, same reason.
- CON-157 (open PR #170) also edits cleanup.sh next to this block; whoever merges second resolves it.
