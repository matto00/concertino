## Skeptic Report — design gate (round 1, skeptic-design-1.md)

Reviewed at HEAD b613176542e36546df2b6b15f6f9a28048183924 (the change directory is untracked planning artifacts only).
No prior skeptic reports existed (`next-report-number.sh` returned 1).

### What I verified (with evidence)
- Root cause, by probe: `node -e` calling `metricsFor()` with raised, answered(chat), timeout for one `escalation_id`
  returned `timedOut: true, decision: null, resolvedAt: 3, resolutionChannel: null`.
- `lib/ui/screens/fleet/metrics.js` `buildEscalationHistory`: the timeout branch is unconditional; the answered branch
  already overrides a timeout. The proposed guard `target.resolved && !target.timedOut` is true only after an answer,
  so it skips exactly the answered-then-timeout case. Timeout-only and timeout-then-answered are unaffected, and no
  entry field is added.
- Id-less fallback: an answer sets `open = null`, so a later id-less timeout cannot reach the answered entry, as design.md says.
- Other readers: `git grep` over lib/ finds `timedOut` history computed only here. `reducer.js` clears the live
  escalation for both kinds; `lib/ui/escalations.js` closes on answered only. Neither needs a change.
- AC1: task 1.1 and 2.1 plus the existing timeout-then-answered test (`test/fleet.test.js` ~892). AC2: task 1.1 records
  the failure before the fix. AC3: existing test at `test/fleet.test.js` ~908, re-run by task 3.1.
- Spec delta: `openspec validate escalation-answered-beats-timeout --strict` reports valid. Compared with the living spec,
  the MODIFIED requirement keeps every existing scenario, widens the precedence sentence to either order and adds one scenario.
- No placeholders, contradictions or scope beyond the ticket. The false comment in metrics.js is covered by task 2.1.

Load at check time 0.74-0.79, available memory 48 GB. No test suites run at this gate.

### Verdict: CONFIRM

### Non-blocking notes
- None.
