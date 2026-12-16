## Skeptic Report — design gate (round 1, skeptic-design-1.md)

Reviewed at HEAD 62eb89ca05083d0e2052ffa8a0678d15aaa7cace. The change directory is uncommitted at that head.

### What I verified (with evidence)

- `openspec validate merge-gate-base-containment --type change --strict`: valid.
- The premise holds. `lib/pr-reconcile.sh` returns 0 unless `mergeStateStatus` is `BEHIND`, and no condition in `check-merge-readiness.sh` compares the head with the current base.
- The core sequence (D1, D2, D3 steps 3-7) fails closed. Every error path in `pr_base_contained` is non-zero, the merge is pinned, and nothing runs between the last check and the merge. gh 2.103.3 has `--match-head-commit`.
- Tree equality holds as a race test for all three methods when the base is contained and unmoved.
- B4 holds. Condition 3b compares only the paths the branch touched, so a disjoint base merge keeps the verdicts.
- The `BASE-MOVED` loop is bounded at 3 and needs a human after that.
- Settings of helio, rama and this repo: no deny or ask rule covers `gh pr merge`, so D6 locks none of them out. rama uses `mergeMethod: rebase`.
- Harness recording: read `setup-worktree.sh:118-178`, `lib/cli/render.js:314`, `docs/config-reference.md:82-92`.
- Race commit list: reproduced in a scratch repo, see item 3.

### Verdict: REFUTE

The check-and-merge core is sound. Four defects around it need the artifacts changed before execution.

### Change Requests

1. **D3 step 2 and D6: the permission check can be skipped on a Claude Code run (fail-open).**
   The design takes the harness from `run.start` and skips the check "on codex and opencode runs". That field is identity and telemetry only, by its own comment (`setup-worktree.sh:164`). Two cases break it:
   - A ticket labelled `harness:codex` that runs inside Claude Code records `codex`. `docs/config-reference.md:87` documents exactly this case. The script would skip the check, and a `deny` on `gh pr merge` would be bypassed, which P3 forbids.
   - In a multi-harness repo the static default is empty (`render.js:314`), so an undetected harness records `unknown`. The design says both "on claude-code runs" (check) and "on codex and opencode runs" (skip), so `unknown` or a missing value is undefined.

   Required: skip only when the recorded value is exactly `codex` or `opencode` and the script is not running inside Claude Code (the `CLAUDECODE` presence test `setup-worktree.sh` already uses). Everything else runs the check. Add a test for each of: `codex` recorded inside Claude Code with a deny rule, `unknown`, missing field.

2. **D6: a repo that uses agent-merge by per-run override loses merging at the next sync, and every message sends the owner in a circle.**
   `agentMerge.enabled: false` with `--agent-merge` per run is a supported mode (agent-merge spec, "per-run override"; config-reference "Enablement" part 1). Such a repo works today with the two older rules written by hand. D6 itself expects hand-written rules. After this change:
   - the pre-check fails on the missing third rule;
   - the advice is "run `concertino sync`", but sync does not add the rule when the config is off;
   - if the owner adds the rule by hand, the next sync removes it.

   So D6's sentence "No window where a repo can merge with the old setup and not with the new one" is false. Keeping P1 and P4 exactly as ruled, required:
   - give that repo a durable place for the rule that sync never touches. The small option: accept the merge-script rule from the main checkout's `.claude/settings.local.json` as well as `settings.json`. If you choose no such place, say plainly in the design, the proposal and the docs that override-only use now needs `enabled: true`, and put that to the owner as a behaviour change;
   - make the FAIL text right for the case. With the config off, name the real fix and not `concertino sync`. For a deny or ask rule or an unparseable file, also not `concertino sync`. Today `withAgentMergeFixHint` (`lib/config.js`) adds "run `concertino sync` to add the missing grant" to any reason, and the `agentMergePermissionCheck` block (`lib/cli/render.js:232-241`) says "missing rule(s)" and "ran `concertino sync`". Neither is in any task;
   - add the matching deltas for the two agent-merge requirements this makes wrong: "doctor and validate warn on an agent-merge/permission-grant mismatch" and "The orchestrator checks the permission grant before spawning the auditor". Both say the FAIL is a missing rule that sync adds;
   - add a test for config off plus override with the rule in the chosen place, before and after a sync.

3. **D4: the RACED commit list names the PR's own commits as commits CI never tested.**
   The design lists `<checked base>..<merge commit>` not in the head. Squash and rebase create new commits for the PR itself, so they are in that range and not in the head. Measured with one other commit in the race:
   - squash prints `SQUASH of lane` and `OTHER raced`;
   - rebase prints `LANE two`, `LANE one` and `OTHER raced`.

   The spec says the list names "the commits CI did not test with this change". Required: define the list per method so it holds only the other commits (for squash and merge, `<checked base>..<merge commit>^1`; for rebase, leave out the replayed commits, for example by patch id, or label them as the PR's own). The per-method RACED test must assert that the raced commit is listed and the PR's own commits are not.

4. **D3 step 3: a second call after a merge reports "not merged".**
   The script can be cut off after `gh pr merge` and before its output. It can wait 540 s for CI plus 90 s for mergeability, and the auditor's tool limit is 600 s. The state read can also fail after the merge (D4's own case). The auditor, told to re-invoke on exit 3 and told that a timeout is a tool failure, will call again. Step 3 then sees `MERGED`, not `OPEN`, and exits 1, which D8 maps to ESCALATE. The orchestrator is told the PR was not merged. That breaks this change's own rule "A merge that happened SHALL never be reported as not merged".
   Required: at step 3, after the own-run check, a PR for this branch that is `MERGED` with `headRefOid` equal to `AUDITED_HEAD` goes straight to the D4 report and runs no merge command. `MERGED` at another head, or `CLOSED`, stays FAIL. Add a scenario and a test for both, and one line in the auditor text: after a tool timeout, run the same command again before deciding.

### Non-blocking notes

- D5 says re-calling step 7 without the flag means "a base that keeps moving cannot restart CI from inside the wait". That is false where branch protection requires up-to-date branches: the unflagged path still merges on `BEHIND`, uncounted. Correct the sentence, or let agent-merge runs skip that reconcile on the re-call.
- Lanes share one `.git`. Two lanes fetching `refs/remotes/origin/<base>` at once, most likely right after a merge, can fail with "cannot lock ref". In D1 that is an error, then BLOCKER, then a human. One retry of the fetch avoids a false stop.
- `GH_REPO` or `GH_HOST` in the environment moves every `gh` call to another repo while the base is fetched from `origin`. Unset both at the top of `merge-pr.sh`.
- D7: the shared derivation must include the `changeDir` default per provider kind and an explicit `specProvider.changeRoot`, both in `withDefaults` today, because the script reads the raw config. An empty result must be refused.
- On a repo with a merge queue, `gh pr merge` exits 0 and the PR stays OPEN. The message should say it may be queued and can still merge later.
- The old-setup claim in D6 also skips lanes in flight during the sync: new role text, old worktree scripts, so `merge-pr.sh` is missing. That fails closed, but the docs should say to finish or restart those lanes.
- The FAIL after a successful command with a non-OPEN, non-MERGED state is defined. The same after a failed command (CLOSED) is not.
- Over-building: nothing I would cut. `merge-settings.cjs` is justified by the two readers, and the race report is required by R1.
