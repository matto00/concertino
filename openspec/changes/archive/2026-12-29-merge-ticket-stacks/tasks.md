## Standing Constraints

- [C1] What `merge-pr.sh`, `check-merge-readiness.sh`, `check-pr-mergeable.sh` and `check-gate-verdicts.sh` do for an ordinary run does not change. Their existing suites pass with no assertion edited. Exceptions, each only towards refusing more: the protected-path read refuses when `jq` fails; `check-merge-readiness.sh` condition 5 (a ticket with a stack offer: reserved, or held by a stack that is not closed); `cleanup.sh` refuses a `STACK-<n>` run that is not closed.
- [C2] Tests use a `gh` stub and scratch bare repositories only. Nothing reaches GitHub.
- [C3] Every refusal in a test asserts that no merge request was sent, and has a control that does merge.
- [C4] Rendered files are never edited by hand. The byte copies under `scripts/concertino/` are made the way sync marks them (`lib/cli/marker.js`), and `concertino sync` is not run in any checkout.
- [C5] One full `npm test` per version of the code, after the commit, in the foreground, log kept for the reviewers.

## 1. Shared pieces

- [x] 1.1 Move the protected-path check into `lib/protected-paths.sh`; `check-merge-readiness.sh` calls it (D6); a test with a non-empty `protectedPaths` through both callers
- [x] 1.2 `lib/ci-gate.sh`, `lib/ci-rollup.cjs`: optional head, list, deadline and superseded runs; `agentMerge.stackLowerChecks` with its rule, and the unchanged `ci` keys (D9)
- [x] 1.3 `lib/gate-verdicts.cjs`, `check-gate-verdicts.sh`: stack runs, and an `offer` mode that judges design and evaluator only (D5, D7)
- [x] 1.4 `assert-phase.sh stack-offer` (D5)
- [x] 1.5 `setup-worktree.sh`: the members argument (D1, D14)
- [x] 1.6 `merge-pr.sh`, `check-merge-readiness.sh` and `check-pr-mergeable.sh` refuse a stack run by name (D1), tested with an open, green PR on the `work` branch, for a human's stack and with `agentMerge.stacks` off
- [x] 1.7 `lib/stack.cjs`, `lib/stack-common.sh`: record, comparison with GitHub, landing check, landing events

## 2. Stack commands

- [x] 2.1 `stack.sh offer`, `build [--human]`, `rebuild`, the review directory and `stack.md` (D2, D3, D5, D6, D15)
- [x] 2.2 `stack.sh open` (repeatable after an interruption), `close`, `landed` (D3, D11, D12)
- [x] 2.3 `check-stack-readiness.sh [--audit]` (D6, D8)
- [x] 2.4 `merge-stack.sh` (D10)
- [x] 2.5 `cleanup.sh`: a landed member's branch (D11)

## 3. Settings and permission

- [x] 3.1 `agentMerge.stacks`, `agentMerge.stackLowerChecks`: schema, defaults, validate
- [x] 3.2 The permission rule: sync adds and removes it; `check-agent-merge-permission.sh --stack`; the deny/ask scan (D13)

## 4. Roles and docs

- [x] 4.1 Orchestrator: `STACK_HOLD` and a "Stack delivery" section (offer, build, review, fix in the member's own branch, rebuild, open, audit, land, close, clean up, limits)
- [x] 4.2 Evaluator and skeptic: reviewing a stack (one `### Ticket <ID>` section each; one full test run on the top)
- [x] 4.3 Auditor: auditing a stack, `HEADS`, exit codes, verdicts
- [x] 4.4 `docs/ticket-stacks.md`: how it works, what is reviewed again, the race that stays, what the repo's CI must do (exactly, with Helio as the example), the first real stack step by step, how to measure it
- [x] 4.5 `docs/config-reference.md`, `core/scripts/README.md`, Codex prompt where it lists the merge step, fleet-driver skill

## 5. Tests

- [x] 5.1 `test/scripts/stack.test.sh`: offer, build, rebuild, open, close, landed; a member with merge commits in its branch
- [x] 5.2 `test/scripts/merge-stack.test.sh`: readiness and merge, every scenario of the spec, with a stub that performs a real stacked squash and refuses what the probe showed GitHub refuses (and allows what it allows); CI answers shaped like probe PRs 1 and 12, a bottom PR that has only its `opened` run, and a cancelled run whose summary check is `failure`
- [x] 5.3 Stack cases in the gate-verdict, permission, cleanup, setup, ci-rollup, config and settings suites
- [x] 5.4 `npm test` chain in `package.json`; `openspec validate`

## 6. Security review (each red on a7c1c05 first)

- [x] 6.1 Stack mode of `check-gate-verdicts.sh` refuses a commit with more than one parent (D7)
- [x] 6.2 "Which stack holds a ticket" has three answers; only a readable record loosens an offer (D5)
- [x] 6.3 Every member's state and reviews, in readiness and again before the request (D8 step 5)
- [x] 6.4 Names git quotes: the stale check in both modes (the one approved change to the single-ticket path, only towards refusing) and `check-gate-chain-change.sh`
- [x] 6.5 A run supersedes an older one only when it ran a check (D9)
- [x] 6.6 The same patterns elsewhere: unreadable stack log on the single path, the branch shape in `check-pr-mergeable.sh`, `complete` in the stack log
- [x] 6.7 design.md "Every condition of the single path, and the stack's", with `stack-review.test.sh`
- [x] 6.8 `merge-stack.sh` checks the base last, directly before the request (D10)
- [x] 6.9 A run is seen only through a check that is not neutral; the superseded-run rule as a 36-case table (D9)
- [x] 6.10 Merge CON-264 (reuse of gate results) and fit the stack to it: its rule for gate runs and spot checks, one test on a stack run (D7)
- [x] 6.11 `protected_paths_load` refuses when `jq` fails after `node` succeeded

## 7. First evaluation (evaluation-1.md)

- [x] 7.1 The CI requirement rewritten: the generic rule, then Helio at `0c5db38ae`; D9 agrees (CR1)
- [x] 7.2 A built stack's modules match its lockfiles; a failed install stops build and rebuild (CR2, D2)
- [x] 7.3 The auditor gets the review directory (CR3)
- [x] 7.4 The four suggestions: offer title and body, the 409 shape, the stub's guesses, the table row

- [x] 7.5 A final CONFIRM without a valid report refuses the offer and is never shown as a CONFIRM (finding 9)
- [x] 7.6 PRs are found by `head=<owner>:<branch>`, never by the branch name alone (finding 10)

## 8. First final review (skeptic-final-1.md)

- [x] 8.1 `rebuild` and `close` stop on an unrecorded merge before each destructive step; `landed` finds PRs missing from the record (CR1, D12)
- [x] 8.2 A ticket's own refused final gate: not offered or built on the refused code; shown in `stack.md` otherwise (CR2, D5)
- [x] 8.3 Offers read again before the request; a landed ticket needs a new offer; the message after a killed rebuild
- [x] 8.4 Docs: documented but not seen; block lists and the needs selftest; D9's wording

## 9. Second final review (skeptic-final-2.md)

- [x] 9.1 A PR counts as landed only when its commit is on the fetched base; the ways out for each other case (CR1, D11, D12)
- [x] 9.2 A member's own late refusal stops `open`, readiness and the merge (CR2, D6, D7)
- [x] 9.3 All gates asked again after readiness, before the last base check (D10)
- [x] 9.4 `open` refuses a reserved, re-offered, landed or refused member (D6)
- [x] 9.5 design.md "What is asked when"; two builds at one moment stay a documented gap

## 10. Third final review (skeptic-final-3.md)

- [x] 10.1 `open` and readiness refuse uncommitted changes in the stack's worktree (CR1, D4, D8)
- [x] 10.2 Tests for it, and for a verdict without a time
- [x] 10.3 Docs: the check and what to do; the upper-first merge, a landing not written, the deleted branch; the role text on fixes

## 11. Fourth final review (skeptic-final-4.md)

- [x] 11.1 A reservation outlives a fix: after `false` only `released` frees the ticket (CR1, D5)
- [x] 11.2 Tests for it; the two controls that lift a reservation now say `released`
- [x] 11.3 Role text: what a later offer passes, and removing a closed stack's worktree
- [x] 11.4 Docs, design and spec, with the limit of `released` and the upper PR squashed alone

## 12. Sixth evaluation (evaluation-6.md)

- [x] 12.1 A reservation lasts a delivery, not a run, and stops the single-ticket merge too (CR1)
- [x] 12.2 A person's draft, change request, close or push is not lost at `rebuild` or `close` (CR2)
- [x] 12.3 An earlier stack's refusal and one from before a restart are shown in `stack.md` (CR3)
- [x] 12.4 Tests, role text, docs, design and spec (CR4)
- [x] 12.5 Role text: a ticket that a stack refused takes the report into its own delivery (evaluation-7.md)

## 13. Fifth final review (skeptic-final-5.md)

- [x] 13.1 A PR a person closed still reserves after a part merge (CR1): tests, docs, D12, spec
- [x] 13.2 The wording on `concertino queue` (evaluation-8.md)
- [x] 13.3 After the CON-324 merge: `STACK-<n>` is kept away from the ticket provider in all four roles

## 14. One rule for every stack (commit 6376a1a)

- [x] 14.1 Tests: the single delivery, cleanup, a refusal from before a restart, a PR closed before its number was noted, another base, close after a member's cleanup (`stack-rule.test.sh`)
- [x] 14.2 Role text: the way out, what gets Phase 4, `released`, `ESCALATE`, a stopped `open`
- [x] 14.3 Docs, design (D16), spec: the rule, the ways out, the known limits

## 15. Ninth evaluation (evaluation-9.md) and the CON-335 merge

- [x] 15.1 Tests for the three untested conditions, and for a form-hook record that clears no gate
- [x] 15.2 Role text (a follow-up's origin, what ends a stack), a known limit, the fourth field in D12 and the spec
