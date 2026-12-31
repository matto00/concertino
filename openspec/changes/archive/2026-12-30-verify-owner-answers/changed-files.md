# Changed files

- `bin/concertino` — the `verify` command
- `core/roles/auditor.md` — only the owner's verified answer clears a gate
- `core/roles/orchestrator.md` — gate questions, `verify` outcomes, the evaluator option
- `core/roles/skeptic.md` — a log line does not say the owner answered
- `core/scripts/README.md` — what clears a refused gate
- `core/scripts/check-gate-verdicts.sh` — evaluator override, both commits compared, offer modes
- `core/scripts/lib/answer-policy.json` — moved from `lib/ask/policy.json`, adds `proceed-past-evaluation`
- `core/scripts/lib/answer-verify.cjs` — new: the one verifier
- `core/scripts/lib/gate-verdicts.cjs` — overrides from `verify` only
- `core/scripts/lib/stack.cjs` — passes the run to `judge`
- `docs/driver-rulings.md` — policy location and evaluator rule
- `docs/form-answers.md` — verification, the switch, ways out, live check
- `lib/ask/common.js` — id shapes from the verifier
- `lib/ask/policy.json` — removed (moved)
- `lib/ask/record.js` — policy location; a link at the record's name is not "already recorded"
- `lib/ask/register.js` — question code, commit per part, refusal over a mismatch
- `lib/ask/rule.js` — policy location, evaluator option never the driver's
- `lib/cli/ask-doctor.js` — sample check and version warning
- `lib/cli/completion.js` — `verify`
- `lib/cli/help.js` — `verify`
- `lib/cli/verify.js` — new
- `openspec/specs/form-answer-record/spec.md` — Purpose reworded
- `scripts/concertino/README.md` — rendered
- `scripts/concertino/check-gate-verdicts.sh` — rendered
- `scripts/concertino/lib/answer-policy.json` — rendered
- `scripts/concertino/lib/answer-verify.cjs` — rendered
- `scripts/concertino/lib/gate-verdicts.cjs` — rendered
- `scripts/concertino/lib/stack.cjs` — rendered
- `test/answer-gates.test.js` — new: what clears a gate
- `test/answer-verify.test.js` — new: `verify`
- `test/ask-doctor.test.js` — sample check and version warning
- `test/ask-record-paths.test.js` — dangling link
- `test/ask-record-readers.test.js` — a log answer no longer clears a gate
- `test/ask-record.test.js` — no second ask over an unverifiable record
- `test/ask.test.js` — new code and registration shape
- `test/rule.test.js` — verified owner answers as controls, evaluator options
- `test/scripts/check-gate-verdicts.test.sh` — verified answers
- `test/scripts/check-merge-readiness.test.sh` — verified answers
- `test/scripts/check-pr-mergeable.test.sh` — new lib files in the deploy copy
- `test/scripts/lib/gate-run.sh` — `gv_verified`
- `test/scripts/lib/stack-world.sh` — `owner`
- `test/scripts/merge-pr.test.sh` — new lib files in the deploy copy
- `test/scripts/stack-review-landing.test.sh` — verified answers
- `test/scripts/stack-review-races.test.sh` — verified answers, member evaluator override
- `test/scripts/stack-review-reservations.test.sh` — verified answers
- `test/scripts/stack-rule.test.sh` — verified answers, another-commit cases
- `test/scripts/stack.test.sh` — rebuilt stack, evaluator override at offer
- `test/support/form-answers.js` — renders the new lib files
- `test/support/verified-answer.js` — new: builds a verified answer
- `test/verdict-repeats.test.js` — the retried verdict with a verified answer

After merging CON-331 (`concertino next`):

- `core/scripts/lib/gate-verdicts.cjs` — `ownerAnswer` is shared with `next`
- `scripts/concertino/lib/gate-verdicts.cjs` — rendered
- `lib/next/answers.js` — reads the log only; a passing answer is the gate module's
- `lib/next/facts.js` — owner answers reach the gate statuses; overrides are compared with HEAD, gate by gate
- `lib/next/decide.js` — evaluator override, the evaluator option, stale overrides, the split
- `lib/next/replay.js` — old logs' answers are inferred as verified
- `core/scripts/check-gate-verdicts.sh` — the `covers` argument
- `core/scripts/README.md` — the `covers` argument
- `scripts/concertino/check-gate-verdicts.sh` — rendered
- `scripts/concertino/README.md` — rendered
- `docs/next-replay.md` — the new inference
- `docs/form-answers.md` — `next`, dismissed forms, the live check as a re-check
- `openspec/specs/next-action/spec.md` — only a verified owner answer passes a refused review
- `test/next-owner.test.js` — new: what `next` does with the owner's answer
- `test/next-decide.test.js` — verified answers in the made-up state, evaluator options
- `test/next-sweep.test.js` — verified answers in the model

Root cause notes: the dangling-link case failed in the hook's record writer. Probe: the new test in
`test/ask-record-paths.test.js` run against the old condition reported `not ok` (17 passed, 1 failed); with the fix it
passes.
