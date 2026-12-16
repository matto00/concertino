# CON-236: Auditor fails OPEN on the CON-231 ancestor re-check: merged a PR after printing "origin/main not an ancestor"

## Description

Delivers CON-236 and CON-231 together.

CON-236, seen in helio on 2026-10-08 (PR 863, merged as 7e1df62a6). The base moved after the orchestrator's checks. The auditor's own last fetch and ancestor check printed that origin/main was not an ancestor of the PR head, but its command chain did not stop and `gh pr merge --squash` ran. No harm that time.

CON-231, seen in helio on 2026-10-07/08. PR 829 was green on every CI leg and was merged by the auditor. Its head did not contain another PR merged 23 minutes earlier. The two interact, and main went red. Each was green alone; neither was tested with the other.

Owner rulings: the check goes in the auditor, not in GitHub branch protection (2026-10-08). `concertino sync` may add one allow rule for the merge script (2026-12-15, `new-rule`).

## Acceptance Criteria

From CON-236:

- A1. The auditor's pre-merge sequence fails closed: any failed check (ancestor, CI on the head, mergeable) stops before `gh pr merge`.
- A2. A test injects a base that is not an ancestor and asserts that no merge command runs.
- A3. `gh pr merge` gets `--match-head-commit <audited head>`.
- A4. The base is checked again immediately before the merge, as the last step before it.
- A5. (Longer term, merge queue: out of scope by the owner's ruling.)

From CON-231:

- B1. After a fresh fetch, the current base must be an ancestor of the PR head.
- B2. The required CI checks must be green on exactly that head.
- B3. If either fails there is no merge. A missing base commit hands back a distinct "rebase needed" outcome: merge the base in, CI again, auditor again.
- B4. The stale-review rule still applies: a base merge that changes nothing in the lane's own files keeps the verdicts valid, and CI must still run again.
- B5. A test where the base moved past the PR head makes the readiness check fail and name the missing base commit.
- B6. An up-to-date head passes.

From the owner's ruling on permissions:

- P1. Sync adds exactly one new rule, `Bash(scripts/concertino/merge-pr.sh:*)`, and only where agent-merge is on and claude-code is a harness.
- P2. `Bash(gh pr merge:*)` stays required as the owner's grant.
- P3. The merge script refuses when a deny or ask rule covers `gh pr merge`, and the docs say which settings files it reads and which it cannot see.
- P4. Turning agent-merge off removes that one rule and nothing else.
- P5. The script accepts no argument that skips a check, changes the repo, or merges a PR other than the one of its own run.

From the brief:

- R1. The docs say plainly that the base can still move between the last check and the merge. The script detects it afterwards and reports it.
- R2. Repeated base moves are bounded, and the role text says what happens at the bound.
- R3. Merge methods squash, merge and rebase all work.
