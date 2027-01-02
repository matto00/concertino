# Ticket stacks

A stack merges several finished tickets in one go. They share one review round,
one full test run and one CI run. Each ticket is still one commit on the base
branch. GitHub calls this a pull request stack.

It helps when every merge makes the next PR merge the base, test again, be
reviewed again and run CI again.

## How it works

1. Each ticket runs as usual up to the evaluator's `PASS`. Its own design gate
   and evaluator are unchanged. Then it is **offered** instead of getting a PR.
2. A **stack run** (`STACK-<n>`) builds one commit per ticket on the fresh base,
   bottom first. The tickets' own branches are not touched.
3. One evaluator and one cold final skeptic review the top. Each answers every
   ticket separately, under `### Ticket <ID>`. A script refuses a report that
   leaves a ticket out.
4. The stack is **opened**: one PR per ticket, linked as a GitHub stack.
5. CI runs. The auditor (or you) merges the whole stack at once. The merge is
   tied to the audited head of the top PR.
6. Each ticket's run learns that it landed, and is cleaned up.

Two tickets that conflict cannot share a stack. The build names the ticket and
the files. That ticket waits for the next round.

A ticket reserved for the owner, or touching a path in
`agentMerge.protectedPaths`, stops the whole stack. `build --human` makes a
stack that only a human merges.

## Turning it on

In the main checkout's `concertino.config.json`:

```json
"agentMerge": { "enabled": true, "mergeMethod": "squash", "stacks": true }
```

Then run `concertino sync`. It adds the permission rule
`Bash(scripts/concertino/merge-stack.sh:*)`.

With `stacks` off, everything up to the readiness check still works, and a human
merges. Only `squash` is supported. git 2.38 or later is needed.

A stack is delivered by the orchestrator with `STACK=<T1>,<T2>,...`. A member is
delivered with `STACK_HOLD=true`.

## Test runs

The full run on the top is the evaluator's gate call, under the stack's run id.
The skeptic and the auditor reuse that record and spot-check one gate, as for a
single ticket (see `gateReuse` in the config reference). A rebuild with other
content runs the gates again. A rebuild with the same tree may reuse them.

Installed modules (`worktree.linkModules`) follow the built top. When a lockfile
changes, they are installed again, as setup installs them (config reference,
`linkModules`). A failed install stops the build or rebuild.

## The commands

All scripts are in `scripts/concertino/`.

| Command | What it does |
| --- | --- |
| `stack.sh offer <T> <true\|false> <title> <body-file>` | Record a finished ticket. The second argument says whether an agent may merge it. After `false`, a plain `true` is refused; `released` frees the ticket, when the owner lifted the reservation. |
| `stack.sh build [--human] <T1> <T2> ...` | New stack run, bottom first. Prints the worktree and the review directory. |
| `stack.sh rebuild <STACK>` | The same tickets' latest offers, on the fresh base, as a new attempt. Closes the old PRs. |
| `stack.sh open <STACK>` | After the reviews: push, open the PRs, link them. Safe to repeat. |
| `check-stack-readiness.sh <STACK> [--audit]` | Every check before a merge. Prints `HEADS` and `PASS`. |
| `merge-stack.sh <STACK> <heads>` | Merge all of it, or nothing. |
| `stack.sh landed <STACK>` | After a human merged, whole or in part. |
| `stack.sh close <STACK>` | Dissolve a stack that has not landed, or remove the branches of one that has. |

### The rule: a ticket belongs to its stack

A ticket in a stack belongs to that stack until the stack is closed, or has
landed as a whole. Until then no agent path outside it merges the ticket:
`check-merge-readiness.sh`, and so `merge-pr.sh`, refuse it. `stack.sh close` is
the normal way out, and the place where a person's "no" becomes a reservation.

| The stack | The way out |
| --- | --- |
| open | `stack.sh close` |
| merged by hand, in part or whole | `stack.sh landed`, then `close` |
| its record cannot be read | restore it. Else look at its PRs by hand, offer every ticket a person held with `false`, and move the stack's folder out of `.concertino/runs/` |
| the bottom PR was merged into a branch that is now deleted | restore the branch, then `close` |
| the ticket is reserved | a human merges it, or the owner frees it with `released`, after `close` |

A reservation lasts until the ticket is delivered, also through a restarted run
and after the ticket has left the stack. `cleanup.sh` refuses a stack that is
not closed.

### How a person says no

On a stack PR, **close** it or set it to **draft**, without deleting its branch.
Requesting changes counts too (GitHub does not let an author do that on their
own PR, as far as we know), and so does a commit pushed to the branch, or
pointing the PR at another base.

- The readiness check refuses such a PR.
- `rebuild` would replace the PRs, so it stops and names the PR. Undo it on
  GitHub and run it again, or close the stack. A stack that a human merges is
  rebuilt, and the ticket is reserved.
- `close` reserves the ticket. After part of the stack was merged by hand, GitHub
  pushes the other PRs again and moves their base, so those two do not count
  then. A draft, requested changes and a closed PR still do.

A refusal by an earlier stack's reviewers, or a member's own from before its run
was restarted, is listed in the next `stack.md` and must be answered.

Exit codes of the last two checks are those of `check-merge-readiness.sh`:
0 done, 1 refused, 3 pending, 4 stale review, 5 a human must merge, 6 the base
moved.

Every PR is judged as a single ticket's would be. It must be `CLEAN` and
`MERGEABLE`, with no review required and no changes requested. The check is
made again just before the merge request. A state that is unknown to the
script, or a missing answer, refuses.

### When a newer CI run replaces an older one

One difference from a single ticket: linking a stack starts new CI runs on an
unchanged head. A run is older when a run with a higher id, of the same
workflow, head and event, ran at least one check.

- An older run's successful, skipped and neutral checks are ignored. An older
  success never stands in for a check that a newer light run skipped.
- An older failed, cancelled or running check is ignored only when the same
  check ran again: a newer run has a check of that name, as often as the older
  run had it, none of them skipped or neutral. A cancelled older run gets no
  exception.
- A check without a name is never ignored. Nor is a failed, cancelled or running
  check of a run that was re-run (more than one attempt).
- An older run still in progress is waited for.

A run also has its own end, which its checks may not show: GitHub can call a run
failed although every check in the list passed. A completed run of the head that
concluded other than `success`, `skipped` or `neutral` refuses the stack,
whatever its workflow or event. Only a newer run of the same workflow, head and
event clears it:

- The older run must never have been re-run, and must have ended `cancelled`,
  or `failure` or `timed_out` with at least one check that ran.
- The newer run must have concluded `success`, with a successful check, and
  have run again every check that ran in the older one, as described above. A
  run in which a check without a name ran is not cleared.
- While a newer run is still going, such an end is judged when it is done.

Nothing clears any other end. To get out of such a refusal, which names the
workflow, re-run that workflow run in GitHub until it succeeds, or put the stack
on a new head.

When a stack is refused for a check of an older run, the message names it.
Re-run that job or run in GitHub until it passes. That is not always enough: the
success of an older run is still ignored, so a required check that the newer run
skipped is then "not reported yet". It needs a new head (a fix or a moved base,
then `stack.sh rebuild`), or a newer run that really runs it.

A stack is one commit per ticket, each with one parent. A merge commit on the
stack's branch is refused.

The stack's own worktree must be clean. The reviews and the full test run read
its files, and only its commits are merged. `open` refuses any uncommitted
change, untracked files too. The readiness check refuses a changed or staged
file; untracked files that a test run left do not stop it. When it refuses:

- A fix belongs in the ticket's own worktree. Commit it there, offer the ticket
  again and run `stack.sh rebuild`. `rebuild` also refuses a changed or staged
  file in the stack's worktree.
- Remove the changes from the stack's worktree.
- If a review or the test run saw them, do it again. The scripts cannot tell,
  and its verdict still stands.

`rebuild` and `close` stop when a PR was merged and that is not recorded yet,
also when it is merged while they run. Run `stack.sh landed`, then
`stack.sh close`.

A ticket that had its own final gate, and was refused there, is not offered
until its code has changed or the owner cleared the refusal. When the code has
changed, `stack.md` shows the verdict and the stack's skeptic answers it. A
ticket that landed needs a new offer before it can be built again. A final
CONFIRM that does not count (no valid report, or not given from a clean
worktree) also refuses the offer.

A member's verdicts count under the same rule as any other: each records that
its worktree was clean. A member offered before that record existed has none:
run its gates again in its own worktree and offer it again.

The same is asked after the build. `open`, the readiness check and the merge
refuse when a ticket's own final gate refused it since, until a later CONFIRM or
the owner clears it. They also refuse a ticket that was reserved (unless a human
merges the stack), or offered again at another commit, since the build.

A member's PR is looked up by owner and branch, so a PR from a fork with the
same branch name is never taken for it.

`merge-pr.sh`, `check-merge-readiness.sh` and `check-pr-mergeable.sh` refuse a
stack run. A single PR from the stack's work branch would land every ticket as
one commit.

The reviews live in `.concertino/runs/STACK-<n>/review/` in the main checkout.
`stack.md` there lists each ticket's commit range.

## What is reviewed again

| Case | Again | Not again |
| --- | --- | --- |
| A fix in one ticket, same stack (`rebuild`) | the stack's evaluator and skeptic, one full test run on the new top, CI | every ticket's design gate and evaluator |
| A ticket leaves (new stack) | the same, on the smaller stack | design gate and evaluator of tickets that did not change. One that was fixed inside the old stack needs its own evaluator once more |
| Only the base moved, no shared file | CI | all reviews |
| The base moved in a file of the stack | the stack's evaluator and skeptic (reported as `STALE`) | the tickets' own gates |

A single ticket left over is delivered as a normal ticket, after `close`. After three rebuilds
for a moved base, escalate.

A ticket that is offered is waiting on purpose. Its last event is `stack.offer`.
It is not a stalled lane.
`concertino queue` still shows it as `running`, and after 12 hours suggests marking it `abandoned-stale`. Do not do that (if you did, its offer still counts, so only put the entry on hold; a run dispatched again must be offered again).

## The race that stays

GitHub ties the merge to the top PR's head. It does not tie it to the base.
Another merge can land in the few seconds between the last fetch and GitHub's
merge. That fetch is the last thing the script does before the request. The
script then finds out and prints `RACED`. The stack did merge, and
those commits were never tested in that order. Only a merge queue closes this.
`merge-pr.sh` has the same window, once per ticket instead of once per stack.

A lower PR's head that moves *back* to an older commit in the last second is
also not refused by GitHub. The content stays right, but part of the lower
ticket ends up in the upper ticket's commit. The script reports it afterwards.

The tickets' offers, their own final verdicts and all gates are read again just
before the last base fetch. A ticket reserved, or a refusal recorded, during that
fetch or the request does not stop the merge.

## What a human can still do by mistake

Agents cannot do these. A human in the web page can.

- **Merge a lower part of a stack.** A lower PR is green without a full test
  run. Merge from the top PR only. Each PR body says so.
- **Merge the bottom PR between opening and linking**, or after `open` was
  interrupted. In that moment CI is in wait mode, `ci-complete` is skipped, and
  GitHub counts a skipped required check as passed. Nothing was tested.
- **Unstack and merge a lower PR.** Its old light result stays green on the same
  commit.

The full CI run on the base branch is the safety net for all three.

- **Merge an upper PR into the branch below it** (after an unstack or before the
  link, when the lower PR was merged first). Its code is then not on the base
  branch. `landed` and `merge-stack.sh` fetch the base branch, see that, name the
  PR and end non-zero; that ticket is not recorded as landed. Run `stack.sh
  landed`, then `stack.sh close`. The ticket is then free for a new stack or a
  normal delivery (a reserved one only for a human to merge).

- **Merge the upper PR into the lower branch first, and then the lower one into
  the base.** Both changes are on the base, but nothing records it. `landed` ends
  non-zero, and `close` says the upper ticket has not landed and calls it free.
  Check the base branch, then finish both tickets by hand. A new `build` of them
  stops with "changes nothing".
- **Point the upper PR at the base branch and squash it alone** (after an
  unstack). Its commit holds the lower ticket's change too, yet `landed` records
  only the upper ticket and `close` calls the lower one free. Check the base
  branch, then finish the lower ticket by hand.

When the base branch cannot be fetched, or does not show a merge yet, nothing is
recorded and `landed`, `close` and `rebuild` refuse. Run `stack.sh landed` again
later.

If someone points the bottom PR at another branch, merges it there and deletes
that branch, "again later" never ends. Restore the branch, then run
`stack.sh close`.

If a landing cannot be written to a ticket's log, the script prints a `NOTE` and
exits 0. Run `stack.sh landed` again; it also works after `close`.

### A stack merged in two steps

If a human merges the lower PR, and then the upper one, both into the base
branch, GitHub rewrites the upper head after the first merge. `stack.sh landed`
records the first ticket, says the second was "merged at another head" and ends
non-zero. `close` calls that second ticket free. Do not build it again. Check
that its change is on the base branch, then set its ticket to done and clean up
its run by hand. Its local branch stays, because nothing records its landing.

## Known limits

**A person's "no" that is lost or does not count**

- `open` stopped before it noted a PR's number, and a person then closes that PR
  and deletes its branch: `close` and `rebuild` do not see it. Nobody has to
  tamper with anything for this, and it can end in an immediate merge, since
  `close` leaves the ticket free. So after an `open` that stopped, run `open`
  again before `close` or `rebuild`. The single-ticket path loses the "no" in the
  same case. If the person **merges** that PR instead, `landed` finds nothing and
  `close` calls the ticket free with no landing recorded: check the base branch
  by hand.
- Dissolving a stack on GitHub is not a "no". Use draft or close.
- If a person merges a stacked ticket on its own and closes its stack PR as no
  longer needed, `close` reserves the ticket's next delivery. `released` lifts it.
- An extra commit after part of the stack was merged does not count.
- Cleaning up (Phase 4) a member that did not land records it as delivered, which
  ends its reservation. Clean up only members that landed.
- No script reads an owner's `halt` or an auditor's `ESCALATE`.
- A ticket's own earlier PR, draft or closed, is not noticed when the ticket
  moves into a stack. Look before offering it.
- An agent can type `released`. It stops a silent mistake, not a deliberate one,
  and the event log does not show that it was used.
- A script killed between noting that it closes a PR and closing it takes a
  person's close at that moment for its own.
- A `--human` stack that is closed leaves no mark on its tickets beyond their own
  offers.

**Damaged or unusual run records**

- `cleanup.sh` refuses an open, partly merged or unreadable stack, but not one
  whose event log is lost or that was set up a second time by hand. Its tickets
  stay refused until someone runs `concertino prune` and it removes the run, at
  least `dashboard.retentionDays` (default 30) days later.
- `cleanup.sh` knows a stack by its capital id. `stack-1` skips that check, with
  the same effect.
- With the event log lost and the attempt record unreadable (or without a PR
  number), a stack no longer holds its tickets.
- With the whole folder of an open stack gone, nothing is left to ask. Its PRs
  stay as they are.
- An unreadable log of any old stack blocks tickets that were once offered.

**Not seen, or not closed**

- Nobody has seen what GitHub does after part of a stack is merged when merged
  branches are deleted automatically (helio has that on). At worst a needless
  reservation, we believe.
- `build` refuses a ticket that another open stack holds, but two builds run at
  the same moment can both take it. Run one `build` at a time.

## What the repository's CI must do

This is needed only if lower PRs should skip the tests. If CI runs in full for
every PR, do nothing: leave `agentMerge.stackLowerChecks` unset.

Stack PRs are recognised by their branch, which starts with `stack/`.

### The rule, for any repository

| PR | Mode | Result it must give |
| --- | --- | --- |
| branch is not `stack/...` | full | the required check and `ci-full` |
| `stack/...`, top (`stack.position == stack.size`) | full | the required check and `ci-full` |
| `stack/...`, lower (`stack.position < stack.size`) | light | the required check only; no tests |
| `stack/...`, no `stack` in the event yet | wait | neither; both skipped |

- The trigger lists `stacked`, or the bottom PR never gets its light result.
- `ci-full` is a second check that succeeds only when every test job succeeded.
  It goes in `ci.requiredChecks` and not in `agentMerge.stackLowerChecks`.
- The check your ruleset requires keeps its name.
- A test job keeps its own condition and gets "full mode" added to it. GitHub
  skips a job when anything in its `needs` chain was skipped, unless the job's
  `if` has a status function such as `!cancelled()`. Keep or add one.

### Helio

Written against Helio `0c5db38ae`, which already skips the test jobs on a push
to `main` when a PR run tested the same files (HEL-2294,
`docs/ci-main-reuse.md`). **This is the requirement, not a patch.** None of it
has been run. Helio's ticket must work the change out and test it.

Below, `FULL` and `WAIT` stand for these expressions. Write them out in place:

```
FULL = (github.event_name != 'pull_request' || !startsWith(github.head_ref, 'stack/') || (github.event.pull_request.stack.position && github.event.pull_request.stack.position == github.event.pull_request.stack.size))
WAIT = github.event_name == 'pull_request' && startsWith(github.head_ref, 'stack/') && !github.event.pull_request.stack.position
```

| Jobs | Change |
| --- | --- |
| `frontend`, `frontend-jest`, `e2e`, `e2e-prod-build`, `docker-image` | add `&& FULL` to the existing condition |
| `backend` | the same, keeping its `backend-compile` clause |
| `security`, `backend-compile` | none: they run in every mode, as today |
| `reuse`, `main-caches` | none: push only |
| `ci-full` | new |
| `ci-complete` | skipped in wait mode; needs `ci-full` too |

```yaml
on:
  pull_request:
    branches: [main]
    types: [opened, synchronize, reopened, stacked]

jobs:
  frontend: # likewise frontend-jest, e2e, e2e-prod-build, docker-image
    needs: reuse
    if: ${{ !cancelled() && needs.reuse.outputs.reuse != 'true' && FULL }}

  backend:
    needs:
      - backend-compile
      - reuse
    if: ${{ !cancelled() && needs.reuse.outputs.reuse != 'true' && needs.backend-compile.result == 'success' && FULL }}

  ci-full:
    needs:
      - frontend
      - frontend-jest
      - backend-compile
      - backend
      - security
      - e2e
      - e2e-prod-build
      - docker-image
    # every one succeeded; `!cancelled()` because `reuse` is skipped on a PR
    if: ${{ !cancelled() && !contains(needs.*.result, 'skipped') && !contains(needs.*.result, 'failure') && !contains(needs.*.result, 'cancelled') }}
    runs-on: ubuntu-latest
    steps:
      - run: echo "every test job succeeded"

  ci-complete:
    needs: [reuse, main-caches, frontend, frontend-jest, backend-compile, backend, security, e2e, e2e-prod-build, docker-image, ci-full]
    if: ${{ always() && !(WAIT) }}
```

**The verdict step** (`scripts/ci-main-reuse.mjs verdict`) refuses skipped test
jobs today, and any job it does not know. It must learn `ci-full` and the light
mode, and get the branch, `stack.position` and `stack.size` in its `env`. It
must accept exactly this, and anything it cannot tell is full mode:

| Run | test jobs | `security`, `backend-compile` | `reuse` | `main-caches` | `ci-full` |
| --- | --- | --- | --- | --- | --- |
| push, full | success | success | success | skipped | success |
| push, reused | skipped | success | success | success | skipped |
| PR, full | success | success | skipped | skipped | success |
| PR, light | skipped | success | skipped | skipped | skipped |

"Test jobs" are the six that `verdict.mjs` calls gated.

**Selftests that pin today's shape** (`scripts/ci-main-reuse-selftest/`), and
must change with it:

- `structure.mjs`: the list of known jobs, the gated jobs' `if`, `backend`'s
  `if`, and new rules for `ci-full`.
- `wiring.mjs`: `ci-complete`'s `if` must be `always()` today, and the verdict
  step's `env` is compared whole.
- `verdict-cases.mjs`: cases for `ci-full` and the light mode.
- `structure-cases.mjs`: mutations for the new conditions.

`scripts/check-ci-complete-needs.selftest.mjs` edits the first inline
`needs: [...]` in `ci.yml` and expects it to be `ci-complete`'s. That is why the
other `needs` above are block lists. Keep them so.

`docs/ci-main-reuse.md` must follow too. Its rule that a gated job must not read
the event gets one exception, `FULL`, which is always true on a push. R9 reads
the job list from `ci.yml`, so it will want `ci-full` in the PR run by itself.
R4 already runs `main` in full after a stack. `concurrency` stays as it is.

### The order of the changes

1. Land the CI change in the repository.
2. Run `concertino sync` in the main checkout, with the version that has stacks.
3. Add to the main checkout's config:

   ```json
   "ci": { "requiredChecks": ["ci-complete", "ci-full"] },
   "agentMerge": { "stackLowerChecks": ["ci-complete"] }
   ```

The config must come with the CI change. Light results without
`stackLowerChecks` cannot be told from full ones.

A PR whose CI ran before the change has no `ci-full`. It is refused until it
holds the new base, which every agent merge asks for anyway.

Lanes already running are safe. Their older scripts ignore unknown keys in
`agentMerge`. (They refuse unknown keys in `ci`, which is why the list is not
there.) To back out, remove the two keys.

## Not tested against GitHub

The probe used a free private repository and a stub does the rest. These are
open until the first real stack:

- **Rulesets.** The docs say every PR in the stack must pass the rules of the
  stack's base. The probe repository had no rulesets. There a healthy lower and
  top PR were both `CLEAN`, and `CLEAN` although an older run was cancelled.
  With rulesets the state may differ.
- **A cancelled older `ci-complete`.** Linking starts new runs. An older run
  that was cancelled leaves a failed `ci-complete` on the same commit. Our check
  ignores that `ci-complete` when the newer run ran it again, but the cancelled
  run still refuses unless a newer run succeeded and ran every check that had
  run in it. Whether GitHub's required check ignores the older one is unknown. If GitHub refuses the merge for this,
  nothing lands. Re-run the cancelled run in the web page; that replaces the
  result.
- **Cancelled test jobs on a lower PR.** If a run cancelled by linking leaves a
  test job `cancelled` that the lower PR's light run only skips, our check
  refuses that PR. Re-running the cancelled run in the web page may clear it.
  Neither the case nor the re-run was tried.
- **Documented, not seen.** GitHub's REST API description
  (`github/rest-api-description`) documents the event fields used in the
  conditions above (`pull_request.stack.position` and `.size`), and the answer to
  a second merge request while one is pending (409, the same fields as the
  accepted answer). Neither was tried. The script follows a pending request only
  when it names the same head, method and action, and refuses otherwise.

## The first real stack, step by step (for the fleet driver)

1. Do "The order of the changes" above. Set `stacks: true` and sync.
2. Pick two finished-soon tickets that touch different files. Neither reserved.
3. Start both lanes with `STACK_HOLD=true`. Each ends with `stack.offer`. Do not
   nudge them.
4. Start one orchestrator with `STACK=<T1>,<T2>`.
5. Before the merge, check by hand:
   - each PR's state on GitHub
     (`gh pr view <n> --json mergeStateStatus,mergeable,reviewDecision`). A
     healthy PR was `CLEAN` in the probe, which had no rulesets. If a healthy
     PR on Helio is not `CLEAN`, the script refuses, and that is right until we
     know why;
   - the lower PR's `ci-complete` succeeded with the test jobs skipped;
   - the top PR has `ci-full`;
   - no `ci-complete` on either head is `failure` from a cancelled run;
   - no job on the lower PR is left `cancelled` that its light run skipped (our
     check refuses that).
6. Let it merge. If GitHub refuses, note the exact message. Nothing has landed.
7. Check that the base has one commit per ticket, and that the base's own CI
   run is green.
8. Check that both tickets were cleaned up and set to done.
9. Write down the times (below).

## Measuring it

Every event has `t` in milliseconds. For a ticket in a stack, the time from
`stack.offer` to `stack.landed`:

```bash
jq -s '[.[] | select(.kind == "stack.offer")][0].t as $a
  | [.[] | select(.kind == "stack.landed")][-1].t as $b
  | ($b - $a) / 60000' .concertino/runs/HEL-1234/events.jsonl
```

For a ticket merged on its own, the time from its first evaluator `PASS` to the
auditor's `MERGE`:

```bash
jq -s '[.[] | select(.kind == "verdict" and .role == "evaluator" and .verdict == "PASS")][0].t as $a
  | [.[] | select(.kind == "verdict" and .role == "auditor" and .verdict == "MERGE")][-1].t as $b
  | ($b - $a) / 60000' .concertino/runs/HEL-1234/events.jsonl
```

The first number includes the wait for the other tickets of the stack. That is
part of the cost, so keep it.
