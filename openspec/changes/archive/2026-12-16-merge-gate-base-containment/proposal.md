# Proposal: never merge a head that lacks the current base

## Why

Two PRs that are each green alone can break the base together, because neither was tested with the other. Nothing in Concertino checks that the PR head contains the current base. The one related piece, the reconcile step, acts only when GitHub reports `BEHIND`, and GitHub reports that only when branch protection requires up-to-date branches. The auditor was told to check by hand, saw the check fail, and merged anyway, because the stop was an instruction and not code.

## What Changes

- New script `merge-pr.sh` does the auditor's whole last step: every readiness check, a last fetch, the containment check, then `gh pr merge` pinned to the audited head. The first failure ends it and no merge command runs.
- `check-merge-readiness.sh` refuses a head that does not contain the current base, names the missing commits and exits 6 (`BASE-MOVED`).
- **Behaviour change:** `check-merge-readiness.sh` no longer merges the base and pushes when GitHub says `BEHIND`. It only checks. The orchestrator updates the branch.
- `check-pr-mergeable.sh --update-base` merges the current base into the PR branch, judged by git ancestry. The orchestrator uses it on agent-merge runs.
- New auditor verdict `BASE-MOVED`, and a limit of 3 base updates per run before a human is asked.
- After the merge the script checks that what landed is what CI tested, and reports it when the base moved in between.
- **Permission change (owner-approved):** sync adds `Bash(scripts/concertino/merge-pr.sh:*)` where agent-merge is on, and removes that rule when it is off. The script refuses when a deny or ask rule covers `gh pr merge`. A repo that keeps agent-merge off and turns it on per run adds the rule once to `.claude/settings.local.json`.

## Capabilities

### New Capabilities

- `merge-base-containment`: the PR head must contain the current base before an agent merges, what happens when it does not, and how a race is reported.

### Modified Capabilities

- `agent-merge`: the auditor merges through one script; the readiness check gains the containment condition; the permission grant gains one rule and a deny/ask check.

## Impact

`core/scripts/`, tracked copies in `scripts/concertino/`, `lib/config.js`, `lib/cli/claude-settings.js`, `core/roles/auditor.md`, `core/roles/orchestrator.md`, `core/workflow-state.template.md`, adapters text, docs, tests, `package.json`. Consuming repos get it on their next `concertino sync`. No new dependency.
