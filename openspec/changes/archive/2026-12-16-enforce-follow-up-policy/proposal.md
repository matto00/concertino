# Proposal: hold the follow-up policy in code

## Why

The owner's follow-up rules (which follow-ups are parked, and that agents never pick up a parked ticket) exist only as prose. Every session has to remember them. A parked ticket can be dispatched today, and a follow-up can be filed with the wrong labels or under a parent, and nothing notices.

## What Changes

- New optional config object `ticketProvider.followUpPolicy` (`parkedLabel`, `parkPriorities`, `neverParkLabels`), validated, next to the existing `followUpLabel`. Unset means today's behaviour. Linear and GitHub only: with the local provider `validate` and `sync` fail and say it is not supported yet.
- New rendered script `follow-up-policy.cjs`: `labels` works out a follow-up's labels, `dispatch` refuses a parked ticket by asking the tracker itself, `check` reads a filed ticket back and compares it with the policy.
- `setup-worktree.sh` runs `dispatch` before it creates anything, so no run of a parked ticket can start. There is no override.
- The agent guard (the Claude Code hook) refuses a Linear call that files a follow-up with the wrong labels or with a parent, or that removes the parked label.
- `triage-followup.sh` recommends `fold-in` for every `effort=small` suggestion when the policy is set.
- `concertino report parked` lists parked tickets for the owner's monthly review.
- Orchestrator text (rendered only when the policy is set) and the fleet-driver skill use these commands.

## Capabilities

### New Capabilities

- `follow-up-policy`: config, label choice, dispatch refusal, filing checks, parked report, and the stated limits.

### Modified Capabilities

- `followup-triage`: the recommendation for small work when the policy is set.
- `agent-read-guard`: the same hook also judges ticket-filing calls when the policy is set.

## Impact

`core/scripts/`, `core/roles/orchestrator.md`, `lib/config.js`, `lib/cli/` (render, sync, diff, doctor, agent-guard, report, help), `config/concertino.schema.json`, `skills/concertino-fleet-driver/SKILL.md`, docs, tests, tracked copies in `scripts/concertino/`. No new dependency and no new credential: Linear lookups use `LINEAR_API_KEY`, which the dashboard and `concertino validate --ticket` already use. A Linear project that sets the policy and runs agents without that key has every dispatch refused.
