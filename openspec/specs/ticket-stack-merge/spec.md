# ticket-stack-merge Specification

## Purpose
Defines how finished tickets are offered, built, reviewed, checked and merged as one GitHub PR stack, all of it or nothing, and how a person's or a reviewer's "no" is kept on the way.

## Requirements

### Requirement: A finished ticket is offered, not merged

`stack.sh offer` SHALL accept a ticket only when its worktree is clean on the run's branch and its design gate, evaluator verdict and commit-gate-chain evidence hold for the current head. It SHALL record the head, the title, the body and whether an agent may merge it.

#### Scenario: Evaluator verdict missing
- **WHEN** the run has no evaluator PASS for the current code
- **THEN** the offer is refused and nothing is recorded

#### Scenario: A fix while the ticket is in a stack
- **WHEN** a member of a built stack gets a fix and is offered again, with an evaluator PASS from before the fix
- **THEN** the offer is accepted for a rebuild of that stack, and a new build with that offer is refused until the evaluator has passed the fix

#### Scenario: It cannot be told whether a stack holds the ticket
- **WHEN** an open stack's record cannot be read, and an unrelated ticket with a stale evaluator PASS is offered
- **THEN** the offer is refused, and `build` refuses to take the ticket

### Requirement: A stack is built from its members without changing them

`stack.sh build` SHALL create a new `STACK-<n>` run with one commit per member, in the given order, each with the commit below as its only parent and the first on the freshly fetched base. It SHALL NOT change any member's branch or worktree and SHALL NOT force-push.

#### Scenario: Two members
- **WHEN** two offered tickets that do not conflict are built
- **THEN** the stack's worktree is at a commit that holds both, two commits lie above the base, and both member branches are unchanged

#### Scenario: Conflict
- **WHEN** a member conflicts with those below it
- **THEN** the build stops, names the ticket and the files, and leaves no stack run, worktree or branch behind

#### Scenario: A ticket's own refused final gate
- **WHEN** a ticket whose latest final verdict is REFUTE, uncleared, is offered or built on the refused code
- **THEN** it is refused; on changed code it is accepted and `stack.md` shows the verdict

#### Scenario: A CONFIRM without a report
- **WHEN** a ticket's latest final verdict is a CONFIRM whose report is missing, empty or outside the run's record
- **THEN** the offer and the build are refused

#### Scenario: A fork's pull request
- **WHEN** a fork has a pull request with the same branch name as a member's
- **THEN** it is never recorded, closed or counted

#### Scenario: A merge while the stack is rebuilt or closed
- **WHEN** a pull request of the stack is merged while `rebuild` or `close` runs
- **THEN** the command ends non-zero, names `stack.sh landed`, and `landed` can still record every merged ticket

#### Scenario: Reserved in the last seconds
- **WHEN** a member is offered again with `agent_merge=false` after readiness passed and before the request
- **THEN** `merge-stack.sh` exits 5 and sends no request

#### Scenario: A landed ticket is named again
- **WHEN** a ticket that landed after its latest offer is named in `build`
- **THEN** the build is refused

#### Scenario: A member changes a lockfile
- **WHEN** a member's lockfile differs from the base's and the stack is built or rebuilt
- **THEN** the stack's modules are installed from the top's lockfile, the main checkout's are untouched, and a failed install stops the command

#### Scenario: Members share commits
- **WHEN** two members both hold a commit that the base lacks
- **THEN** the build is refused

#### Scenario: Not offered
- **WHEN** a member was never offered
- **THEN** the build is refused and names it

### Requirement: One reserved ticket stops the whole stack

The build, the readiness check and the merge SHALL refuse the whole stack when one member's latest offer says that no agent may merge it, or when it touches a protected path. Protected paths SHALL be checked on each member's own change. A stack built for a human MAY hold such members; `merge-stack.sh` SHALL never merge it.

#### Scenario: Reserved for the owner
- **WHEN** one member's latest offer says an agent may not merge it
- **THEN** no stack is built, and the message names that ticket

#### Scenario: A reserved ticket is offered again
- **WHEN** a ticket whose last offer of the delivery says that no agent may merge it is offered with `true`
- **THEN** the offer is refused and nothing is recorded; `false` is accepted, and `released` records that an agent may merge it

#### Scenario: A reservation and a restarted run
- **WHEN** a reserved ticket's run is started again without a delivery having ended
- **THEN** a plain `true` is still refused; after a `run.end` with `status=delivered` it is accepted

#### Scenario: A reserved ticket delivered on its own
- **WHEN** `check-merge-readiness.sh` runs for a ticket whose last stack offer of the delivery says that no agent may merge it
- **THEN** it exits 5 with `RESERVED`; after `released` it passes; an offer that cannot be read is exit 1; a ticket never offered is unaffected

#### Scenario: A person holds a stack PR at rebuild
- **WHEN** a person set a PR to draft, requested changes, closed it or pushed to it, and `rebuild` runs
- **THEN** it refuses, names the PR and keeps the attempt; once undone it goes on; a stack for a human goes on and reserves the ticket

#### Scenario: A person holds a stack PR at close
- **WHEN** the stack is closed
- **THEN** the held ticket is reserved; after a part was merged by hand a draft, requested changes and a closed PR still reserve it and another commit does not; a PR the script closed itself reserves nothing

#### Scenario: GitHub does not say whether a person holds a PR
- **WHEN** `isDraft`, `reviewDecision`, `headRefOid` or `baseRefName` is missing
- **THEN** `rebuild` and `close` refuse and close nothing

#### Scenario: A refusal and the next stack
- **WHEN** a stack's reviewers, or the ticket's own final skeptic before a restart, refused a ticket and no answer of the owner cleared it
- **THEN** the next stack's `stack.md` names it as must be answered; nothing is shown after good reviews

#### Scenario: Hidden by an upper member
- **WHEN** a lower member changes a protected path and an upper member changes it back
- **THEN** the readiness check exits 5 and names the path and the lower ticket

#### Scenario: Reserved after the build
- **WHEN** a member is offered again with `agent_merge=false` after the stack was built
- **THEN** readiness exits 5 and names the ticket, and no merge request is sent

#### Scenario: A fix that was not built in
- **WHEN** a member's branch or latest offer is at another head than the one recorded in the stack
- **THEN** readiness exits 1, names the ticket and says to rebuild

#### Scenario: A human's stack
- **WHEN** a stack was built with `--human`
- **THEN** readiness can pass with a note, and `merge-stack.sh` refuses it

### Requirement: A late refusal stops the stack

`stack.sh open`, the readiness check and the last read before the merge request SHALL refuse when a member's own latest final verdict is not a CONFIRM with a valid report, no owner answer cleared it, and it was recorded after the build or is about the commit that was built. `merge-stack.sh` SHALL ask all gates of the stack and its members again after readiness, before its last base check.

#### Scenario: A member's own final REFUTE after the build
- **WHEN** a member's own final skeptic refuses it after the stack was built
- **THEN** `open`, readiness and `merge-stack.sh` refuse, name the ticket, and no merge request is sent

#### Scenario: Refused before the build, on older code
- **WHEN** the refusal came before the build and the member's code has changed since
- **THEN** it does not stop the stack, and `stack.md` shows it to the stack's skeptic

#### Scenario: A gate refused after readiness
- **WHEN** the stack's own final skeptic refuses, or a member's evaluator records FAIL, between readiness and the request
- **THEN** no merge request is sent

#### Scenario: `open` and a dirty stack worktree
- **WHEN** the stack's worktree has a changed, staged or untracked file
- **THEN** `open` exits 1, names the worktree and publishes nothing

#### Scenario: `open` and a member that changed
- **WHEN** a member was reserved, offered again at another head, or landed since the stack was built
- **THEN** `open` publishes nothing and names the ticket; a human's stack may still hold reserved members

### Requirement: Readiness covers every member

`check-stack-readiness.sh` SHALL pass only when GitHub's stack equals the recorded one (order, PRs, heads, bases), every PR is open, the base is contained, CI passed on every PR, and the gates hold. A missing field in GitHub's answer SHALL refuse.

#### Scenario: The stack's worktree has a changed file
- **WHEN** a tracked file in the stack's worktree is changed or staged and not committed
- **THEN** readiness exits 1 and names the worktree, and `merge-stack.sh` sends no request; an untracked file does not stop it

#### Scenario: A lower head moved
- **WHEN** a lower PR's head is not the recorded commit
- **THEN** it exits 1 and names the PR

#### Scenario: An extra or missing PR
- **WHEN** GitHub's stack holds a PR that is not in the record, or lacks one
- **THEN** it exits 1

#### Scenario: The base moved
- **WHEN** the base has a commit that the stack lacks
- **THEN** it exits 6 and names that commit

#### Scenario: A lower PR that is not mergeable
- **WHEN** any member's PR has `mergeStateStatus` other than `CLEAN` (after a limited wait on `UNKNOWN`), a conflict, a required or requested review, or a missing field
- **THEN** it exits 1, names the PR and the value, and no merge request is sent

#### Scenario: A review between readiness and the request
- **WHEN** changes are requested on a member after readiness passed and before the merge request
- **THEN** `merge-stack.sh` exits 1 and sends no request

### Requirement: A light CI result never counts as a full one

The top PR SHALL need every check in `ci.requiredChecks`. Lower PRs SHALL need `agentMerge.stackLowerChecks` when it is set. When it is set, `ci.requiredChecks` SHALL name at least one check that it does not.

A newer workflow run SHALL hide an older run's failed, cancelled or running check only when a check of the same name ran again in a newer run of the same workflow, head and event, as often as the older run had it and without being skipped or neutral. It SHALL hide none of these for an older run with more than one attempt.

#### Scenario: The top has only the light result
- **WHEN** the top PR has the lower checks but not the full one
- **THEN** readiness does not pass

#### Scenario: The lists cannot be told apart
- **WHEN** every required check is also a lower check
- **THEN** readiness and `concertino validate` report the config as wrong

#### Scenario: A superseded run
- **WHEN** a stack PR's head has a one-attempt run that ended `cancelled`, or that ended `failure` or `timed_out` and had a check that ran, and a newer successful run of the same workflow and event, with a successful check, ran every check that had run in it again
- **THEN** only the newer run is judged

#### Scenario: A failed check that the newer run skipped
- **WHEN** check A failed and check B passed in the older run, and the newer run skipped A and passed B
- **THEN** it does not pass, whether A, B, both or neither are required

#### Scenario: One name, two jobs
- **WHEN** the older run has two checks of one name, one of them failed, and the newer run has only one check of that name
- **THEN** the older failure still counts

#### Scenario: One name, skipped and successful in the newer run
- **WHEN** the older run has a failed check, and the newer run has two checks of that name, one skipped and one successful, in either order
- **THEN** the older failure still counts

#### Scenario: A check without a name
- **WHEN** an older run has a failed check without a name
- **THEN** that failure counts, and a newer check without a name hides nothing

#### Scenario: The attempt of a run is unknown
- **WHEN** a listed workflow run lacks a numeric `run_attempt`
- **THEN** it does not pass

#### Scenario: A re-run of an older run
- **WHEN** an older run with more than one attempt has a failed check
- **THEN** that failure counts, whatever a newer run reported

#### Scenario: An older run still in progress
- **WHEN** an older run of the head is not completed
- **THEN** it does not pass until that run ends

#### Scenario: An older run that failed with no check
- **WHEN** an older run ended other than success, skipped, neutral or cancelled and reported no check that ran
- **THEN** it does not pass

#### Scenario: The newest run is worse
- **WHEN** an older run succeeded and the newest run of the same workflow and event is running, failed or light
- **THEN** the older success does not count

#### Scenario: A newer run that ended badly with only skipped checks
- **WHEN** an older run succeeded and the newest run of the same workflow and event ended as failure or cancelled with only skipped or neutral checks
- **THEN** it does not pass

#### Scenario: A newer run that only skipped
- **WHEN** an older run has a failed check that is not required, and the newest run of the same workflow and event ran nothing but skipped or neutral checks
- **THEN** the older failure still counts

### Requirement: The stack merges as a whole at the audited heads

`merge-stack.sh` SHALL merge only when the given heads equal the record and GitHub, in one request that names the top head, and SHALL never merge a part. It SHALL support squash only. It SHALL report a merge only after every PR is merged at its audited head, and SHALL compare each landed commit's tree with that head.

#### Scenario: The single-ticket path is used on a stack
- **WHEN** `merge-pr.sh` is called for a stack run whose `work` branch has an open, green pull request
- **THEN** it exits 1, names `merge-stack.sh` and sends no merge request, whether or not the stack is a human's

#### Scenario: Success
- **WHEN** every check holds and GitHub reports the request as merged
- **THEN** it prints `MERGED` and one `LANDED` line per ticket, and the base has one commit per ticket with the audited trees

#### Scenario: The base moves during the final comparison
- **WHEN** another commit lands while `merge-stack.sh` compares the stack with GitHub for the last time
- **THEN** it exits 6 and sends no merge request

#### Scenario: GitHub refuses
- **WHEN** the request ends as failed
- **THEN** it exits non-zero, prints GitHub's reason and records no landing

#### Scenario: The base moved at the last moment
- **WHEN** another commit lands between the last check and the merge
- **THEN** it prints `MERGED` and `RACED` with that commit, and exits 0

#### Scenario: Called again after the merge
- **WHEN** the stack is already merged at the audited heads
- **THEN** it sends no merge request, reports the merge and adds no second landing record

#### Scenario: Another request is pending
- **WHEN** GitHub already has a pending request with a different head or method
- **THEN** it exits 1 and does not follow it

### Requirement: Each member's run learns that it landed

A merged PR SHALL count as landed only when the freshly fetched base holds its merge commit. After a merge, each landed member's event log SHALL hold a `stack.landed` event with the stack, the PR, the commit and the member head. `cleanup.sh` SHALL delete a member's branch only when that commit is in the base and the branch is still at that head, or when its existing rule holds.

#### Scenario: Cleanup of a landed member
- **WHEN** the member's landed commit is in the base and its branch did not move
- **THEN** cleanup removes its worktree and branch

#### Scenario: A commit added after the build
- **WHEN** the member's branch has a commit that was not built into the stack
- **THEN** cleanup keeps the branch

#### Scenario: Merged into the branch below instead of the base
- **WHEN** a human dissolved the stack, merged the lower PR into the base and then the upper PR into the old lower branch
- **THEN** the upper ticket is named and not recorded as landed, the commands exit non-zero and never report the whole stack as merged, and `stack.sh close` frees that ticket

#### Scenario: It cannot be told whether the base holds the commit
- **WHEN** the base cannot be fetched, does not hold the merge commit yet, or GitHub names no merge commit
- **THEN** nothing is recorded, and the message says to run `stack.sh landed` again

### Requirement: A member can leave

`stack.sh close` on a stack that has not landed SHALL dissolve it, close its PRs and delete only branches it created that are still at the recorded head. The members SHALL be free for another stack or a normal delivery, a reserved one only for a human to merge.

#### Scenario: Rebuild without the faulty ticket
- **WHEN** a stack of three is closed and two of its members are built again
- **THEN** a new stack run holds those two, and their design and evaluator verdicts still count

#### Scenario: Merged in part by a human
- **WHEN** a human merged the lowest PR of a stack on the web page, and `stack.sh landed` and then `stack.sh close` run
- **THEN** that member has a `stack.landed` record and can be cleaned up, and the others are free for a new stack

### Requirement: A ticket belongs to its stack until the stack is closed or landed

From `build` until the stack is closed or has landed as a whole, no agent path outside the stack SHALL merge one of its tickets. `stack.sh close` SHALL be the normal way out, and SHALL turn a person's hold on a PR into a reservation.

#### Scenario: Delivered on its own
- **WHEN** `check-merge-readiness.sh` runs for a ticket that an open or partly merged stack holds, or that a stack with an unreadable log or record may hold
- **THEN** it exits 1 and names the way out; after `close` it passes unless the ticket is reserved; a ticket never offered is unaffected

#### Scenario: A refusal from before a restart
- **WHEN** a member's own final refusal is older than its restarted run and the stack's skeptic has not reviewed since it was told
- **THEN** `open`, readiness and the last read refuse; after a rebuild and a new final review they accept; a refusal the owner cleared, or of an earlier delivery, does not count

#### Scenario: A PR closed before its number was noted
- **WHEN** a person closed a PR that `open` made and did not note, and its branch still exists
- **THEN** `open` and `rebuild` refuse and `close` reserves; an older stack's closed PR with a reused number is not taken for it

#### Scenario: A PR pointed at another base
- **WHEN** a person points a stack PR at another base and no part of the stack is merged
- **THEN** `rebuild` refuses and `close` reserves

#### Scenario: A member cleaned up before close
- **WHEN** a held member was cleaned up and the stack is then closed
- **THEN** the member is still reserved

### Requirement: The reviews of a stack have a place outside every branch

`stack.sh build` SHALL create a review directory inside the stack run's own record, with a summary that names each member's commit range and change directory. A rebuild SHALL keep it.

#### Scenario: Numbering after a rebuild
- **WHEN** a stack was reviewed once and is rebuilt
- **THEN** the next evaluation report gets number 2 in the same directory, and `git status` in the stack's worktree is clean

### Requirement: Stack merging is off until it is turned on

`agentMerge.stacks` SHALL default to false. The permission rule for `merge-stack.sh` SHALL be written only when it and `agentMerge.enabled` are true. The merge of a single ticket SHALL need and do exactly what it did before.

#### Scenario: Older lanes and the new keys
- **WHEN** the main checkout's config has the two new keys and a lane still runs the scripts from before this change
- **THEN** those scripts judge its CI and its merge as before

#### Scenario: Off
- **WHEN** `agentMerge.stacks` is not true
- **THEN** `merge-stack.sh` refuses before it asks GitHub anything, and sync writes no rule for it

### Requirement: A workflow run that ended badly blocks the stack

A completed workflow run of a stack PR's head whose conclusion is not `success`, `skipped` or `neutral` SHALL keep the stack from passing, whatever its visible checks say and whatever its workflow or event, unless a newer run clears it or is still to be judged as stated here.

A newer run of the same workflow, head and event SHALL clear it only for a one-attempt run that ended `cancelled`, or that ended `failure` or `timed_out` and had a check that ran. The newer run SHALL be completed with conclusion `success`, SHALL have a successful check, and SHALL have run every check that ran in the older run again: each such name at least as often, none of them skipped or neutral. A run in which a check without a name ran SHALL not be cleared. While such a newer run is not completed, the older run's end SHALL be judged later, and the stack SHALL not pass meanwhile. Single-PR merges SHALL not read workflow runs.

#### Scenario: Every visible check passed
- **WHEN** a run concluded `failure`, `cancelled` or `timed_out`, all its checks succeeded, and no newer run of that workflow and event exists
- **THEN** readiness does not pass and names the workflow

#### Scenario: A newer run did the work again
- **WHEN** a one-attempt run that ended `cancelled`, or that ended `failure` or `timed_out` and had a check that ran, is followed by a newer successful run, with a successful check, that ran each of those checks again
- **THEN** the older run's end does not block

#### Scenario: A newer run did only part of the work
- **WHEN** a run that ended badly is followed by a newer successful run that skipped, left out, or ran less often a check that had run in it
- **THEN** it does not pass

#### Scenario: A newer run that did not pass
- **WHEN** a run that ended badly is followed only by newer runs that failed, were cancelled, or ran nothing
- **THEN** it does not pass

#### Scenario: A newer run is still running
- **WHEN** a one-attempt run that ended `cancelled`, or that ended `failure` or `timed_out` and had a check that ran, is followed by a newer run that is not completed
- **THEN** it does not pass, and with nothing else failed the verdict is pending

#### Scenario: A failed run with no check while a newer run goes on
- **WHEN** a run that ended `failure` or `timed_out` had no check that ran
- **THEN** it does not pass, and no newer run, completed or not, clears or defers its end

#### Scenario: A cancelled run replaced by a full green run
- **WHEN** a run was cancelled, with or without checks, and a newer successful run, with a successful check, ran again every check that had run in it
- **THEN** the cancelled run does not block

#### Scenario: An end that no newer run clears
- **WHEN** a run concluded `startup_failure`, `action_required`, `stale`, with no conclusion or with an unknown one
- **THEN** it does not pass, whatever a newer run reported

#### Scenario: A re-run attempt
- **WHEN** a run with more than one attempt ended badly
- **THEN** it does not pass, whatever another run reported

### Requirement: An owner answer clears a member's refusal only for the built commit

In the stack's late-refusal checks a member's refused final gate SHALL count as cleared by an owner answer only when the answered question was about exactly the commit that was built into the stack. Otherwise the refusal SHALL be treated as standing, under the same rules as any other.

#### Scenario: Answer about the built head
- **WHEN** a member's final gate was refused about the built commit and the owner's verified answer was about that commit
- **THEN** it does not stop the stack

#### Scenario: Answer about another commit
- **WHEN** the refusal came after the build and the owner's answer was about another commit than the one built
- **THEN** `open`, readiness and `merge-stack.sh` refuse and name the ticket
