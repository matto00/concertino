# CON-295: Enforce the follow-up policy in code: parked label, dispatch guard and fix-in-PR check

## Description

The follow-up rules live in prompts, memory and docs, so each session has to remember them. The owner chose Concertino as the place to enforce them (2026-12-15). Where code can hold a rule, code should hold it.

## The rules

* A follow-up with Low or no priority gets both labels, `Follow-up` and `parked`. It is a standalone ticket with no parent.
* A bug, or a follow-up at Medium or above, gets `Follow-up` only and goes through the usual placement ladder.
* Agents never pick up a parked ticket. The owner takes the label off when they want one worked.
* Lint, scan and file-length issues, and anything that fits in 1 or 2 rounds, are fixed in the current PR and not filed.
* A monthly review of parked tickets by the owner replaces the 14-day stale close, which never had a mechanism.

## Scope

1. **Config.** Per-project settings for the follow-up label, the parked label, the priorities that get parked, and the labels that are never parked (for example `Bug`). Validate them, and keep today's behaviour when they are unset.
2. **Filing.** The path that files a follow-up works out its labels from the config, the priority and the ticket's labels. It never sets a parent.
3. **Dispatch guard.** The orchestrator and the fleet driver refuse a ticket that carries the parked label, and say why. The refusal has no override flag for agents.
4. **Fix in the PR.** Enforce what a gate can check, such as a run that files a follow-up for a gate failure it could have fixed.
5. **Monthly review.** Give the owner a way to list parked tickets for the review.

## Acceptance Criteria

- [ ] AC1. Tests cover label choice for Low, no priority, Medium and above, and a Low bug. Each test fails when its rule is broken.
- [ ] AC2. A dispatch of a parked ticket is refused, and the same ticket is accepted once the label is gone. A failed label lookup is not treated as "not parked".
- [ ] AC3. A project without the new config renders and behaves as it does today.
- [ ] AC4. The PR description lists every part that code cannot enforce, and why.
- [ ] AC5. The PR is opened for the owner's review and is not merged by an agent.

## Agent notes (from the ticket, plus the run brief)

* `ticketProvider.followUpLabel` (CON-227) and `triage-followup.sh` (CON-51) exist: extend them, add no second mechanism.
* Tickets are filed by an agent through a tracker tool, so a script cannot see every filing. State what code enforces, what it checks after the fact, and what stays prose.
* A failed or unreadable label lookup refuses. No new credential. No trust in an agent's bare claim.
* Label names are data: exact match, say whether case matters. The config stays generic across trackers.
* The fleet-driver skill needs the same refusal.
* "Fix in the PR": include only what a gate can truly check; nothing an agent can satisfy by rewording.
* Out of scope: helio's CONTRIBUTING.md and concertino.config.json, relabelling existing tickets, CON-215, CON-216, `emit-event.sh`'s exit contract, `lib/cli/answer.js`.

## Owner's scope ruling (2026-12-16)

This change covers **Linear and GitHub only**. Projects whose tickets are local files (`ticketProvider.kind: "local"`) leave it and get a ticket of their own.

* Every rule, scope item and criterion above is judged for Linear and GitHub.
* `followUpPolicy` together with the local provider fails clearly and says it is not supported yet. It must never look enforced while doing nothing.
* Without `followUpPolicy`, a local project behaves exactly as on main.
