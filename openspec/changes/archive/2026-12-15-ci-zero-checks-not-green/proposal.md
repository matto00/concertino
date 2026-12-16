# Proposal: zero CI checks must not read as green

## Why

Both merge gates poll the PR's check list and break out as a pass when nothing is pending and nothing has failed. An empty list satisfies that, and so does output that `jq` cannot parse, because its errors are discarded. Reproduced on `cf5eb13` with a stubbed `gh`: an empty list, non-JSON output, a missing key and a list of only SKIPPED checks each print `PASS` and exit 0. Lanes call this gate seconds after opening a PR, so the empty list is the ordinary case.

## What Changes

- One shared CI gate, `core/scripts/lib/ci-gate.sh` plus `core/scripts/lib/ci-rollup.cjs`, replaces the two copies of the loop in `check-pr-mergeable.sh` and `check-merge-readiness.sh`.
- A pass needs evidence: at least one check with conclusion SUCCESS on the commit being judged, and nothing failed, cancelled or running.
- New optional config block `ci`: `requiredChecks` (names that must each be present and SUCCESS) and `hasChecks` (`false` declares a repo with no CI). Read from the main checkout, so a PR cannot weaken its own gate.
- **Behaviour change:** a repo with no CI stops passing until it sets `ci.hasChecks: false`. The refusal names that setting.
- **Behaviour change:** a PR whose checks were all SKIPPED or NEUTRAL stops passing.
- Cancelled checks are reported apart from failed ones, and a running check is reported with its state.
- A check list that belongs to a different commit than local HEAD is never judged.

## Capabilities

### New Capabilities

- `ci-check-gate`: how the merge gates decide that CI is green, still running, or not proven.

### Modified Capabilities

- `agent-merge`: condition 1 of `check-merge-readiness.sh` uses the shared gate.

## Impact

`core/scripts/`, their tracked copies in `scripts/concertino/`, `lib/config.js`, `config/concertino.schema.json`, `docs/config-reference.md`, `core/roles/orchestrator.md`, `core/roles/auditor.md`, tests, `package.json`. Consuming repos get it on their next `concertino sync`. No new dependency.
