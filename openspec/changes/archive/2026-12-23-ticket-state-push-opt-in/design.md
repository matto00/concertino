## Context

`set-ticket-state.sh` (CON-90) commits its write and pushes once. `cleanup.sh`'s `attempt_fast_forward` reports `diverged` whenever the local base tip is not an ancestor of the remote tip, which includes "local is strictly ahead". `setup-worktree.sh` cuts new branches from the fetched remote base, so unpushed local commits do not normally enter ticket branches.

## Goals / Non-Goals

**Goals:** no push unless opted in; no commit onto a dirty or non-base checkout; serialised writes; CON-90's no-spurious-escalation property kept.

**Non-Goals:** pushing cadence or batching; the `linear`/`github` providers; reconciling diverged bases that hold anything other than ticket-state commits.

## Definitions (used by both scripts, implemented once in the shared helper)

- **Ticket file:** `tickets/<ID>.md` at the repository root for `cleanup.sh`; `<tickets-dir>/<ID>.md` for the script.
- **Pending state write:** a tracked ticket file whose entire difference from `HEAD` (staged and unstaged) is the frontmatter `state:` line.
- **Clean:** no difference in any tracked file, ignoring pending state writes. Untracked files never count.

## Decisions

1. **Opt-in key.** `ticketProvider.pushStateChanges` (boolean, default `false`). `render.js` writes `CONCERTINO_TICKET_STATE_PUSH=true|false` into `.concertino.env`; the script pushes only when the value is exactly `true`. `validate` rejects a non-boolean. A project that has not re-synced has no variable and so does not push. When opted in and the named remote does not exist, print one short note and skip.
2. **Commit gate, evaluated before the file is rewritten.** Commit only when all hold: `HEAD` is the branch `CONCERTINO_BASE_BRANCH` (default `main`; detached is not it); the checkout is **clean**; the ticket file is tracked. Otherwise still rewrite the file (the state change must not be lost), skip commit and push, exit 0, and print one stderr note with the reason and the recovery command (`git commit -m "tickets: <ID> -> <state>" -- <path>` once on the base branch). If the rewrite leaves no difference from `HEAD`, there is nothing to commit and no note.
   - Because pending state writes are ignored by "clean", one skipped write does not block later writes for other tickets. The commit stays pathspec-limited to this ticket's file, so another ticket's pending write is never committed. A later write to the same ticket commits it (the new value replaces the pending one).
   - **Residual, stated in docs:** a skipped write stays uncommitted until that ticket is written again or a human commits it. While it does, `cleanup.sh`'s existing `dirty` check can escalate if the remote base has moved. This only follows a checkout that was already dirty or off base, and the note names the fix.
3. **Lock.** `mkdir` a lock directory in `git rev-parse --git-common-dir`, so all worktrees of one repository share it, with no `flock` (absent on macOS). Held from before the commit gate until after the push. Bounded wait (default 120 s, env-overridable for tests). On timeout write nothing, name the lock path, exit 1. Released by an `EXIT`/signal trap. Never stolen: a leftover lock is reported with its path. Outside a git working tree no lock is taken.
   - **Superseded after CI (commit 882892f):** the lock is a file created with bash `noclobber`, not a directory, because `mkdir` on the CI runner could succeed for two callers.
4. **Push** stays one non-forced, non-retried attempt, with `GIT_TERMINAL_PROMPT=0`, and `GIT_SSH_COMMAND='ssh -o BatchMode=yes'` only when the user has set neither `GIT_SSH_COMMAND`, `GIT_SSH` nor `core.sshCommand`, so it cannot sit on a prompt holding the lock. It pushes the base branch, so it also carries any other unpushed commits on it (as today; one line in the docs).
5. **Cleanup reconcile**, applied where `attempt_fast_forward` would report `diverged`. It applies only if **every** commit in `<remote>/<base>..<base>` has one parent, a subject `tickets: <ID> -> <state>`, and changes exactly one path, `tickets/<ID>.md` for that same `<ID>`, whose only difference is the `state:` line. Any other commit keeps today's behaviour exactly.
   - **Strictly ahead** (the remote tip is an ancestor of the local tip): report `current`. No rewrite, no lock, no clean or checkout requirement, no escalation, no re-sync.
   - **Both moved:** under the lock, rebuild the local-only commits on the remote tip with plumbing in a temporary index (`read-tree`, `update-index --cacheinfo`, `write-tree`, `commit-tree`, keeping author and message). A commit replays only if the path on the new parent equals the path in its original parent; if it already equals the commit's result, the commit is dropped; otherwise it is a conflict. Then move the branch: when checked out in a worktree that is **clean**, `git reset --keep <new tip>` there; when checked out nowhere, `git update-ref refs/heads/<base> <new> <old>`. Report `updated`. The lock is released immediately afterwards, before any escalation can block.
   - On a conflict, an unclean base worktree, a lock timeout or any command failure: nothing has moved; fall through to the unchanged `diverged` escalation.
   - Replay over merge: a merge would add a merge commit every run and never converge. Only commits absent from the remote are rewritten.

## Risks / Trade-offs

- [Unpushed state commits accumulate on the local base] → documented; the owner pushes when they like, or opts in.
- [A hand-written commit of the same shape is also replayed] → its content is preserved; it is dropped only if already upstream.
- [The replayed commits lose signatures and do not run commit hooks] → they are local, state-line-only commits.
- [A remote edit to the same ticket file, even to another line, counts as a conflict] → rare; falls back to the existing escalation.
- [A leftover lock after a hard kill] → state changes fail loudly with the path; never silently.
- [Offline `setup-worktree.sh` cuts from the local base, carrying state commits into a branch] → `squash-branch.sh` refuses undeclared files, so it surfaces; not addressed here.
