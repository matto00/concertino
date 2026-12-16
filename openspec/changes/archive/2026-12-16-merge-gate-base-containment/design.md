# Design: base containment and one merge script

## Context

Today: `check-merge-readiness.sh` (CI, mergeable, own gates, stale review, protected paths) prints PASS, the auditor traces the criteria, then types `gh pr merge`. Nothing compares the head with the current base. `lib/pr-reconcile.sh` merges the base only when `mergeStateStatus` is `BEHIND`. GitHub documents that state for branches that must be up to date, which none of these repos require. Evidence: helio PR 863 merged head 24cab5da while GitHub's compare with ce08a75a says diverged, behind 1.

## Decisions

**D1. One shared containment check.** `lib/pr-reconcile.sh` gains `pr_base_contained <worktree> <base_ref> <head_sha>`.

- It fetches with an explicit refspec (`+refs/heads/<base>:refs/remotes/origin/<base>`), with one retry after a short wait because lanes share one `.git` and can collide on the ref lock. It resolves that ref to a SHA, and runs `git merge-base --is-ancestor <base_sha> <head_sha>`.
- Returns 0 contained, 6 not contained, 1 for any error (no base name, fetch failed, SHA not resolvable, `is-ancestor` exit other than 0 or 1). An error is never a pass.
- It sets the base SHA and a message. On 6 the message is `BASE-MOVED base=<sha> head=<sha> missing=<n>`, then one line per missing commit (`<sha> <subject>`, first 10, then a count), then `rebase needed: merge origin/<base> into the branch (never git rebase), let CI run, then audit again`.
- The base name comes from GitHub's `baseRefName` for this PR. Empty is an error, with no fallback to `main`.
- A fetch or `gh` error text begins `could not query ... via gh` or `could not fetch ...`; the auditor treats both as BLOCKER.

**D2. The readiness check only checks.** Condition 0 of `check-merge-readiness.sh` changes from "reconcile BEHIND" to "the head contains the current base". It runs first, before the CI wait, because CI on an outdated head is wasted time. Not contained: exit 6 at once, before any other condition. The head judged is local HEAD; condition 2b still proves it is the PR's head. The old push is removed: it moved the head during the audit with no one told, and the criteria trace then covered a different commit. `BEHIND` from GitHub while git says contained stays an ordinary `FAIL not mergeable: BEHIND`. Exit codes 1, 3, 4, 5 keep their meaning.

**D3. `merge-pr.sh <TICKET_ID> <AUDITED_HEAD>` does the last step.** Exactly two arguments; the ticket must match the ticket pattern and the head must be 40 lowercase hex. Anything else is refused before any other work. `GH_REPO` and `GH_HOST` are unset at the top, so the environment cannot point `gh` at another repo. In a fork `gh` can still default to the parent; the head and cross-repository checks turn that into a refusal. Everything else is derived, never accepted:

| Value | Source |
| ----- | ------ |
| repo root | git common dir of the current directory |
| worktree, branch, harness | latest `run.start` event of that ticket in the main checkout's log |
| archive prefix | `specProvider` in the main checkout's `concertino.config.json`, through D7; an empty result is refused |
| merge method | `agentMerge.mergeMethod` there, default `squash`; a value outside squash, merge, rebase is refused |
| PR number, base | GitHub, for that branch |

Steps, each ending the script on failure:

1. Own run: the current directory's git top level is the run's recorded worktree (physical paths, so a symlinked checkout is not refused), and the branch checked out there is the run's recorded branch.
2. Permission (D6). Skipped only when the recorded harness is exactly `codex` or `opencode` and `CLAUDECODE` is not set, the presence test `setup-worktree.sh` already uses. `unknown`, a missing value, and a `codex` run inside Claude Code all run the check.
3. PR: already `MERGED` with `headRefOid` equal to `AUDITED_HEAD` goes straight to the report in D4 and runs no merge command. This is the second call after a tool timeout cut off the first. `MERGED` at another head, or with no head in gh's answer, and `CLOSED` are FAIL (exit 1). The base used for the report is then the merge base of the landed commit's first parent and the audited head, for rebase the merge base of the landed commit and the audited head. Otherwise: state OPEN, `headRefName` equals the branch, not cross-repository, not a draft. The number is kept and used for the merge, so a branch name that looks like a number cannot select another PR.
4. `check-merge-readiness.sh` for this run. Its exit code and its lines pass through unchanged. This includes CI on the exact head (B2).
5. Local HEAD equals `AUDITED_HEAD`, else FAIL: the head moved since the audit.
6. Last fetch and `pr_base_contained` on `AUDITED_HEAD`. Exit 6 if not contained.
7. `gh pr merge <number> --<method> --match-head-commit <AUDITED_HEAD>`. Nothing runs between 6 and 7. Never `--auto`, `--admin` or `--delete-branch`.

Every report of a merge goes through ONE function, `finish_merged`, the only place that prints `MERGED pr=` and the only `exit 0`. It takes gh's answer (state, mergeCommit, headRefOid) and first requires `headRefOid` to equal `AUDITED_HEAD`; a different or missing head is exit 1, `the pull request is already merged at <head or "an unknown head">, not at the audited head <sha>`, with no MERGED or RACED line. The four callers, and what proves the merged head on each:

| Path | Where | Proof the merged head is the audited one |
| ---- | ----- | ---------------------------------------- |
| second call | step 3, state MERGED in the first read | `finish_merged` on that read's `headRefOid` |
| last check | step 6, the state read before exit 6 | `finish_merged` on that read's `headRefOid` |
| after the merge command | the read loop, last read MERGED | `finish_merged` on that read's `headRefOid` (the command itself is pinned with `--match-head-commit`) |
| failed command | the read after the fetch, MERGED | `finish_merged` on that read's `headRefOid` |

Every other path ends in `die` (exit 1) or exit 6. The script has exactly one `exit 0` and one line that prints `MERGED pr=` (asserted in `merge-pr.test.sh`, Z7).

The script uses `if ! ...; then exit` on every step rather than relying on `set -e`. It writes nothing to the repo beyond the fetch, and never pushes.

**D4. After the merge command, report what happened.**

- Ask GitHub for `state`, `mergeCommit`, `headRefOid`, a few times with a short wait. The state decides, not the command's exit code: `gh` can fail after the merge went through, and can succeed without merging (a queue).
- `MERGED`: continue. Still OPEN after a successful command: FAIL, not merged now, but it may sit in a merge queue and can still merge later. CLOSED after either result: FAIL with the state. Still OPEN after a failed command: run D1 again; base moved gives exit 6, otherwise FAIL with `gh`'s message. State unreadable: FAIL `could not query PR state via gh after the merge command; it may have merged, check by hand`.
- Race check: fetch the base, and compare the tree of the merge commit with the tree of `AUDITED_HEAD`. With the base contained and unmoved, squash, merge and rebase all produce exactly the audited tree, so equal trees mean that what landed is what CI tested. This one test fits all three methods. A base that moved with a net-empty change is correctly not a race.
- Output on stdout: `MERGED pr=<n> commit=<sha> head=<sha> base=<sha> method=<m>`. If the trees differ, also `RACED base moved between the last check and the merge; landed on commits CI never tested with this change:` and the commits of others only: for squash and merge `<checked base>..<merge commit>^1`; for rebase `<checked base>..<merge commit>` without commits that are in the head or have the patch id of a commit in the head (`git rev-list --cherry-pick --right-only` or the same by `git patch-id`). If the list comes out empty while the trees differ, it says so. If the comparison cannot be made, `RACE-CHECK unknown: <reason>`. Exit 0 in all three cases, because the merge happened and must never be reported as not merged.
- The role text: on RACED or unknown, the verdict is still MERGE, the report says so, and the orchestrator tells the human and looks at the base branch's CI on that commit. Cleanup does not wait for it. The look is bounded like the other CI waits (at most 3 rounds of about 9 minutes); no CI on that commit, or CI still running at the end, is reported as that.

**The race that stays.** GitHub can pin the head (`--match-head-commit`) but not the base. Another merge can land in the seconds between step 6 and GitHub's own merge. The docs say this in plain words. Only a merge queue closes it; that is out of scope.

**D5. Updating the branch, and the bound.** `check-pr-mergeable.sh` gains `--update-base`. With it, the reconcile step is judged by D1 instead of by `BEHIND`: not contained means fetch, `git merge --no-edit origin/<base>`, push. A conflict aborts the merge and is a FAIL for a human, as now. Without the flag nothing changes, so the human-merge path is untouched. Unknown arguments are refused.

Orchestrator text (Phase 3, agent-merge runs):

- Step 7 is called with `--update-base` once. On PENDING it is called again without the flag, so a base that keeps moving cannot restart CI from inside the wait. Where branch protection requires up-to-date branches, the old `BEHIND` step still runs on that call, as it does today.
- Auditor verdict `BASE-MOVED`: add 1 to `BASE_UPDATES` in `workflow-state.md`, run step 7 with `--update-base`, wait for CI, spawn a fresh auditor.
- Limit 3. On the fourth `BASE-MOVED` the orchestrator does not update again. It escalates with the number of rounds and the missing commits, `options=update-again,human-merge,halt`. `update-again` allows 3 more, by setting `BASE_UPDATES` back to 0; `human-merge` is the existing wait-for-"merged" path; `halt` leaves the PR open. The PR and worktree are intact at that point.
- Fixed at 3, not configurable: one constant in role text, like the PENDING limit. With several lanes and a 30 minute CI a lane loses a round each time another lane merges first, so every lost round means another lane got through; 3 rounds is about 2 hours, after which the useful fix is to order the lanes, which a human or driver does.
- `BASE-MOVED` does not use the auditor's "one attempt, no retry" entry, the same as `STALE`.

**Stale review.** No change to condition 3b. A base merge that touches none of the lane's own paths keeps both verdicts. If it changes a path the lane also changed, the check exits 4 and the named gates run again, as CON-231 asks. CI runs again in every case because the head is new. STALE comes after CI, so the order is base, CI, stale. A re-review takes time and the base can move again; that counts against the same limit of 3.

**D6. Permission.** Rules match the command an agent types, not what a script runs.

- Required rules become three: `Bash(gh pr merge:*)` (the owner's grant, meaning "agents here may merge"), `Task(concertino-auditor)`, and new `Bash(scripts/concertino/merge-pr.sh:*)`. Same three in `lib/config.js` and `check-agent-merge-permission.sh`.
- Agent-merge can also be off in the config and turned on for one run with `--agent-merge`, with rules the owner wrote by hand. Sync takes the new rule out of `settings.json` there (as ruled), so the check also accepts that one rule from the main checkout's `.claude/settings.local.json`, which sync never writes. The other two rules are read from `settings.json` as today.
- The fix named in the message fits the case. Config on and a rule missing: run `concertino sync`. Config off: add the missing rule by hand, the new one in `.claude/settings.local.json`. A deny or ask rule, or a file that cannot be parsed: name the file and the rule, and say that the owner decides; sync does not fix it. The script prints the fix itself. `withAgentMergeFixHint` in `lib/config.js` and the `agentMergePermissionCheck` block in `lib/cli/render.js` stop adding sync advice to everything; the reason `check-agent-merge-permission.sh not found` keeps it, because sync is the fix there.
- Sync adds the new rule only with agent-merge on and claude-code a harness (it already renders settings only for claude-code). With agent-merge off, sync removes that exact string from `permissions.allow` and nothing else: the two older rules stay, since an owner may have written them by hand. It never creates a file to do so, and leaves an unreadable file, or one whose `permissions` or `allow` has the wrong type, as it is. `diff` uses the same planner, so it shows both.
- `check-agent-merge-permission.sh` also fails when a `deny` or `ask` rule covers `gh pr merge`, because inside a script Claude Code cannot apply that rule itself. Without this, a repo that denies `gh pr merge` would gain merging. Files read: `.claude/settings.json` and `.claude/settings.local.json` in the main checkout, and `settings.json` in `~/.claude` and, if set, in `$CLAUDE_CONFIG_DIR`. A file that exists but cannot be parsed is a FAIL. An ask rule counts because no one is there to answer.
- "Covers": `Bash`, `Bash(*)`, any pattern that matches the merge command the script runs (`:*` and `*` as wildcards), and any pattern that begins with `gh pr merge`, however narrow. Narrow ones count on purpose: refusing is the safe side.
- Not seen, listed in the docs: managed or organization settings, `--disallowedTools` and `--settings` flags, session approvals, hooks, and the free-text `autoMode` rules. Claude Code still applies those to the script call itself.
- `merge-pr.sh` calls this script itself, so the refusal does not depend on an agent having run it.

What a consuming repo sees: with agent-merge on, one new line in `.claude/settings.json` at the next sync, the same sync that brings the script. With agent-merge off and used only per run, the owner adds that one line to `.claude/settings.local.json` once; until then the pre-check asks before anything is merged. A lane that is already running during the sync can hold new role text and old scripts; `merge-pr.sh` is then missing and nothing is merged. The docs say to finish or restart such lanes.

**D7. Deriving the archive prefix without a second copy.** A small `lib/merge-settings.cjs` in `core/scripts/lib/` holds the `changeRoot` derivation (with the `changeDir` default per provider kind and an explicit `changeRoot`, because the script reads the raw config), the merge-method check and the deny/ask matcher. `lib/config.js` requires it, as it does `ci-rollup.cjs`, so the two cannot disagree.

**D8. Role text.** The auditor runs `check-merge-readiness.sh`, traces the criteria at a head it records (`git rev-parse HEAD`), then runs only `cd "$WORKTREE_PATH" && scripts/concertino/merge-pr.sh "$TICKET_ID" "<that full SHA>"`. It never types `gh pr merge`. After a tool timeout it runs the same command again before it decides anything; those repeats count in the same limit of 3 as exit 3. Exit codes map to verdicts: 0 MERGE, 1 ESCALATE (or BLOCKER for the "could not query/fetch" wording), 3 re-invoke within the existing limit of 3, 4 STALE, 5 ESCALATE for human merge, 6 BASE-MOVED. The new verdict gets a row in the signal table, the verdict section, the Phase 3 branch and the circuit-breaker table. The adapters' prompts get the same names. The follow-up triage text is not touched.

## Criteria map

| Criterion | Where | Proof |
| --------- | ----- | ----- |
| A1 | D3 | a test per refusal in `merge-pr.test.sh`, each asserting zero merge calls in the `gh` log |
| A2 | D3 step 6 | base moves between readiness and the last check, real git, zero merge calls; mutation removes the check |
| A3 | D3 step 7 | merge call carries the audited SHA; GitHub-side refusal is a non-merge |
| A4 | D3 steps 6-7 | order asserted from the stub's log |
| B1, B5, B6 | D1, D2 | readiness tests: moved base exits 6 naming the commit; current head passes |
| B2 | step 4, existing gate | red CI and CI for another commit, no merge |
| B3 | D2, D5, D8 | exit 6; `--update-base` test; render test for the role text |
| B4 | stale review | two tests with a real base merge: other files pass, the lane's own file exits 4 |
| P1, P4 | D6 | `emit.test.js` on, on without claude-code, off, off with hand-written rules, off with a wrong-typed `permissions`, missing file |
| P2 | D6 | permission test per missing rule; config off with the new rule in `settings.local.json`, before and after a sync; the fix text per case |
| P3 | D3 step 2 | deny rule with harness `codex` inside Claude Code, `unknown`, and no harness field |
| P3 | D6 | deny and ask in each of the four files, matcher table, unreadable file; docs |
| P5 | D3 | extra argument, short SHA, wrong worktree, other run's ticket, other PR number, flags |
| R1 | D4 | RACED test with a base that moves during the merge call, per method, listing the other commit and none of the PR's own; second call after a merge, at the audited head and at another; docs |
| R2 | D5 | role text render test; docs |
| R3 | D3, D4 | each method's flag, and tree equality against a real local squash, merge and rebase |

## Limits

- The seconds between the last check and GitHub's merge (above).
- The script trusts the run log and the files under `scripts/concertino/` in the worktree, which an agent can write. This is the same trust every gate here has. It stops mistakes, not a hostile agent.
- An agent that changes into another run's worktree and names that run can merge that run's PR, and only if every check for that run passes. The script cannot see whether that run's own auditor finished its trace.
- `rebase`: GitHub replays the commits one by one, and can refuse a branch whose base merge was clean as a whole. `gh` fails, nothing is merged, and it is reported as FAIL.
- `gh pr merge` typed by hand under the owner's grant is not stopped by any of this.

## Gate-Chain Implications Checklist

This repo has no `.husky/` chain and this change touches none.

- **What does it execute?** `git fetch`, `git merge-base`, `gh pr view`, `gh pr merge`, `node` on files beside the script, and the existing readiness scripts.
- **What environment does it inherit, and from where?** The calling shell's. It reads the existing timeout variables, `HOME` and `CLAUDE_CONFIG_DIR`.
- **Does it write anything outside its own sandbox?** `merge-pr.sh` merges the PR on GitHub and updates the remote-tracking ref. `--update-base` pushes a merge commit to the PR branch.
- **Does it behave differently from a linked worktree than from a main checkout?** Config, settings and the log come from the main checkout; it refuses to run anywhere but the run's worktree.
- **What happens on its first run?** Without the new allow rule it refuses on claude-code and names the fix.
