# Changed files

- `core/scripts/lib/ci-rollup.cjs` — `dropSuperseded` judges a run's own end (design D1 to D5); comment rewritten
- `core/scripts/check-stack-readiness.sh` — header comment, step 4
- `core/scripts/lib/ci-gate.sh` — header comment on the stack arguments
- `scripts/concertino/lib/ci-rollup.cjs` — rendered copy
- `scripts/concertino/check-stack-readiness.sh` — rendered copy
- `scripts/concertino/lib/ci-gate.sh` — rendered copy
- `test/ci-rollup.test.js` — tests for the added requirement and the skipped-plus-successful case
- `test/scripts/merge-stack.test.sh` — case C13, a failed run with a green visible check is refused end to end
- `docs/ticket-stacks.md` — the rule for a run's own end and how to get out of a refusal

## Root cause

- Root cause: `dropSuperseded` in `core/scripts/lib/ci-rollup.cjs` added a completed run only when it had no check that ran, so a failed run with green checks was never judged.
- Probe: the new tests run against the module at the base commit, in a scratch copy.
- Probe output: 66 passed, 10 failed, among them "a run that ended badly with only green checks fails and names the workflow". With the change, 76 passed.
