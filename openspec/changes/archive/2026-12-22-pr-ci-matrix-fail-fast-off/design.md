## Context

`.github/workflows/pr-ci.yml` has one job, `test`, over `node-version: [16, 22]`, with no `fail-fast` key, so GitHub's default (`true`) applies.

## Goals / Non-Goals

**Goals:** each matrix leg reports its own pass or fail.

**Non-Goals:** the teardown assertions (fixed by CON-200 and CON-189), branch protection, `publish.yml`, and `check-pr-mergeable.sh`'s handling of cancelled jobs (still needed for consuming repos and for manual cancels).

## Decisions

- Set `fail-fast: false` under `strategy:`, a literal boolean. An expression that keeps fail-fast on for `push` was considered and rejected: the confusion applies to both events, and the cost of a second leg finishing is small.
- No new test. A test that greps the workflow for the line would only restate it. It is verified by parsing the YAML and by the PR's own CI run.

## Risks / Trade-offs

- A failing run uses up to one more job of runner time. Accepted.
- The behaviour under a failing leg is GitHub's documented `fail-fast` semantics; this change does not stage a deliberately failing run to show it.
