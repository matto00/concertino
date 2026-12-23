## Skeptic Report — design gate (round 1, skeptic-design-1.md)

Reviewed at HEAD 9d48f0be5b4ca67a0af49df30a3b175c9e058fc6 (the change directory is untracked; no code diff yet). No prior design-gate reports exist in the change directory.

### What I verified (with evidence)
- Spawn-cwd guard: `assert-cwd.sh` printed `READY ... branch=task/verification-law-controls-consumers/CON-218`.
- Read ticket.md, proposal.md, design.md, tasks.md, the spec delta, the law, and `docs/verification-vacuity-2026-09.md` sections A to G.
- Coverage statement (design decision 4) against section D: R1/R2 catch #2,3,4,6,9,10; R3 is derived for #1,5,9; R4 for #13; #7, 8, 11, 12, 14 are uncovered or misapplication. The design's family list matches and does not claim more than the source. Premise corrections (R1/R2 absent from all laws) agree with a grep of `core/roles` and `core/laws`, which finds no R1/R2 text.
- `ls -la bin` in the worktree shows only `bin/concertino`; `package.json` declares `"concertino": "bin/concertino"`. There is no `bin/concertino.js`.
- `ls concertino.config.json` in the worktree: no such file. `.gitignore:5` ignores it; it exists only in the main checkout. `lib/config.js` `loadConfig` exits 1 with "no config at ..." when it is missing.
- `core/roles/evaluator.md:145` carries "Tests meaningful ... tests would catch a real regression".

### Verdict: REFUTE

The rule set and coverage statement are sound. Three points need revision before execution.

### Change Requests
1. **Task 3.1 and design decision 7 cannot run as written.** `node bin/concertino.js sync` names a file that does not exist (it is `bin/concertino`), and the worktree has no `concertino.config.json`, so sync also exits 1 without a config. State the real invocation, for example `node bin/concertino sync --config /home/matt/Development/concertino/concertino.config.json` run from the worktree (read-only use of the main checkout's config), and keep the existing "verify exit 0 and no unintended tracked change" acceptance.
2. **Spec and design disagree on when the rules apply, and the law text depends on it.**
   - spec.md requirement 1 says R3 applies "before an empty **or passing** result is used". Design decision 5 says R3 applies "whenever an empty **or zero** result is used". Under the spec, every green gate run needs a positive control, which decision 5 says it must not. Under the design, a passing result from a broken harness (the pipe case, which decision 4 lists as R3's coverage) may need none.
   - Decision 5 gives an applicability condition for R1 and R3 only. R2 and R4 have none beyond the general first sentence.
   - The spec states R1 to R4 unconditionally and has no proportion requirement or scenario, so an implementation that follows decision 5 reads as diverging from the spec.
   Choose one wording for R3's trigger that keeps the coverage decision 4 claims, state in design when each of R1 to R4 applies, and put the same scoping in the spec requirement.
3. **AC3 pointer misses the clearest existing R1-style requirement.** AC3 asks for references where roles already make R1/R2-style demands. `core/roles/evaluator.md:145` ("Tests meaningful ... would catch a real regression") is one, and design decision 6 lists only the evaluator's gate re-run and "verdict requires fresh evidence" places. Add it to decision 6 / task 2.1, or state why it is excluded. `git grep -n "R1-R4" -- core/roles` listing four files will not detect the omission.

### Non-blocking notes
- R4 as "name the consumer" can be met by naming someone who ignores the result. The law text should require that the consumer actually acts on it (the spec scenario and the ticket sentence both say so).
- R2 is stronger if the count is compared with an expected number, not only printed.
- The law frontmatter `applies_to` and the laws README row omit the auditor, which does read this law. Pre-existing.
- `test/scripts/lib/selftest-assert.js` checks rendered files for unrendered tokens and allows only `<base>` in this law; avoid new `{{...}}` or angle-bracket placeholders in the added text.
