# merge-base-containment Specification

## Purpose
Make sure an agent never merges a pull request whose head lacks the current base, so that what lands on the base is what CI tested, and report the case where the base moved at the last moment.

## Requirements

### Requirement: A head that lacks the current base is refused

The readiness check SHALL fetch the pull request's base branch and refuse a head that does not contain its current commit, whatever mergeability state GitHub reports. The refusal SHALL use its own exit code, 6, name the missing commits, and come before the wait for CI. Any error while finding out SHALL be a failure, never a pass. The check SHALL NOT change or push the branch.

#### Scenario: The base moved past the head
- **WHEN** the base branch has a commit that the pull request head does not contain, and GitHub reports the pull request as CLEAN
- **THEN** the check exits 6 and names that commit, and the branch is unchanged

#### Scenario: The head is up to date
- **WHEN** the head contains the current base and every other condition holds
- **THEN** the check passes

#### Scenario: The base cannot be fetched
- **WHEN** the fetch fails or the base name is missing
- **THEN** the check fails with that reason and does not pass

#### Scenario: The pull request is already merged or closed
- **WHEN** the pull request's state is MERGED or CLOSED, in the readiness check or in the base update (`--update-base`), and the base holds the pull request's own landing commit
- **THEN** it exits 1 with a reason that says the pull request is already merged (or closed), and nothing is fetched, merged or pushed, so the pull request's branch on origin does not move

#### Scenario: The pull request's state is missing
- **WHEN** the state is missing from GitHub's answer, or the answer cannot be read
- **THEN** the check fails and changes nothing

#### Scenario: A merge made earlier did not reach origin
- **WHEN** the base update merged the base locally, its push failed, and the next call finds the base contained while origin's branch is behind the local merge commit by a fast-forward
- **THEN** that call pushes it (never forced) before it passes. This runs only when HEAD is a merge commit; any unpushed commits below that merge go with it. When HEAD is an ordinary unpushed commit, nothing is pushed

### Requirement: One script performs the checks and the merge

An agent merge SHALL be performed by one script that runs every readiness condition, checks that the head is the audited one, fetches and checks containment as its last step before merging, and then merges pinned to the audited head with the configured method. The first failure SHALL end it with no merge command run.

#### Scenario: The base moves after the readiness check
- **WHEN** readiness passed and the base then moves before the last check
- **THEN** no merge command runs and the script exits 6, naming the missing commit

#### Scenario: Any readiness condition fails
- **WHEN** CI is red, running, or belongs to another commit, the pull request is not mergeable, a verdict is missing or stale, or a protected path is touched
- **THEN** no merge command runs and the script exits with the readiness check's own code

#### Scenario: The head moved since the audit
- **WHEN** the branch head differs from the audited head
- **THEN** no merge command runs

#### Scenario: Each merge method
- **WHEN** the configured method is squash, merge or rebase and all checks pass
- **THEN** the merge command uses that method and is pinned to the audited head

### Requirement: The merge script acts only on its own run

The merge script SHALL accept only a ticket id and a full commit SHA. It SHALL take the worktree, branch, method and excluded prefix from the run's record and the main checkout's configuration, and SHALL refuse when it is not run from that run's worktree on that run's branch, or when the pull request found is not open or not for that branch. It SHALL check the owner's permission grant itself, and skip that check only on a run recorded as Codex or OpenCode that is not running inside Claude Code.

#### Scenario: Extra or malformed arguments
- **WHEN** it is given any other argument, flag, or a shortened SHA
- **THEN** it refuses and makes no GitHub call

#### Scenario: Another run
- **WHEN** it is given the ticket of a run whose worktree is not the current one
- **THEN** it refuses and no merge command runs

### Requirement: The result of a merge is checked and reported

After the merge command the script SHALL read the pull request's state and report merged only when GitHub says so, whatever the command's exit code was. It SHALL compare the landed content with the audited head and report when they differ, because the base can move between the last check and the merge. A merge that happened SHALL never be reported as not merged.

#### Scenario: The base moved during the merge
- **WHEN** another commit lands on the base between the last check and the merge
- **THEN** the script reports the merge and also reports the race, naming the other commits that landed and none of the pull request's own

#### Scenario: The merge command fails but the merge went through
- **WHEN** the command exits non-zero and GitHub reports the pull request as merged
- **THEN** the script reports it as merged

#### Scenario: The script runs again after a merge
- **WHEN** the pull request is already merged at the audited head
- **THEN** the script reports it as merged and runs no merge command

#### Scenario: Merged at another head
- **WHEN** the pull request is already merged at a head other than the audited one, or is closed
- **THEN** the script fails and runs no merge command

#### Scenario: The merge command succeeds without merging
- **WHEN** the command exits zero and GitHub still reports the pull request as open
- **THEN** the script fails and says it is not merged

### Requirement: A moved base sends the run round again, a limited number of times

A moved base SHALL be its own auditor verdict, `BASE-MOVED`. The orchestrator SHALL merge the base into the branch, let CI run on the new head and spawn a fresh auditor, at most 3 times per run, and then ask a human with the options to update again, merge by hand, or halt. Earlier evaluator and skeptic verdicts SHALL stay valid when the base merge changes none of the branch's own files.

#### Scenario: Updating the branch
- **WHEN** the orchestrator runs the pull request check with its update option and the base has moved, with GitHub reporting CLEAN
- **THEN** the base is merged into the branch and pushed, and the CI result of the new head is judged

#### Scenario: A conflict
- **WHEN** the base does not merge cleanly
- **THEN** the merge is aborted, nothing is pushed, and the check fails for a human

#### Scenario: The base merge leaves the branch's own files alone
- **WHEN** the merged base changes only files the branch did not change
- **THEN** the earlier verdicts still count

#### Scenario: The base merge changes one of the branch's own files
- **WHEN** the merged base changes a file the branch also changed
- **THEN** the readiness check reports the verdicts as stale

#### Scenario: The limit
- **WHEN** a run gets a fourth `BASE-MOVED`
- **THEN** the orchestrator does not update the branch again and asks a human
