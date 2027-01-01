## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed `1b682331404850a0c6de48fef62f033062324a64` against base `521e732f15e44e5200ffb49bac525b6774e406b5`.

### What I verified (with evidence)
- Read the ticket in Linear (with the owner's comment), `ticket.md`, design, proposal, tasks, spec delta, both design reports and `evaluation-5.md`.
- Read the full diff of the three code and test files. The rendered copy differs from core only by its banner line (`diff`). The hook-shaped launch (`GIT_DIR`, `GIT_INDEX_FILE`, `GIT_WORK_TREE` unset, cwd) is unchanged.
- Gate `test`: `REUSED`. Log `test-1798810539884-913700.log`: `npm test`, 228 of 228 files passed, exit status 0, `test-gate-in-isolation.sh: 127 passed, 0 failed`. No code or test file changed since its commit `9fb3f306`.
- Spot check: `SPOT-CHECK PASS test` (fresh run `test-1798814320694-3169544.log`: 228 of 228, isolation test 127 passed).
- Probes in `mktemp -d` git repos with the worktree's helper, GNU coreutils 9.12 `env`, each with a passing control (the control ran and printed its output).
- AC "a non-executable `.cjs` is run": met (`target_arm` picks `node`; test case "non-executable .cjs").
- AC "`.sh`, `.js`, `.mjs` behave as before": same launch arms; their cases pass. An unreadable one now fails, which AC 2 asks for.
- Owner comment "the executable `.cjs` case already works and needs no change": **broken** for one shape, below.
- UI: none configured.

### Verdict: REFUTE

### Change Requests
1. [behaviour] A target that runs is now reported "could not be run" and is never run. `core/scripts/test-gate-in-isolation.sh`, `start_failure`, `env -S` branch: words are split on space and tab only, but GNU `env -S` also treats CR (and `\v`, `\f`) as separators. So a CRLF file whose `env -S` name is the last word is looked up as `node\r`.
   - Input: executable `a.cjs` containing `#!/usr/bin/env -S node\r\nconsole.log("ran-crlf");\r\n`.
   - Run directly, as the helper did before this change: prints `ran-crlf`, exit 0.
   - Helper now: `FAIL target script 'a.cjs' could not be run: env cannot find 'node^M' on PATH`.
   - design.md decision 2 ("a CR stays part of the name and fails, as it does when the kernel runs it") is false for the `-S` form, and the spec says the failure applies to a name "that is not on `PATH`", while `node` is on it.
   Fix: in the `-S` branch only, treat CR, `\v` and `\f` as word separators, for example `words="${words//[$'\r\v\f']/ }"` after `local words=...` (keep the CR-in-name failure for the plain `env node\r` and interpreter-path forms, which really do not start). Mirror it in the rendered copy. Add a `runs` case for `#!/usr/bin/env -S node\r\n` on a `.cjs` (skip on macOS if its `env` differs), and correct the sentence in design.md decision 2.

### Non-blocking notes
- For the owner, and for the PR description: the ticket's "never a pass" is not met for every shape. Probed: `#!/usr/bin/env -S -u FOO con289-missing` and `#!/usr/bin/env -S -i -- con289-missing` both give `PASS` with only env's "No such file or directory" in the transcript. This is the limit that design, proposal and spec state, and design review round 1 asked for it to be stated rather than closed, so I do not raise it as a change request. It has not been accepted by the owner as far as I have seen.
