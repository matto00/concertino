## Why

Plans are refused repeatedly over one or two small points, and each time the owner is asked. The owner chose that after a second refusal, small named fixes go into the plan and the code review checks them.

## What Changes

- A design-gate refusal can name a fix on a finding (`fix=`). A finding without one is not small; a `security` finding cannot carry one.
- From the second refusal of a plan, a refusal whose blocking findings all carry a fix passes the design gate (`carried`), decided by the verdict emitter and recorded on the verdict event.
- The code review answers each carried fix on its verdict (`fixcheck=`); a PASS needs every one checked with a test.
- The gate check (before the PR and before every merge) passes the evaluator gate only when every carried fix is recorded as checked.
- A command prints the fixes, for the code review and for the pull request body.

## Capabilities

### New Capabilities
- `small-plan-fixes`: small named plan fixes that go on to building without another plan review, and how the code review and merge check account for them.

### Modified Capabilities
- `gate-verdict-assertion`: the design gate also passes on a carried refusal; the evaluator gate also requires the carried fixes to be checked, also against an owner answer.
- `verdict-worktree-state`: a carried refusal counts only as a clean review with its own report, and its report is never used again.
- `next-action`: while a carried fix is not recorded as checked, a spent evaluator budget offers only `extend-evaluator-gate,halt`.
- `driver-rulings`: the driver cannot answer that two-option question, so the extra round waits for the owner.
- `agent-merge`: the gates condition accepts a carried design refusal and requires the carried fixes to be checked.

## Impact

`core/scripts/lib/{plan-fixes (new),verdict-findings,verdict-repeats,gate-verdicts}.cjs`, `core/scripts/{emit-event,check-gate-verdicts}.sh`, `lib/next/{decide,facts}.js`, the orchestrator, skeptic, evaluator and auditor role texts, their rendered copies, and tests. No new dependency. No change to how the evaluator or final review can refuse.
