## Context

`await-sentinel.sh` (CON-178) is a bounded wait for a file. The `longCommandRule` block (CON-184) tells every role to wait in-turn and check the effect. Neither asserts anything about a commit. See proposal.md.

## Goals / Non-Goals

**Goals:** one mechanical answer to "did this Delivery commit finish and succeed", usable whether or not the harness backgrounded the call.

**Non-Goals:** no hook or guard enforcement that the agent actually uses the script; no change to permissions, `.claude/settings.json` or the agent guard; nothing for executor commits or `git push`; CON-226.

## Decisions

1. **Script `await-commit.sh` with two subcommands.**
   - `start <WORKTREE_PATH>`: makes a fresh `mktemp -d` state directory, writes the worktree path, `git rev-parse HEAD` and the start epoch into it, prints `READY state=<dir>`. A fresh directory per commit means an earlier attempt's status can never be read.
   - `wait <STATE_DIR> <TIMEOUT_SEC>`: calls the sibling `await-sentinel.sh <STATE_DIR>/status <TIMEOUT_SEC>`, then judges.
2. **The commit command stays visible in the agent's own call.** The launch line is `<commit command> > <STATE_DIR>/log 2>&1; echo $? > <STATE_DIR>/status`, in one call. The log gives the command's output (including `squash-branch.sh`'s unexpected-file list) the same place whether or not the call was backgrounded; `wait` prints the log path, and its tail on `FAIL` and `READY`. The alternative, a wrapper that takes the command as arguments, would hide the `git commit` behind a script name from the agent guard and permission rules.
3. **One launch form always**, run in the foreground with the long timeout, then always `wait`. If the hook is fast, `wait` returns at once; if the harness backgrounded the call, the whole line keeps running and writes the status when it ends. The agent never has to predict the hook's duration. A harness that kills rather than backgrounds at its timeout starts the line in the background instead.
4. **Exit codes.** `0` `READY`: status is 0 AND HEAD differs from the recorded sha. `1` `FAIL`: non-zero status, or status 0 with HEAD unmoved, or the total bound exceeded with no status. `2`: usage, unreadable state, or a non-empty status that is not a number. `3` `PENDING`: no status yet (or an empty status file, mid-write); call `wait` again.
5. **HEAD is judged only after the status exists.** `squash-branch.sh` resets HEAD to the merge-base before committing, so HEAD has "moved" mid-chain while nothing is committed. On a failed hook it restores HEAD (CON-170), so both checks are red.
6. **Total bound** is wall clock from the `start` epoch: default 1800 s (the 30 minutes `longCommandRule` already names), override `AWAIT_COMMIT_MAX_TOTAL_SEC`. A status that exists is judged even after the bound. A killed command never writes a status, so it ends as `FAIL` blocked, never as success.
7. **No re-run.** On `FAIL` the orchestrator raises a `BLOCKER` with the command's output; it never re-invokes the commit as a recovery, and never while `PENDING`.
8. **Delivery text** is one subsection at the top of Phase 3 in `core/roles/orchestrator.md`, referenced from the squash step, the archive commit and the later report commits. It stays harness-neutral (no `600000`; points at "Long commands"; the `wait` bound it prescribes is 540 seconds, as the role's existing `await-sentinel.sh` example does). It states that ending a turn while a commit or CI poll is outstanding is a stall, and names both alternatives: `wait` for a commit, and re-invoking `check-pr-mergeable.sh` while it returns `PENDING` for CI. **Precedence:** it states that for Delivery commits it overrides the "Long commands" bullet that allows running a killed or result-less command again: a Delivery commit is never run again as a recovery, including when `wait` reports `FAIL` at the total bound; it is a `BLOCKER`. The shared `longCommandRule` block is not edited. The render test asserts this override sentence in all three renders.
9. **Tests** in `test/await-commit.test.js` (existing `node --test` glob; `package.json` untouched, avoiding a conflict with a parked PR). Temporary git repos with real hooks: a hook slower than one `wait` call (PENDING then READY), a failing hook (FAIL with its status, HEAD unmoved), status 0 with HEAD unmoved (FAIL), a `squash-branch.sh`-shaped case where HEAD moved mid-command but no status yet (PENDING), a stale status from an earlier attempt not reused, and the total bound. No process is killed and no `timeout` wrapper is used; hooks sleep a few seconds. A render test asserts the Delivery text in the three harness renders. Node 16 is the CI floor.

## Risks / Trade-offs

- [Instruction, not enforcement: an agent can still skip the script or end its turn] -> say so in the PR; AC1 (a live slow-hook delivery with no nudge) stays unverified until a consumer run and is reported as such.
- [`echo $?` omitted from the launch line] -> no status, so `PENDING` then `FAIL`; fails closed.
