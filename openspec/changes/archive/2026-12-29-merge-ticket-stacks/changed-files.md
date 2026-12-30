# CON-323 changed files

New scripts (each has a rendered copy under `scripts/concertino/`):

- `core/scripts/stack.sh` — offer, build, rebuild, open, landed, close.
- `core/scripts/check-stack-readiness.sh` — the pre-merge gate of a stack.
- `core/scripts/merge-stack.sh` — the whole stack in one pinned request, or none.
- `core/scripts/lib/stack-common.sh` — record, comparison with GitHub, what landed, landing events.
- `core/scripts/lib/stack.cjs` — reads of the event logs for the stack scripts.
- `core/scripts/lib/stack-run.sh` — "is this a stack run", for the single-ticket refusals.
- `core/scripts/lib/protected-paths.sh` — the protected-path check, moved unchanged from check-merge-readiness.sh.

Changed scripts (rendered copies updated):

- `core/scripts/check-merge-readiness.sh` — calls lib/protected-paths.sh; refuses a stack run before the lease.
- `core/scripts/merge-pr.sh`, `check-pr-mergeable.sh` — refuse a stack run by name.
- `core/scripts/lib/ci-gate.sh`, `ci-rollup.cjs` — head, list, shared deadline, superseded runs, stackLowerChecks.
- `core/scripts/check-gate-verdicts.sh`, `lib/gate-verdicts.cjs` — stack runs and the two offer modes.
- `core/scripts/assert-phase.sh` — `stack-offer` phase.
- `core/scripts/setup-worktree.sh` — members argument, `stack=` and `human=` on run.start.
- `core/scripts/cleanup.sh` — deletes a branch that landed in a stack.
- `core/scripts/check-agent-merge-permission.sh`, `lib/merge-settings.cjs` — `--stack`, the stack deny/ask scan, `stacks`.
- `core/scripts/README.md` — three rows.

Settings, sync and render:

- `lib/config.js`, `config/concertino.schema.json` — the two keys, their validation, STACK_SCRIPT_RULE.
- `lib/cli/claude-settings.js` — adds and removes the merge-stack.sh rule.
- `lib/cli/doctor.js` — comment only.
- `lib/cli/render.js` — the stack scripts in the long-command list.

Roles and docs:

- `core/roles/orchestrator.md`, `evaluator.md`, `skeptic.md`, `auditor.md` — one stack section each (orchestrator also two inputs).
- `docs/ticket-stacks.md` (new), `docs/config-reference.md`, `adapters/codex/prompt.md`, `skills/concertino-fleet-driver/SKILL.md`.

Tests:

- `test/scripts/lib/stack-gh-stub.js`, `lib/stack-world.sh` (new) — gh stub with a real stacked squash, scratch world.
- `test/scripts/stack.test.sh` (new) — stack.sh, the cleanup cases and the setup-worktree cases.
- `test/scripts/merge-stack.test.sh` (new) — readiness, merge, single-ticket refusals.
- Cases appended to `check-gate-verdicts.test.sh`, `check-agent-merge-permission.test.sh`,
  `agent-merge-permission-render.test.sh`, `test/ci-rollup.test.js`, `test/config.test.js`.
- `package.json` — the two new suites in the chain.
- `check-merge-readiness.test.sh`, `merge-pr.test.sh`, `check-pr-mergeable.test.sh` — only the lists of
  lib files their "deployed copy" cases `cp` gained the new names. No assertion was edited.

## Security review (executor run 2)

- `core/scripts/check-gate-verdicts.sh` — refuses a two-parent commit in a stack; paths read NUL separated, no renames, passed literally (both modes).
- `core/scripts/check-gate-chain-change.sh` — NUL separated names, no renames, a failed diff is an error.
- `core/scripts/lib/stack.cjs`, `assert-phase.sh`, `stack.sh` — three answers to "which stack holds it"; `complete` must be true for a stack's landing.
- `core/scripts/lib/stack-common.sh`, `check-stack-readiness.sh`, `merge-stack.sh` — every PR's state and reviews, twice; audited commit's own tree; "may have merged" on a lost answer.
- `core/scripts/lib/stack-run.sh`, `merge-pr.sh`, `check-merge-readiness.sh`, `check-pr-mergeable.sh` — an unreadable stack log refuses.
- `core/scripts/lib/ci-rollup.cjs` — a skipped-only run supersedes nothing, and keeps a bad end of its own.
- `core/scripts/merge-stack.sh` — the base check is the last thing before the request.
- `test/ci-rollup.test.js` — the superseded-run rule as a 36-case table, replacing two single examples.
- `core/roles/auditor.md`, `orchestrator.md`; `docs/ticket-stacks.md`; design.md (D5, D7, D8, D9, findings, the condition table); both spec deltas.
- `test/scripts/stack-review.test.sh` (new, in the `npm test` chain); cases appended to `check-gate-verdicts.test.sh`, `check-gate-chain-change.test.sh`, `test/ci-rollup.test.js`; two stub controls.

## After CON-264 landed (executor run 3)

- `package.json` — the merge conflict: the union of both suite lists.
- `core/roles/evaluator.md`, `skeptic.md`, `auditor.md`, `orchestrator.md` — the stack paragraphs point to CON-264's rule for gate runs and spot checks.
- `core/scripts/lib/protected-paths.sh` — a failed `jq` read refuses (single and stack path).
- `docs/ticket-stacks.md`, design.md (D7, condition table).
- `test/scripts/stack-review.test.sh` (gate reuse on a stack run; jq), `check-merge-readiness.test.sh` (jq, appended).

## First evaluation (executor run 4)

- `core/scripts/stack.sh` — work branch created at the top before setup; modules noted at build, refreshed at rebuild; a stopped rebuild restores the worktree.
- `core/scripts/setup-worktree.sh` — `CONCERTINO_STRICT_MODULES=true` (set by `stack.sh build` only) makes a failed `npm ci` fail setup.
- `core/roles/auditor.md`, `orchestrator.md` — the auditor gets the review directory; where a fix's title and body come from.
- `docs/ticket-stacks.md`, design.md (D2, D9, condition table), spec delta.
- `test/scripts/stack.test.sh` (modules), `stack-review.test.sh` (role text), stub header.

## First final review (executor run 5)

- `core/scripts/stack.sh` — every PR read again before each destructive step of `rebuild` and `close`; PRs missing from the record found by branch; a landed ticket needs a new offer; `stack.md` shows a member's own refused final gate.
- `core/scripts/check-gate-verdicts.sh`, `lib/gate-verdicts.cjs`, `lib/stack.cjs` — an offer on code that the ticket's own final gate refused is refused.
- `core/scripts/lib/stack-common.sh`, `merge-stack.sh`, `check-stack-readiness.sh` — the offers check is shared and runs again before the request; a better message off the built top.
- `core/roles/skeptic.md`, `docs/ticket-stacks.md`, design.md, spec delta, the stub.
- `test/scripts/stack-review.test.sh` — the cases.

## Security findings 9 and 10

- `core/scripts/check-gate-verdicts.sh`, `lib/gate-verdicts.cjs`, `lib/stack.cjs` — a final CONFIRM without a valid report refuses the offer.
- `core/scripts/lib/stack-common.sh` (`stack_branch_prs`), `stack.sh` — PRs found by owner and branch, forks never taken, one candidate at the recorded commit.
- `test/scripts/lib/stack-gh-stub.js`, `test/scripts/stack-review.test.sh` — the cases.

## Third final review (executor run 8, tests and docs only)

- `test/scripts/stack-review.test.sh` — a dirty stack worktree (V1-V10), a verdict without a time (V11, V12), three rare cases the docs describe (V13-V15), the role sentence (D16).
- `core/roles/orchestrator.md` — a fault is never fixed in the stack's worktree.
- `docs/ticket-stacks.md`, design.md, spec delta, tasks.md — the check, what to do when it refuses, the rare cases.
- The two checks themselves (`core/scripts/stack.sh`, `check-stack-readiness.sh` and their copies) are commit 56858bc, not made by this run.

## Fourth final review (executor run 9, tests, role text and docs only)

- `test/scripts/stack-review.test.sh` — a reservation outlives a fix (U1-U13), role cases D17-D20; one control now says `released`.
- `test/scripts/merge-stack.test.sh` — one control now says `released`.
- `core/roles/orchestrator.md` — what a later offer passes; a closed stack's worktree.
- design.md, spec delta, `docs/ticket-stacks.md`, tasks.md.
- The check itself (`core/scripts/stack.sh` and its copy) is commit ff74da0, not made by this run.

## Sixth evaluation (executor run 10, tests, role text and docs only)

- `test/scripts/stack-review.test.sh` — a restarted run (A1-A5), a person's hold (H1-H18), refusals passed on (N1-N9), role cases D21-D28.
- `test/scripts/check-merge-readiness.test.sh` — a reserved ticket on the single path (R1-R6).
- `test/scripts/lib/stack-gh-stub.js` — controls `close-fails` and `drop-field`.
- `core/roles/orchestrator.md`, `auditor.md`, `skeptic.md`; design.md, spec delta, `docs/ticket-stacks.md`, tasks.md.
- The script change itself (`stack.sh`, `lib/stack.cjs`, `check-merge-readiness.sh` and their copies) is commit bb5ca3d, not made by this run.

## After the seventh evaluation (executor run 11)

- `core/roles/orchestrator.md`, `test/scripts/stack-review.test.sh` (D29) — a ticket that a stack refused takes the report into its own delivery.

## Executor run 12

- `skills/concertino-fleet-driver/SKILL.md`, `docs/ticket-stacks.md` — what `concertino queue` shows for a ticket that waits for its stack.

## Fifth final review and the CON-324 merge (executor run 13)

- `test/scripts/stack-review.test.sh` — a closed PR after a part merge (H11, H12, H19-H21), role cases D30-D34.
- `core/roles/` (all four) — `STACK-<n>` is not a ticket in the ticket provider.
- `docs/ticket-stacks.md`, design.md, spec delta, tasks.md.
- The script change (`core/scripts/stack.sh` and its copy) is commit 9ee7e49, not made by this run.

## One rule for every stack (executor run 14, tests, role text and docs only)

- `test/scripts/stack-rule.test.sh` (new, added to the `npm test` chain in `package.json`); `test/scripts/stack-review.test.sh` — role cases D35-D40.
- `core/roles/orchestrator.md`, `docs/ticket-stacks.md`, design.md (D16), spec deltas (with a new one for `cleanup-branch-deletion`), tasks.md.
- The script change itself (`check-merge-readiness.sh`, `cleanup.sh`, `stack.sh`, `lib/stack.cjs`, `lib/gate-verdicts.cjs` and their copies) is commit 6376a1a, not made by this run.

## Ninth evaluation and the CON-335 merge (executor run 15, tests, role text and docs only)

- `test/scripts/stack-rule.test.sh` — the three untested conditions (g1-g4), a form-hook record (h1-h4).
- `core/roles/orchestrator.md`, `test/scripts/stack-review.test.sh` (D41, D42), `docs/ticket-stacks.md`, design.md, spec delta, tasks.md.

## Guards shown to fail when removed

Each in a scratch copy of core/scripts, changed with `git apply`, run through
`CONCERTINO_TEST_SCRIPTS_DIR`.

| Guard removed | Went red |
| --- | --- |
| Head comparison with GitHub (both lines of `stack_compare_github`) | G9: a lower head moved back after the readiness check |
| Comparison after the merge (parent and tree lines) | M2.2: RACED names the commit |
| Reserved member (`check-stack-readiness.sh`) | R1: reserved after the build |
| Protected path per member (replaced by the whole diff) | H1: hidden by an upper member |
| Superseded runs (`dropSuperseded`) | C5, C6 |
| `### Ticket` check | V2 |
| Stack id in the single path (merge-pr.sh and check-merge-readiness.sh together) | P1, P2 |

Removing only one line of a pair stayed green, because a second check catches
the same case: stack head / PR head / the CI judge's head; parent / tree;
merge-pr.sh / check-merge-readiness.sh.

## Every path of this change

Checked one by one against the plan before the squash; the planning folder is not listed.

- `adapters/codex/prompt.md`
- `config/concertino.schema.json`
- `core/roles/auditor.md`
- `core/roles/evaluator.md`
- `core/roles/orchestrator.md`
- `core/roles/skeptic.md`
- `core/scripts/README.md`
- `core/scripts/assert-phase.sh`
- `core/scripts/check-agent-merge-permission.sh`
- `core/scripts/check-gate-chain-change.sh`
- `core/scripts/check-gate-verdicts.sh`
- `core/scripts/check-merge-readiness.sh`
- `core/scripts/check-pr-mergeable.sh`
- `core/scripts/check-stack-readiness.sh`
- `core/scripts/cleanup.sh`
- `core/scripts/lib/ci-gate.sh`
- `core/scripts/lib/ci-rollup.cjs`
- `core/scripts/lib/gate-verdicts.cjs`
- `core/scripts/lib/merge-settings.cjs`
- `core/scripts/lib/protected-paths.sh`
- `core/scripts/lib/stack-common.sh`
- `core/scripts/lib/stack-run.sh`
- `core/scripts/lib/stack.cjs`
- `core/scripts/merge-pr.sh`
- `core/scripts/merge-stack.sh`
- `core/scripts/setup-worktree.sh`
- `core/scripts/stack.sh`
- `docs/config-reference.md`
- `docs/ticket-stacks.md`
- `lib/cli/claude-settings.js`
- `lib/cli/doctor.js`
- `lib/cli/render.js`
- `lib/config.js`
- `package.json`
- `scripts/concertino/README.md`
- `scripts/concertino/assert-phase.sh`
- `scripts/concertino/check-agent-merge-permission.sh`
- `scripts/concertino/check-gate-chain-change.sh`
- `scripts/concertino/check-gate-verdicts.sh`
- `scripts/concertino/check-merge-readiness.sh`
- `scripts/concertino/check-pr-mergeable.sh`
- `scripts/concertino/check-stack-readiness.sh`
- `scripts/concertino/cleanup.sh`
- `scripts/concertino/lib/ci-gate.sh`
- `scripts/concertino/lib/ci-rollup.cjs`
- `scripts/concertino/lib/gate-verdicts.cjs`
- `scripts/concertino/lib/merge-settings.cjs`
- `scripts/concertino/lib/protected-paths.sh`
- `scripts/concertino/lib/stack-common.sh`
- `scripts/concertino/lib/stack-run.sh`
- `scripts/concertino/lib/stack.cjs`
- `scripts/concertino/merge-pr.sh`
- `scripts/concertino/merge-stack.sh`
- `scripts/concertino/setup-worktree.sh`
- `scripts/concertino/stack.sh`
- `skills/concertino-fleet-driver/SKILL.md`
- `test/ci-rollup.test.js`
- `test/config.test.js`
- `test/scripts/agent-merge-permission-render.test.sh`
- `test/scripts/check-agent-merge-permission.test.sh`
- `test/scripts/check-gate-chain-change.test.sh`
- `test/scripts/check-gate-verdicts.test.sh`
- `test/scripts/check-merge-readiness.test.sh`
- `test/scripts/check-pr-mergeable.test.sh`
- `test/scripts/lib/stack-gh-stub.js`
- `test/scripts/lib/stack-world.sh`
- `test/scripts/merge-pr.test.sh`
- `test/scripts/merge-stack.test.sh`
- `test/scripts/stack-review.test.sh`
- `test/scripts/stack-rule.test.sh`
- `test/scripts/stack.test.sh`
