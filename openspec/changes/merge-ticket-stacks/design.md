# Design: merge finished tickets as a GitHub PR stack

## Context: what was found out

Sources: GitHub's docs (`github/rest-api-description`; `github/gh-stack` v0.3.0 `docs/`), Helio's stack 459 (PRs 457 and 458), and a throwaway private repository, `matto00/con-323-stack-probe`, on 2026-12-27 ("probe", with PR numbers).

| Question | Answer | Source |
| --- | --- | --- |
| Can the merge be pinned to a commit? | Yes. `gh stack merge` has no option, but the endpoint it calls, `PUT /repos/{o}/{r}/pulls/{n}/merge-async`, takes `sha`. It merges that PR and every open PR below it, atomically. A wrong sha: HTTP 400, "Pull request head branch was modified." | docs; probe 3 |
| Is the `gh stack` extension needed? | No. Creating, reading, unstacking and merging are REST calls, so `gh api` does it. Nothing to install, nothing to be missing. | docs; probe |
| Do heads change? | Not those of merged PRs. After a *partial* merge GitHub force-pushes the PRs above and their CI starts again. | 459; probe 1-3, 8-9 |
| Is what landed equal to the heads? | Yes, commit by commit, when the stack contained the base. | 459 (`734c7a62`, `db122cc1`); probe 5-6 |
| How many pushes? | One, for all commits. Workflows on the base run once, for the last commit. | 459; probe `/activity` |
| Must history be linear? | Only in the sense that each branch contains the one below. Merge commits inside a branch are accepted. | probe 5-6 |
| Is a stack refused when the base has moved ahead? | **No, it merges.** | probe 1-3 |
| A lower head gets a new commit? | Refused, nothing lands: "PR #9's branch is not a linear descendant of PR #8's branch." | probe 8-9 |
| A lower head moves back to an older commit of the line? | **It merges.** The final tree is right, but part of the lower change lands in the upper ticket's commit. | probe 11-12 |
| Does linking start CI? | For the upper PRs yes, even with the default triggers (`action=stacked`). For the bottom PR only if the workflow lists `stacked`; its first, full run (`opened`, no stack in the event) stays. Unstacking starts nothing, so old results stay. | probe 1-3, 8-9 |
| Do earlier runs stay on the commit? | Yes. Linking starts new runs on an unchanged head; with `cancel-in-progress` the older run is cancelled and its entries stay in `statusCheckRollup`. A summary job with `if: always()` (Helio's `ci-complete`) reports `failure` for the cancelled run. Whether GitHub's own required-check rule then takes the newer success is **not tested**. | probe 1, 12; eight cancelled Helio runs |
| Can the ordinary merge take a member? | No: "This pull request is part of a stack and must be merged using the asynchronous merge REST API." After unstacking it can. | probe 8 |
| Must every PR be green? | Per the docs, yes: each PR is judged by the rules of the stack's base, no bypass, no auto-merge. **Not tested**: a free private repository has no rulesets, and there GitHub merged while checks were running. | docs |
| What does GitHub say about a healthy PR in an open stack? | A healthy lower PR (#9) and a healthy top PR (#15) are both `CLEAN`, `MERGEABLE`, `reviewDecision: ""`. #15 is `CLEAN` although its older run was cancelled, so GitHub's own state ignores the superseded cancelled run. **Not shown**: a repository with rulesets. | probe; `pr-9-healthy.json`, `pr-15-healthy.json` |

Nothing rules stacks out.

## Decisions

**D1. A stack is a run of its own: `STACK-<n>`.** Its id has the shape of a ticket id, so the event log, evidence, lease, worktree, ports, dashboard and cleanup work without a second version. Its `run.start` carries `stack=<T1>,<T2>,...`, bottom first. Membership never changes within a run. Chosen over "the top member carries the others": that member could be the one that must leave, and its log would mix two scopes. Only an id matching `^STACK-[0-9]+$` whose last `run.start` has a `stack` field is judged as a stack, so no ticket run can borrow the rules. The single-ticket merge path refuses such a run by name: `merge-pr.sh`, `check-merge-readiness.sh` and `check-pr-mergeable.sh` stop with a `FAIL` that points to `merge-stack.sh`, before they ask GitHub anything. It would not be enough that the run's `work` branch normally has no PR: an agent could open one, and `merge-pr.sh` would land all tickets as one commit, blind to `human` and to reserved members. For ordinary runs nothing changes (C1).

**D2. Members are never touched. The stack's commits are built from them.** For each member in order the script computes `git merge-tree --write-tree <commit below> <member head>` and commits the result with the commit below as its only parent. The first one sits on the freshly fetched base. That gives one commit per ticket, no rewrite of a ticket's branch and no force-push. Merging each member into the next one's branch would also work on GitHub, but then a ticket could not leave: its code would stay in the branches above. It needs git 2.38 or later, and says so if that is missing.
- A conflict stops the build and names the ticket and files. That ticket leaves the stack and lands in the next round. Nobody resolves a conflict by merging one member into another: the build refuses members that share commits which the base lacks, since one ticket's code would land under another's name.
- A member that changes nothing is refused.
- **Installed modules follow the built top** (`worktree.linkModules`). `build` creates the work branch at the top before `setup-worktree.sh`, so modules and hooks see the tested commit; `rebuild` reinstalls a module directory that is missing or whose lockfile differs from the one it was installed from. A failed install stops both: the one full test run would be worth nothing. A stopped rebuild puts the worktree back on the recorded top. The main checkout's modules are never removed or written through. Worktree hooks run at `build` only.

**D3. Branches and heads are written once.** Attempt `k` pushes `stack/STACK-<n>/a<k>/<ticket>`; the worktree is on the local branch `stack/STACK-<n>/work`. After opening, a head that differs from the record is a refusal, whatever moved it. When the base moves, or a member gets a fix, `stack.sh rebuild` makes attempt `k+1` with new PRs, and closes the old ones. The cost is more closed PRs. The gain is that every check is a plain comparison with the record. `rebuild` reads the members' latest offers. The record is `.concertino/runs/STACK-<n>/attempt-<k>.json` (base, and per member: ticket, member head, commit, tree, title, PR number), named by a `stack.built` event.

**D4. Order: build locally, review, then open.** Reviews happen on the built top before any PR exists, so a fault found there costs no PR and no CI. `stack.sh open` first refuses a stack worktree with any uncommitted change (the reviews and the full run read its files, and only the commits are merged), then runs the gate check of D7 and refuses without it, so the order is enforced. `open` creates all PRs, waits a minute (`CONCERTINO_STACK_LINK_DELAY_SEC`, default 60) and then links them: in the probe, linking at once gave the upper PRs two runs each, one of them cancelled; after 48 s they got one. It then waits, within the deadline, until each upper PR has a run that started after the link. For the bottom PR it waits only when `agentMerge.stackLowerChecks` is set: with default triggers that PR never gets a second run. At the deadline it ends with a NOTE, not a failure, because readiness judges CI anyway.

**D5. Offering.** A ticket's orchestrator with `STACK_HOLD=true` runs as usual up to the evaluator's PASS, then the Delivery steps before the push (constraints, squash, archive), and calls `stack.sh offer <TICKET> <true|false> <title> <body-file>`. No final gate and no PR of its own. The offer runs `assert-phase.sh stack-offer`: the `delivery` assertion minus "pushed" and minus the final gate, so the commit-gate-chain evidence is still demanded. It emits `stack.offer` with the head, title, body path (the body is copied into the run's record at the offer) and `agent_merge` (the run's `AGENT_MERGE`). The latest offer of the delivery counts. A reservation outlives a fix: when the last offer of the delivery says `false`, a plain `true` is refused and records nothing; only `released`, for a reservation the owner lifted, records `agent_merge=true` again. A ticket already at a final CONFIRM can be offered too. One whose latest final verdict is not CONFIRM, uncleared by the owner, is refused while the code is the one that was refused (also at `build`); later, `stack.md` shows the verdict for the stack's skeptic to answer. A ticket that landed after its latest offer needs a new offer.
- *A fix while in a stack.* When the ticket is a member of a stack that is built and neither landed nor closed, the offer accepts an evaluator PASS that no longer covers the head (it must still exist), and records `stack=STACK-<n>`. Such an offer is good for `rebuild` of that stack only. "Is a member" has three answers: holds it, does not, cannot tell (a stack's log or record cannot be read). Only a readable record that lists the ticket loosens the offer; "cannot tell", or a failed lookup, stays strict, while `build` refuses on it. What replaces the check: the stack's evaluator and skeptic, whose verdicts go stale with the member's changed files (D7), so the new top cannot merge without their review. `build` always wants a current evaluator PASS for every member.

**D6. Reserved for the owner.** Every member must be free for an agent to merge: its latest offer says `agent_merge=true`, and its own diff touches no `agentMerge.protectedPaths`. The build refuses the whole stack otherwise and names the tickets. Readiness, and so the merge, checks again: it reads each member's latest offer and refuses when that offer says `false` (exit 5), or when its head, or the member's branch, is no longer the recorded member head (exit 1, "rebuild"). So a ticket reserved after the build, or a fix that was not built in, stops the merge. Protected paths are checked on each stack commit against the one below it, never on the whole diff, so an upper member cannot hide what a lower one did. That check is moved out of `check-merge-readiness.sh` into `lib/protected-paths.sh`, unchanged (it gets the repo root passed in), so there is one version. A reservation belongs to the delivery, not to the run: the offers since the last `run.end` with `status=delivered` count, so a restarted run keeps it, and it also stops the ticket's own normal delivery (`check-merge-readiness.sh`, exit 5) until the owner frees it with `released`. While a stack that is not closed holds the ticket, that script refuses it whatever its offers say (D16).
- *A stack for a human.* `stack.sh build --human` accepts reserved members and marks the run `human=true` in its `run.start` and in every attempt's record; `rebuild` keeps it. Readiness then reports these as `NOTE a human merges this stack`, and `merge-stack.sh` refuses the run, always. This is also the only kind of stack a repo with agent merging off can build.

**D7. Gates of a stack.** `check-gate-verdicts.sh` keeps its interface. For a stack run it needs: for each member, in the member's own log, a design CONFIRM (or its owner override) and an evaluator PASS; for the stack, an evaluator PASS and a final CONFIRM after its `run.start`, with a report that has a line `### Ticket <ID>` for every member, and the existing comparison of reviewed and shipped code. That comparison takes the union of all members' paths, commit by commit. A stack is by construction one commit per ticket, each with one parent; a range (reviewed or shipped) that holds a commit with more than one parent is refused (exit 1, naming it), because listing a commit's paths shows nothing for a merge, so content only a merge carries would never be compared. In both modes the paths are read NUL separated with `--no-renames` and passed literally, since git quotes special characters and the quoted text matches nothing. A member's evaluator PASS is checked for existence, not for staleness: the stack's evaluator has reviewed the whole top since. The owner's `proceed-to-delivery` clears the stack's final gate as it does today.
- Test runs: the evaluator calls the configured gates on the built top through `run-gate.sh` under `STACK-<n>` (CON-264); the skeptic and the auditor reuse that record and spot-check as that change says. The key is the worktree's tree, so a rebuild with other content runs again. It needs no code here.
- Consequence: when only the base moved, and not in the stack's files, the rebuilt commits pass the comparison and nobody reviews again.

**D8. Readiness, `check-stack-readiness.sh <STACK>`**, run in the stack's worktree. Same exit codes as `check-merge-readiness.sh`. In order:
 1. This is the run's worktree and branch, HEAD is the record's top, and no tracked file is changed or staged (untracked files, which a test run or spot check leaves, do not stop it).
 2. The base, freshly fetched, is contained in the bottom commit, else exit 6. GitHub does not check this (probe).
 3. GitHub's stack holds exactly the recorded PRs in the recorded order, on the recorded base; each is open, not a draft, not from a fork, with the recorded head and the branch below as its base. Each commit's only parent is the one below.
 4. CI: lower PRs, then the top (D9).
 5. **Every** PR is judged as a single ticket's is: `mergeStateStatus` must be `CLEAN` and `mergeable` `MERGEABLE`, with no `REVIEW_REQUIRED` or `CHANGES_REQUESTED`. `UNKNOWN` is polled for a limited time within the shared deadline. Any other value, listed or not, and any missing field refuses, naming the PR and the value (an empty or null `reviewDecision` that is present is fine). The last read before the merge request judges the same again. A healthy stack PR is `CLEAN` (findings), so this is not a dead end; where it were not, the script refuses until we know why.
 6. Gates (D7). 7. Offers and protected paths (D6).
 It prints `HEADS <sha>,<sha>,...` and `PASS`. All waiting shares one deadline (`CONCERTINO_CI_WAIT_TIMEOUT_SEC`), so a call stays below the tool limit; past it: exit 3.
 The auditor lease is taken only with `--audit`, which the auditor and `merge-stack.sh` pass. The orchestrator's own calls, and a stack that a human merges, take none, so nothing is left for cleanup to trip over. The auditor's verdict releases it, as today.

**D9. CI.** The top PR needs every name in `ci.requiredChecks`, as today. The lower PRs need `agentMerge.stackLowerChecks`; unset, they are judged like any PR (right for a repo that tests every PR in full). If it is set, `ci.requiredChecks` must name at least one check that is not in it, else the config is refused: a light result could not be told from a full one. `ci_gate_wait` gets optional arguments (the head, which list, the deadline, and the superseded runs); without them it behaves as before.
- *Superseded runs, for stacks only.* The script reads the workflow runs of the head (`/actions/runs?head_sha=`). **The rule: a run is superseded only by a newer run (higher id; same workflow, head and event) that reported a check other than skipped or neutral, and its entries are then left out. Every run that is not superseded counts, by its checks that are not skipped or neutral or, having none such, by how it ended: still running is pending (as it is whatever it has reported), and any end but success, skipped or neutral is a failure.** So a run that only skipped hides no older failure, and an old full success never covers a newer light, running or failed one. `test/ci-rollup.test.js` holds the rule as a table of all 36 pairs of an older and a newer run. On Helio's bottom PR the wait run skips every test job (`security` and `backend-compile` run in it) and the light run (`ci-complete` success) supersedes it. Entries that belong to no workflow run all count. If the runs cannot be read, it refuses. A required check that is only SKIPPED on a stack PR counts as "not reported yet", not as a failure, since the wait mode below leaves exactly that; past the limit it fails. The single-ticket path does not do this (C1).
- Why this matters. A lower PR that is green without a test run is a trap. While it is stacked, GitHub merges it with the ones below only, and `gh pr merge` refuses it. After unstacking its old light result stays green on the same commit, and it can be merged alone. With a check that only a full run reports (say `ci-full`) in `ci.requiredChecks`, both agent paths refuse such a PR, the single-ticket path with no change to its code. GitHub's own rule cannot tell, so a human can still merge a lower part of a stack in the web page. The PR body says not to, and the full run on the base branch is the net below. This remainder is stated, not solved.
- *What a repository's CI needs, and Helio's* (not this ticket's change; `docs/ticket-stacks.md` states the requirement). Stack PRs are recognised by their branch, `stack/`:

| Event | Mode | Result |
| --- | --- | --- |
| branch is not `stack/...` | full | the required check and `ci-full` |
| `stack/...`, no `stack` in the event (just opened) | wait | neither |
| `stack.position == stack.size` | full | the required check and `ci-full` |
| `stack.position < stack.size` | light | the required check only; no tests |

  `types: [opened, synchronize, reopened, stacked]`. `ci-full` is a new job that succeeds only when every test job *succeeded*. Its `if`, and every test job's, keeps a status function, because a skip passes down the whole `needs` chain. On Helio (written against `0c5db38ae`) the "full mode" condition is added to each gated job's existing one, `security` and `backend-compile` still run in every mode, and the `ci-complete` verdict script, which refuses skipped jobs and unknown jobs today, must learn `ci-full` and the light mode, with its selftests. None of that has been run; Helio's ticket must work it out and test it. `ci-complete` keeps its name, since the ruleset requires it. If a run is cancelled all the same, the rule above handles it in our check. If GitHub's own rule should still refuse the merge over the older `ci-complete`, nothing lands; re-running the cancelled run replaces that result. The first real stack must look at this.
  Order: first the CI change lands; then sync with the new Concertino; then `ci.requiredChecks: ["ci-complete", "ci-full"]` and `agentMerge.stackLowerChecks: ["ci-complete"]` go into the main checkout's config. A PR whose CI ran before the change has no `ci-full` and is refused until it holds the new main, which every agent merge demands anyway.
  Why the key sits in `agentMerge` and not in `ci`: lanes read the main checkout's config with the scripts copied at their own setup, and those older scripts refuse any unknown key in `ci` (seen: `invalid ci block`). They ignore unknown keys in `agentMerge`. So both new keys are safe while older lanes run, and there is nothing to drain. To back out, remove the keys. `agentMerge.stacks` off, or no stack built, is the old behaviour.
  The setting must come with the CI change: light results without `agentMerge.stackLowerChecks` cannot be told from full ones. HEL-2294's R4 already runs `main` in full for stacks.
**D10. The merge, `merge-stack.sh <STACK> <head,head,...>`.** The heads are the auditor's, bottom first, and must equal the record. Steps: the run is not `human`, `agentMerge.stacks` is on, the permission (with the stack rule), readiness with `--audit`, then again: fetch the base and test containment, read the stack and every PR's head, state and reviews once more, read every member's latest offer, branch and own final verdict and all gates of D7 again (local), then **fetch the base and test containment again, last**, and at once `PUT .../pulls/<top>/merge-async` with `sha=<top head>`, `merge_method=squash`, `merge_action=direct_merge`. It polls the returned request.
- Only `squash` is supported, else refused: `merge` gives one commit for the whole stack, `rebase` other ids.
- A 409 (a request is already pending) is followed only if its `expected_head_sha`, method and action are ours. Still pending at the deadline: exit 3, call again. A second call reads the PRs' state before the base check, and once more if the base check says 6 (the missing commits may be the stack's own), finds the PRs merged and reports it.
- `failed` lands nothing: exit 1 with GitHub's message, or 6 if the base moved meanwhile.
- What the pin covers: the top's head. A lower head that gains a commit makes GitHub refuse. One that moves *back* does not (probe 11-12): the content stays right and the split between two tickets shifts. The comparison before the request catches it, except between that read and the request (the reads of the other PRs and the last base fetch), and the check afterwards reports it.
- Afterwards: every PR is merged at its audited head; the commits on the base are exactly n, each on top of the one before, the first on the checked base, and commit i has exactly the tree of head i. Then `MERGED` and one `LANDED ticket= pr= commit= head=` per ticket. If the trees differ, or another commit got in between: `RACED` with the list, exit 0, because it did merge. A PR merged at another head is exit 1, as in `merge-pr.sh`, and says that the stack is on the base.
- **The race that stays:** GitHub pins the head, not the base. Another merge can land between the last fetch, which nothing but the request follows, and GitHub's merge (a few seconds; the request took 4 to 6 s in the probe). The commits then sit on a base they were not tested with. The script finds this out afterwards and says so. It is the same window as `merge-pr.sh` has, once per stack instead of once per ticket. Only a merge queue closes it.

**D11. Members learn that they landed.** The merge script writes `stack.landed` (stack, PR, commit, member head) into each member's log and one into the stack's. It skips lines already there, so a repeat is safe. `stack.sh landed <STACK>` does the same after a human merged the stack, whole or in part. Then `stack.sh close <STACK>` deletes the remote stack branches that are still at the recorded head, and the normal `cleanup.sh --phase4` runs for each member and for the stack. `cleanup.sh` compares a branch with the base before deleting it, and a member's branch never equals a base that holds the other tickets. So it also accepts: the member's `stack.landed` commit is in the base, and the branch is still at the head that was built in. Otherwise it keeps the branch, as today. For the stack's own branch the stack's `stack.landed` is accepted in the same way, so a base that moved on since is no obstacle.

**D12. A member leaves.** `stack.sh close` on a stack that has not landed unstacks, closes its PRs, deletes its branches that are still at the recorded head (others are named and left) and writes `stack.abandoned`. A new `stack.sh build` without the member starts `STACK-<n+1>`. Until that `close` the member belongs to the stack (D16). Phase 4 is only for members that landed: it records a run as delivered, which ends a reservation.
- *Merged in part by a human.* `landed` records the PRs that are merged at their recorded head and prints `PARTIAL`. `rebuild` and `merge-stack.sh` refuse from then on. A merge can also land while `rebuild` or `close` runs, so both read every PR again before each step that takes the attempt apart, and stop on a merge that is not recorded; `rebuild` then puts the worktree back and the old record stays current. `close` then dissolves the rest. The landed members are cleaned up; the others are free for a new stack or a normal delivery, and need nothing again but that stack's own reviews. A reserved one is merged only by a human.
- *A person's no on a PR.* `rebuild` closes the PRs and opens new ones, so it first looks for what a person did: a draft, requested changes, a closed PR, another commit. It stops and names the PR; a stack that a human merges goes on and reserves the ticket. `close` reserves the ticket (an offer with `agent_merge=false` and `held=`). PRs that the script closes are noted in the record first, and the note is taken back when the close fails, so only a person's close counts. After a part was merged by hand GitHub pushes the PRs above again itself (the probe saw it change their base and force-push, and close none), so another commit does not count then; a draft, requested changes and a closed PR still do. A missing `isDraft`, `reviewDecision`, `headRefOid` or `baseRefName` refuses.
- *A refusal is passed on.* `stack.md` of a new stack names, per gate, the last verdict of an earlier stack that held the ticket when it was a refusal the owner did not clear, and a member's own final refusal of this delivery, "must be answered".

| Case | Again | Not again |
| --- | --- | --- |
| Fix in one member, same stack (`rebuild`) | the stack's evaluator, then its skeptic; one full test run on the new top; CI | every member's design gate and evaluator |
| A member leaves (new stack) | the same, on the smaller stack | design gate and evaluator of members that did not change. One that was fixed inside the old stack needs its own evaluator once more |
| Only the base moved, no shared file | CI | all reviews |
| The base moved in a file of the stack | evaluator and skeptic (reported as STALE) | the members' own gates |

A single member left over is delivered as a normal ticket. At most 3 rebuilds for a moved base per stack (`BASE_UPDATES`, as for a single run), then an escalation. An offered member waits; its last event is `stack.offer`, which the role text and the fleet-driver skill name as a planned wait, not a stall.

**D13. Permission.** `agentMerge.stacks` defaults to `false`. Only when it and `agentMerge.enabled` are true does sync add `Bash(scripts/concertino/merge-stack.sh:*)`, and it removes it when either is off. `check-agent-merge-permission.sh <wt> --stack` also wants that rule, and refuses when a deny or ask rule covers the merge call or `gh stack merge`. Without `--stack` nothing changes. With stacks off, everything up to readiness works and a human merges the stack.

**D16. A ticket belongs to its stack until the stack is closed or has landed as a whole.** Until then no agent path outside it merges the ticket: `check-merge-readiness.sh` refuses it (also when the stack's log or record cannot be read and may hold it), and `cleanup.sh` refuses a stack that is open, partly merged or unreadable, because the `run.end` it writes would let the run be pruned with every hold in it. `stack.sh close` is the normal way out, and the one place where a person's "no" on a PR becomes a reservation. So a "no" cannot be walked around by delivering the ticket on its own, and no path has to read GitHub to learn it. Also under this rule: `close` reserves a ticket cleaned up before it; a PR closed before its number was noted is found again; a PR pointed at another base is a hold; a member's final refusal from before a restart stops the stack until a new review of it. Chosen over:
- a. exclusive membership (a ticket in a stack can never be delivered otherwise): no way out when a stack is abandoned.
- b. `close` always reserves every member: a faulty ticket that leaves would need the owner each time.
- c. one function that every merge path asks, holds included: a rewrite of the single path; later.
- d. every "no" written into the ticket's own log when it happens: new events in many places, and nothing sees a "no" given on GitHub until a script looks.

**D14. Tracker checks.** `STACK-<n>` is not a ticket. `setup-worktree.sh` takes the members as an optional fifth argument, allowed only with a `STACK-<n>` id, and then runs the follow-up policy's dispatch check for each member instead of for the stack. A `STACK-<n>` id without members is refused.

**D15. Where the reviews live.** A stack has no change directory of its own, and nothing may be committed on it. `build` creates `<main checkout>/.concertino/runs/STACK-<n>/review/`. It is in no branch and no diff, `rebuild` and cleanup leave it alone, and it is inside the run's record, so `next-report-number.sh`, `prior-reports.sh` and `persist-evidence.sh` work on it. It holds `workflow-state.md`, all reports, and `stack.md`, written by `build` and `rebuild`: per member the ticket, its commit and the commit below (its range), its archived change directory (`ticket.md`, `design.md`), and its own evaluator report. The reviewers get this path as their change directory. `assert-phase.sh setup` is not used for a stack run (it asks for a ticket's premise check, which every member has); `build` checks its own result and prints `READY`.

## Every condition of the single path, and the stack's

The reviewers' checklist. The stack path must never ask less; a row that does says why.
Suites: **sr** `stack-review.test.sh`, **ms** `merge-stack.test.sh`, **st** `stack.test.sh`, **gv** `check-gate-verdicts.test.sh`, **rj** `test/ci-rollup.test.js`. Ids are each suite's own case names. "Every PR" means every member.

### `merge-pr.sh`

| Single path | Stack path, for each member | Test |
| --- | --- | --- |
| Exactly two arguments, a full head SHA | `merge-stack.sh`: two arguments, full SHAs, bottom first, equal to the record | ms A1, A2 |
| The run's own worktree and branch | The stack's worktree, its `work` branch, HEAD the built top | sr R6, R7, R8 |
| Permission grant (skipped only for codex/opencode outside Claude Code) | The same rule, `--stack` adds the `merge-stack.sh` rule and the deny/ask scan | ms A5, A6 |
| PR open, for this branch, not a draft, not from a fork; missing fields refuse | Every PR open, at the recorded branch, head and base, not draft, not a fork | sr R1, R2, R3; ms G4 |
| The base branch name is read again before the last check | GitHub's stack base and every PR base, in readiness and in the last read | sr R4, R5 |
| `check-merge-readiness.sh`, its exit code passed through | `check-stack-readiness.sh --audit`, the same | ms R1 (5), G5 (6), C7 (3); sr X6 (4) |
| HEAD is the audited head | The given heads are the record's, and readiness answers with them | ms A1; sr R8 |
| Last: fetch the base, the head contains it; a failed fetch or git error refuses; nothing runs between it and the merge | The base is exactly the commit below the bottom one, checked again after the final comparison, directly before the request | sr B1, R9, R10; ms G5 |
| Merge pinned with `--match-head-commit`; never `--auto`/`--admin` | `sha` = top head, `direct_merge`, squash. **Weaker for lower heads**: GitHub pins only the top. Every head is read just before, and the result compared after (GitHub offers no more) | ms M4, M5, M3; sr R13; ms G9 |
| GitHub's state decides what happened, not the exit code | PR states of every member | sr R11, R12 |
| Still pending or queued is not merged | Exit 3, call again | ms M8, M9 |
| Merged at another head is exit 1 | The same, for any member | ms M3 |
| A second call after a merge reports it, merges nothing | The same, also when the base check says 6 | ms S2 |
| `RACED` / `RACE-CHECK unknown` | Each landed commit's parent and tree against the audited commits. **Stricter**: without a merge commit on the fetched base it is exit 1 and nothing is recorded | ms M2; sr X13, Z12 |
| (none) | A part merged is exit 1 | st M5 |
| (the merge of one PR cannot be lost: GitHub keeps it) | `rebuild` and `close` read every PR again before the unstack, each close and the branch removal, and stop on an unrecorded merge (`landed`, then `close`) | sr F1-F7 |

### `check-merge-readiness.sh`

| Single path | Stack path, for each member | Test |
| --- | --- | --- |
| Valid ticket id, worktree exists; refuses a stack run | `STACK-<n>` with `stack=` members; the single path refuses it, also when the log cannot be read | ms P1, P2; sr E1, E2 |
| Takes the auditor lease; the auditor's verdict releases it | With `--audit` only, which the auditor and `merge-stack.sh` pass | ms S0.3, S0.4; sr V4 |
| 0: head contains the base (exit 6), checked first | The same, first | ms G5, G6 |
| 1: CI, one success, every `ci.requiredChecks`, nothing failed, cancelled or running; empty list waits then fails; running is exit 3 | Every PR, on its own head. Top: the same list | sr X9, X10, X11; ms C2, C3, C7, C8 |
| (as above, lower PRs) | **Differs**: `agentMerge.stackLowerChecks` when set, so lower PRs need not run tests; the top has them all, and one required check must be outside the lower list (D9) | ms C1, C4 |
| (as above, superseded runs) | **Weaker**: superseded runs are left out, else linking would block every stack for good; only a run that really ran a check supersedes, and a bad end with only skipped checks still counts | ms C5-C10; rj "every pair of an older and a newer run", "ended badly with only skipped checks" |
| CI query fails: refuse | Also when the workflow runs cannot be read | ms C12 |
| 2: `mergeStateStatus` CLEAN; BEHIND, DIRTY, UNSTABLE, BLOCKED, DRAFT, unknown values fail; UNKNOWN polled; review required | Every PR, plus `mergeable`, `CHANGES_REQUESTED`, again before the request | sr S1-S12 |
| 2b: local HEAD is GitHub's head | Every PR's head is the recorded commit, each with the one parent below | ms G1; sr M1 |
| 3: the gates (`check-gate-verdicts.sh`) | See below | ms V1, V2; sr V1, V2 |
| 4: no path matches `agentMerge.protectedPaths` (exit 5); not an array is 5; malformed or unreadable is 1 | The same code, per commit against the one below; skipped only for a `--human` stack, which no script merges | ms H1; st H3; sr P1, P2, V3 |
| Precedence 1 > 5 > 4 | The same | sr X7, X8 |
| (the orchestrator's `AGENT_MERGE`, settled once per run) | Every member's latest offer says an agent may merge; after `false`, a plain `true` is refused and only `released` lifts it, also after a restarted run; a delivery that ended (`run.end` delivered) ends it. **Weaker**: it is asked at every offer, and `released` is a word an agent can type | st H1; ms R1; sr U1-U13, A1-A5 |
| (the one PR stays through a base update, and a draft or closed one is not merged) | A rebuild would replace the PRs, so it stops when a person set one to draft, requested changes, closed it, pushed to it or pointed it at another base; `close` turns that into a reservation | sr H1-H21; rule d1-f3 |
| (a ticket has one PR, so whatever a person did to it is seen) | A new part of condition 5: a ticket that a stack still holds is not delivered on its own (D16) | rule a1-a23 |
| (a reserved run stays reserved) | A new condition 5 of `check-merge-readiness.sh`: a ticket whose last stack offer of the delivery says `false` is exit 5 (`RESERVED`); an offer that cannot be read is exit 1; a ticket never offered is unchanged | `check-merge-readiness.test.sh` R1-R6 |

One more exception to constraint C1 (the merge scripts do not change what they do
for an ordinary run): condition 5 above. It only refuses more, and only for a
ticket that has a stack offer. `cleanup.sh` gained one refusal, only for a
`STACK-<n>` run that is not closed. ("rule" in these tables is
`stack-rule.test.sh`.)

### `check-pr-mergeable.sh` (the human-merge path)

| Single path | Stack path | Test |
| --- | --- | --- |
| Merges the base in once when behind | Never merges; `stack.sh rebuild` | ms G5, G7 |
| Gate verdicts before a PR is called ready | Readiness, run before the human is told | ms H2; sr X5 |
| CI and mergeable as above | As above | sr S1-S9 |
| Refuses a stack run | Also by the branch's shape, before it merges or pushes | ms P1; sr E3 |

### `check-gate-verdicts.sh`

| Single path | Stack path | Test |
| --- | --- | --- |
| Design CONFIRM, evaluator PASS, final CONFIRM, after the last `run.start` | Design and evaluator per member from its own log; evaluator and final from the stack's | ms V1; sr V1, V2, X2 |
| Each with a non-empty report inside the run's record | The same function; the stack's two reports also need `### Ticket <ID>` for each member | sr X1; ms V2 |
| Owner answers clear design and final only; none clears the evaluator | The same, member design and stack final | sr X3, X4, X5 |
| (one final gate per ticket) | **Weaker**: a member needs no final gate of its own; the stack's covers every ticket, section by section | ms V2 |
| The latest final verdict refuses the run while it is not CONFIRM and no owner answer cleared it | A member that went through a final gate of its own: not offered, or built, while that refusal is on the same code (or the code cannot be compared). Once the code changed, or the owner cleared it, `stack.md` shows it and the stack's skeptic must answer it. One that comes after the build, or is on the built commit, also refuses `open`, readiness and the last read before the request | sr Q1-Q5, W1-W13; role: sr D15 |
| A CONFIRM without a valid report does not count | The same for a member: an offer (and build) is refused when its latest final verdict is such a CONFIRM, so it cannot hide an earlier refusal; no final verdict at all passes | sr R0-R4 |
| The PR is found with `gh pr view <branch>`, which ignores forks; a PR from a fork is refused | A PR is found with `pulls?head={owner}:<branch>`, which cannot return a fork's, and its repository and head are checked, its base when `open` takes over an existing PR; more than one, another head or a missing field refuses | sr K10-K18 |
| Evaluator PASS covers the shipped code | **Differs for members**: existence only; the stack's evaluator reviewed the whole top, and its PASS must cover every member's paths (D7) | st R1, R4; ms R4; sr N1 |
| Reviewed code unchanged at HEAD; missing or unresolvable SHA, or no base, is stale | The same, over every commit's paths; no base is stale even at the reviewed commit | ms R4; sr X6, N1; gv Q1 |
| (a merge of the base may follow a review) | A commit with two parents is refused | sr M1, M2 |

### `assert-phase.sh delivery`

| Single path | Stack path (`stack-offer`, then `open`) | Test |
| --- | --- | --- |
| Branch pushed to origin | **Dropped**: a member's branch is never pushed; the stack's branches are pushed by `open` and compared with the record | ms G1 |
| Worktree clean | The same for each member's worktree at the offer (and `git status` errors refuse), and for the stack's worktree, where the reviews and the full run happen: at `open` any change, at readiness a changed or staged file | st O2; sr V1-V10 |
| (a ticket's gates run with modules installed for its own lockfile at setup) | The built top's modules match its lockfiles, after `build` and every `rebuild`; a failed install stops | st N3, N4, N7, N8 |
| Commit-gate-chain evidence | The same, at every offer, so also for a fix | sr V5; gate-chain suite (quoted names, renames) |
| Gate verdicts | Offer: design and evaluator. `open`: all of D7 | st O1, P1 |
| Stale-base warning (never fails) | Readiness refuses a moved base (exit 6) | ms G5 |

### Auditor role

| Single path | Stack path | Enforced by |
| --- | --- | --- |
| Cold, one pass, binding standards, no code changes | The same role | role text, unchanged |
| Records the head first and never reads it again | The `HEADS` line, before the trace; `merge-stack.sh` pins to it | role: sr D2; script: ms A1 |
| Traces every acceptance criterion on the audited diff | Per ticket, on its range between audited heads; one unmet is `ESCALATE` | role: sr D1 (no script can check this, as on the single path) |
| Merges only with the script, never `gh pr merge` | Only `merge-stack.sh`; never `merge-pr.sh`, `gh pr merge`, `gh stack merge` | role: sr D3; script: ms P1 |
| Exit codes to verdicts, 3 runs at most, `RACED` is `MERGE` | The same table | role: sr D4 |
| Spot-checks one recorded gate before merging (step 5) | The same, with the stack's id and worktree | role: sr D10; script: sr G3 |

## What is asked when

As the code behaves at this head. **GAP** marks a cell that should ask and does
not. "Last read" is the block in `merge-stack.sh` between readiness and the
request. After the merge only what landed is looked at.

| Condition | offer | build / rebuild | open | readiness | last read | after the merge |
| --- | --- | --- | --- | --- | --- | --- |
| Member has an offer in its current run | creates it | asked | asked (sr Y1-Y5) | asked | asked | no: history |
| Its offer lets an agent merge it | records it; after `false` refuses a plain `true`, also after a restart (sr U1-U9, A1-A5) | asked | asked; a `--human` stack may hold reserved ones | asked | asked | no |
| Offered head is the built head and branch tip | clean worktree on the run's branch | asked | asked | asked | asked | landed trees are compared |
| Member not landed since its offer | a new offer clears it | asked | asked (sr Y3) | asked | asked | no |
| Stack's worktree has no uncommitted change | no: there is none yet | `build` makes it; `rebuild` asks (changed or staged) | asked, untracked too (sr V1, V7) | changed or staged (sr V3-V5) | no: readiness has just run in the same script, and the commits are fixed | no |
| No other open stack holds it | recorded, not refused | asked | **GAP**: two builds at once can both take it | **GAP** | **GAP** | no |
| Member's design gate | asked | asked | asked | asked | asked | no |
| Member's evaluator PASS | covers HEAD | exists (covers HEAD unless fixed inside this stack) | exists | exists | exists (sr W8) | no |
| Member's own final verdict | asked | asked | asked: late, or on the built commit (sr W1-W5, W12, W13) | the same (sr W6, W11); a refusal from before a restart until the stack's review was told (rule c1-c8) | the same (sr W7, W10; rule c6) | no |
| Delivered on its own while a stack holds it | no | no | no | `check-merge-readiness.sh`: refused (rule a3-a23) | the same, through `merge-pr.sh` | no |
| The stack's run cleaned up while not closed | no | no | no | no | no | `cleanup.sh`: refused (rule b1-b9) |
| Stack's evaluator and final, not stale | no | no: not made yet | asked | asked | asked (sr W9) | landed trees are compared |
| Base is the commit below the bottom | no | fetched and built on | fetched for the stale check only; no PR is merged by it | asked | asked twice | parents are compared (`RACED`) |
| GitHub stack, PR set, heads, bases | no | no: none yet | per PR | asked | asked | heads are compared |
| PR open, not draft, not a fork | no | no | head, base, state | asked | asked | no |
| CI | no | no | waits for runs | asked | only through `CLEAN` | no: the base runs its own |
| Mergeable, reviews | no | no | no: the runs have only begun | asked | asked | no |
| Protected paths | no | asked | no: the commits are fixed | asked | no: the commits are fixed | no |
| Members share no commit; no conflict; each changes something | no | asked | no: the commits are fixed | parents checked | no | no |
| Parked-ticket dispatch check | no: asked when the ticket's run started | `build` through `setup-worktree.sh`; `rebuild` no, as a resumed single run is left to the orchestrator | no | no: the single path does not ask at merge either; the owner reserves with the offer | no | no |
| Member delivered by its own PR meanwhile | no | changes nothing, refused | no | the base moved | the base moved | no |
| Member's run ended or parked (`run.end`) | no: the single path does not ask either | no | no | no | no | no |
| A person's hold on a PR (draft, changes requested, closed, another commit, another base) | no: no PR yet | `rebuild` asks (sr H1, H2, H9, H10, H17); `close` turns it into a reservation (sr H3-H6, H11-H13, H19-H21) | only a PR at another state, head or base is refused | draft, head and reviews refused | the same | no |
| `human` | no | records it | not needed to publish | asked | asked at the start of the script | no |
| `agentMerge.stacks`, squash, permission grant | no: a human may merge without them | no | no | no | asked at the start of `merge-stack.sh`, as the single path asks its grant | no |
| Merged commit is on the base | no | `rebuild` refuses any merged PR; `close` asks (sr Z3, Z6-Z9, Z14, Z15) | refuses a merged PR | refuses a merged PR | refuses a merged PR | asked before anything is recorded (sr Z1-Z15) |

`stack.landed` is the one record made from GitHub's word about a merge, so the
base is fetched after the PRs are read, and only a commit it holds counts.
There are three answers. On the base: landed. On another branch, with proof (that
branch holds the commit, or the commit sits on the stack's own commit below): not
landed, named, and `close` frees the ticket. Anything else (no merge commit, a
failed fetch, a base that does not show it yet): nothing is recorded, the command
ends non-zero, and `close` refuses too. The branch name in the PR alone is no
proof: the stub keeps the branch below there after a whole stack merged, and what
GitHub shows was not tested.

The late verdicts and offers are read just before the last base fetch, which
stays the last step before the request. One that arrives during that fetch or
the request itself is not seen.

## Risks

- Members that share files conflict often. Then the stack shrinks, which is no worse than today.
- Two tickets can merge cleanly and still clash (two migrations with one number). The full run on the top finds it.
- GitHub stacks are young. Every answer is checked field by field and a missing field refuses.
- `released` is a word an agent can type, so it stops the silent mistake, not a deliberate one, and the event log does not show that it was used.
- Three steps by hand lead to a dead end: someone points the bottom PR at another branch, merges it there and deletes that branch. `landed`, `close` and `rebuild` then say "again later" for ever. Way out: restore the branch, then `close`.
- A review that ran on uncommitted files names the unchanged top. The clean-worktree check stops `open` and the merge while those files are there. Once they are removed, the PASS and CONFIRM still stand, although the reviewers saw other files. No script notices this: a verdict records the commit, not whether the worktree was clean. The single-ticket path has the same limit (`assert-phase.sh delivery` refuses a dirty worktree, and passes once it is clean). The refusal and the docs say to review again. Recording the state of the worktree in the verdict would close it for both paths; that is a change of its own.
- CON-264 changes the same role texts. Whoever lands second merges main.
- An `open` that stopped before it noted a PR's number, then a person closes that PR and deletes its branch: `close` and `rebuild` do not see it until `open` is run again. It needs no tampering and can end in an immediate merge, since `close` leaves the ticket free. The role says to run `open` again first. The single-ticket path loses the "no" in the same case. If the person merges that PR instead, `landed` finds nothing and `close` calls the ticket free with no landing recorded.
- `cleanup.sh` refuses an open, partly merged or unreadable stack, but not one whose event log is lost or that was set up a second time by hand (state `none`). Its tickets stay refused until the run is pruned, about 30 days later.
- `cleanup.sh` knows a stack by its capital id. `stack-1` skips that check, with the same effect.
- With the log lost and the attempt record unreadable (or without a PR number), a stack no longer holds its tickets.
- No script reads an owner's `halt` or an auditor's `ESCALATE`, on either path.
- What GitHub does after a part merge when merged branches are deleted automatically has not been seen. At worst a needless reservation, we believe.
- The other limits are listed in `docs/ticket-stacks.md`, "Known limits".

## Gate-Chain Implications Checklist

Not applicable: no `.husky/` file or script that a commit hook runs is touched. (`concertino` has none.)
