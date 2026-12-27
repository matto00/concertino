# CON-264: Reuse gate evidence keyed by tree hash instead of re-running every gate in every role

## Description


## Problem

The same verification gates run three or four times per delivery. The executor runs them, the evaluator re-runs them, the skeptic re-runs them for the changed areas, and the auditor can trigger more. When nothing has changed between runs, each repeat costs CPU time on the machine and tokens for the agent reading identical output. On a fleet, this also adds to the resource pressure described in <issue id="b4166a50-0fab-47b8-ab58-3dc4a42d7bc9" label="CON-242" href="https://linear.app/helioapp/issue/CON-242/fleet-resource-discipline-lane-brief-guidance-nice-caps-and-a-cross" />.

## Proposal

Make gate evidence content-addressed:

* When a gate runs, `persist-evidence.sh` records the result keyed by worktree tree hash plus the exact gate command.
* A later role checks whether evidence exists for the current tree hash and command.
  * Match: verify the hash and reuse the recorded result.
  * Mismatch or missing: run the gate.
* Cold reviewers (skeptic, auditor) also re-run a random sample of gates as a spot-check, so a corrupted or forged record is still caught.
* The `slow` speed keeps full independent re-runs, as it does today.

This preserves the "ground truth, not narrative" principle: the evidence is produced by a script and bound to an exact tree, not taken from another agent's claim.

## Acceptance criteria

* Gate evidence records include tree hash, command, exit code, and output location.
* Evaluator and skeptic reuse matching evidence and re-run on any mismatch.
* Cold reviewers spot-check at least one gate per review.
* `slow` speed behavior is unchanged.
* The number of gate executions per run is reported, with a before/after comparison on a real run.

## Risks

* This slightly weakens independent verification. The spot-check and the `slow` preset are the mitigations. Gates with non-deterministic or environment-dependent results (flaky tests, network) may need an opt-out flag per gate.

>>> Agent notes

* Relevant files: `core/scripts/persist-evidence.sh`, `core/roles/evaluator.md` (gate re-run section), `core/roles/skeptic.md` (verification section), `core/roles/auditor.md`.
* <issue id="0c0a2bff-fc29-4f45-b238-cd2aea57ff70" label="CON-166" href="https://linear.app/helioapp/issue/CON-166/a-commit-landing-after-the-evaluators-pass-is-never-reviewed-no" /> binds verdicts to a SHA; the tree-hash key should be consistent with that work.
* Use `git write-tree` on a clean index or `git rev-parse HEAD^{tree}` plus a dirty-check, so uncommitted changes never match a clean record.

>>>

## The owner's words, 2026-12-27
"Let's also make sure we aren't rerunning test suites locally. There should be a concertino ticket if it's not already implemented, stamp gates with commit hashes"

## Driver's requirements (2026-12-27; each checked by the design, not taken as fact)

- Key on the code, not the commit: exact command, folder and gate id included. Uncommitted or untracked files mean no key. Folders holding review reports are left out, and the project can configure which.
- Say what the key includes and leaves out, and why. A gate can opt out.
- Only a pass is reused. A pass after a failure on the same key is recorded as such and not reused.
- A partial (shard) run never counts as the whole suite.
- Consider a hand-written record, a missing or altered log, and two lanes with the same tree. Records live in the main checkout.
- Each cold reviewer re-runs at least one gate chosen by the script, preferring cheap ones. `slow` stays as it is.
- `check-merge-readiness.sh` is not weakened: reuse concerns gates, not reviews.
- Report per run: how often each gate ran, how often a result was reused, the time saved.
- New role texts work with the scripts rendered in the same sync.
- Out of scope: CON-214, CON-323, HEL-2062, HEL-2294 (keep the key usable for the last two).
