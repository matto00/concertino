# main-fast-forward Specification

## Purpose
Bring local `main` forward automatically and safely as part of Phase 4 cleanup — fast-forwarding
silently when it's clean, warning and leaving it alone when it isn't, re-rendering
afterward so rendered artifacts can't go stale, and letting `doctor` name this as the usual cause
when it reports local `main` behind its remote.

## Requirements

### Requirement: cleanup.sh fast-forwards local main on a clean, unambiguous fast-forward
`core/scripts/cleanup.sh --phase4`, after removing the worktree, SHALL fetch the configured base
remote/branch (`CONCERTINO_BASE_REMOTE`/`CONCERTINO_BASE_BRANCH`, same defaults as
`setup-worktree.sh`: `origin`/`main`) and, when the local base branch's tip is already equal to
the fetched remote tip, do nothing further for this step (no output beyond routine cleanup
output). When the local base branch is a strict ancestor of the fetched remote tip, it SHALL
bring the local base branch forward to match: via `git update-ref` when the base branch is not
checked out in any worktree, or via `git merge --ff-only` in whichever worktree has it checked
out when that worktree's tree is clean. Neither path SHALL touch any file outside the `.git`
metadata of the ref being moved.

#### Scenario: Local main already matches the remote
- **WHEN** `cleanup.sh --phase4` runs and local `main`'s tip already equals `origin/main`'s tip
  after fetching
- **THEN** no ref is changed and nothing beyond routine cleanup output is printed for this step

#### Scenario: Local main is behind and not checked out anywhere
- **WHEN** `cleanup.sh --phase4` runs, local `main` is a strict ancestor of `origin/main`, and no
  worktree (including the primary checkout) currently has `main` checked out
- **THEN** `refs/heads/main` is updated to `origin/main`'s commit via `git update-ref`, with no
  working tree touched

#### Scenario: Local main is behind and checked out in a clean worktree
- **WHEN** `cleanup.sh --phase4` runs, local `main` is a strict ancestor of `origin/main`, and
  `main` is checked out in a worktree whose `git status --porcelain` is empty
- **THEN** that worktree's `main` is fast-forwarded to `origin/main` via `git merge --ff-only`,
  and the fast-forward proceeds silently

### Requirement: cleanup.sh never fast-forwards over uncommitted work or a diverged base
`cleanup.sh --phase4` SHALL NOT run `git merge --ff-only`, `git update-ref`, or any other
ref-moving or working-tree-modifying command against the base branch when the worktree that has
it checked out is dirty (`git status --porcelain` non-empty there), or when local `main` is not a
strict ancestor of the fetched remote tip (i.e. local `main` carries commits `origin/main` does
not have — a diverged base). In either case it SHALL leave every ref and every file exactly as it
found them and report it as described below.

#### Scenario: Dirty tree blocks the fast-forward
- **WHEN** `cleanup.sh --phase4` runs, local `main` is a strict ancestor of `origin/main`, and the
  worktree with `main` checked out has uncommitted changes
- **THEN** no ref is moved, no file in that worktree is touched, and the warning described
  below is recorded

#### Scenario: A diverged local main blocks the fast-forward
- **WHEN** `cleanup.sh --phase4` runs and local `main` has at least one commit `origin/main` does
  not have (not a strict ancestor)
- **THEN** no ref is moved and the warning described below is recorded

### Requirement: A fast-forward that cannot complete is warned about, never asked about
When local `main` cannot be fast-forwarded (dirty tree, diverged base, or the attempt itself
failing), `cleanup.sh --phase4` SHALL raise no escalation and wait for nothing. It SHALL leave
local `main` as it found it, make no second attempt, print a `note:` to stderr naming the reason,
and emit one `gate.warning` event with `gate=phase:cleanup`, `resolved=false` and a `reason=`
carrying the same text.

This outcome alone SHALL NOT change `cleanup.sh --phase4`'s exit status or `run.end`'s
`status=delivered`; the rest of Phase 4 SHALL proceed. The script's hard-failing steps (worktree
removal, a confirmed-safe branch delete) still exit non-zero.

#### Scenario: A dirty tree, a diverged base or a failed attempt
- **WHEN** the fast-forward cannot complete for any of these reasons
- **THEN** no `escalation.raised` is written, one `gate.warning` names the reason, stderr carries a
  `note:` line, and `cleanup.sh --phase4` still prints its `READY cleaned worktree=...` line

#### Scenario: An unrelated hard git failure still exits non-zero
- **WHEN** local `main` fast-forwards cleanly but worktree removal or a confirmed-safe branch
  delete fails
- **THEN** `cleanup.sh --phase4` exits non-zero, per the `cleanup-failure-visibility` capability

### Requirement: A successful fast-forward triggers a best-effort re-render
`cleanup.sh --phase4` SHALL attempt to re-render the project's rendered artifacts (equivalent to
running `concertino sync` against the checkout whose `main` was just moved) immediately after it
successfully brings local `main` forward. If that re-render
attempt fails or `concertino`'s binary is not resolvable from that checkout, `cleanup.sh` SHALL
NOT fail the script or the fast-forward on that account — it SHALL print a note to stderr stating
that a manual `concertino sync` is needed.

#### Scenario: Re-render runs after a successful fast-forward
- **WHEN** `cleanup.sh --phase4` successfully fast-forwards local `main`
- **THEN** it subsequently attempts a re-render of the checkout's rendered artifacts

#### Scenario: A failed re-render is noted, not fatal
- **WHEN** the post-fast-forward re-render attempt itself fails
- **THEN** `cleanup.sh --phase4` still completes successfully and prints a note to stderr that a
  manual `concertino sync` is needed

### Requirement: doctor reports when local main is behind its remote and names the usual cause
`concertino doctor` SHALL, on a best-effort basis (skipping silently if the fetch fails, e.g.
offline), fetch the configured base remote/branch and compare it against the local base branch.
The configured base remote SHALL be resolved from `project.baseRemote` in `concertino.config.json`
(defaulting to `origin` when absent) — the same effective value `renderEnv()` writes to
`CONCERTINO_BASE_REMOTE` for `cleanup.sh --phase4` and `assert-phase.sh delivery` to read, so
`doctor` and those scripts SHALL NOT be able to disagree about which remote is "the" base remote
for a given project. `doctor` SHALL NOT hardcode the remote name to a literal. When the local base
branch is strictly behind the fetched remote tip, it SHALL print a warning stating how many
commits it is behind and naming Phase 4 cleanup's fast-forward step (not having run, or a merge
having landed outside the workflow) as the usual cause. When the local base branch is even with or
ahead of the fetched remote tip, `doctor` SHALL NOT print a warning for this check.

#### Scenario: doctor warns when local main is behind
- **WHEN** `concertino doctor` runs and local `main` is 3 commits behind the fetched
  `origin/main`
- **THEN** doctor prints a warning naming the commit count and stating that Phase 4 cleanup's
  fast-forward not having run (or an out-of-workflow merge) is the usual cause

#### Scenario: doctor is silent when local main is current or ahead
- **WHEN** `concertino doctor` runs and local `main`'s tip is equal to or a descendant of the
  fetched `origin/main`
- **THEN** doctor prints no warning for this check

#### Scenario: doctor degrades silently when it cannot fetch
- **WHEN** `concertino doctor` runs and fetching the base remote/branch fails (e.g. no network)
- **THEN** doctor skips this check without printing an error or warning for it, and the rest of
  doctor's checks still run

#### Scenario: doctor resolves a configured non-default base remote
- **WHEN** `concertino.config.json` sets `project.baseRemote` to `"upstream"` and `concertino
  sync` has been run since
- **THEN** `concertino doctor`'s `Git` check fetches and compares against `upstream/<base
  branch>`, not `origin/<base branch>`, and `cleanup.sh --phase4`'s fast-forward step (reading
  `CONCERTINO_BASE_REMOTE=upstream` from the rendered `.concertino.env`) resolves to the same
  remote, so the two checks agree

#### Scenario: absent configuration, behavior is unchanged
- **WHEN** `concertino.config.json` has no `project.baseRemote` field
- **THEN** `doctor`'s `Git` check and `cleanup.sh --phase4`'s fast-forward step both resolve the
  base remote to `origin`, identical to behavior before this field existed
