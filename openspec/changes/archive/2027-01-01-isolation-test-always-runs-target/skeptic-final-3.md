## Skeptic Report — final gate (round 3, skeptic-final-3.md)

Reviewed `0a731057fbea20ec19115bfc108dc6826493a977` against base `521e732f15e44e5200ffb49bac525b6774e406b5`.

### What I verified (with evidence)
- Read the ticket in Linear again (new text, and the newest comment recording the accepted limit), `ticket.md`, proposal, design, tasks, spec delta, `changed-files.md`, `evaluation-7.md`, `skeptic-final-1.md` and `skeptic-final-2.md`. `verdict-findings.cjs round` printed `ROUND 3`.
- Since round 2 the code change is the assignment arm (`-*) break` before `*=*)`), one test case, and the spec's sentence naming the undetected failures. The rendered copy differs from core only by its banner line (`diff`). The round-2 change request is done: probes `env -S 9X=1 bash` runs and `env -S -i 9X=1 con289-absent` fails by name.
- Gate `test`: `REUSED` (log `test-1798835378648-1349714.log`: `npm test`, commit `7c799533`, 228 of 228 files, exit status 0, isolation test 131 passed).
- Spot check: `SPOT-CHECK PASS test` (fresh log `test-1798839011282-2266693.log`: 228 of 228 files, 0 failed).
- Probes on the real helper in `mktemp -d` git repos, bash 5.3.20, each with a passing control. A missing and a non-executable `#!` interpreter path fail by name. One ordinary shape passes without starting, below.
- AC "a non-executable `.cjs` is run" and "`.sh`, `.js`, `.mjs` behave as before": met.
- UI: none configured.

### Verdict: REFUTE

### Change Requests
1. [behaviour] An `env` interpreter that is on `PATH` but not executable is recorded as a pass, although the target never starts. `core/scripts/test-gate-in-isolation.sh`, `start_failure`, takes a successful `type -P "$name"` to mean `env` can run the name. Bash's `type -P` also returns a non-executable file when no executable one of that name is on `PATH`.
   - Input: a file `con289-noexec` with mode 644 in a `PATH` directory, and an executable target containing `#!/usr/bin/env con289-noexec\necho ran\n`.
   - Helper: `PASS a`, exit 0. The transcript holds only `env: 'con289-noexec': Permission denied`.
   - Control: the same file named as a direct `#!` path fails with `its interpreter '...' is not an executable file`.
   - Why it blocks: the ticket says a target that could not be started because something needed to start it is missing or not executable is never a pass. This shape is not one of the accepted limit's examples (other `env` options, a quoted word or `PATH=`, an interpreter that starts and then fails). The first line is an ordinary one, and the spec's sentence naming what can still pass does not name it, so the criterion "the spec and the pull request name the start failures that can still be recorded as a pass" is not met either.
   - Fix: add `on_path() { local f; f="$(type -P "$1")" && [ -x "$f" ]; }` and use it in place of the three `type -P ... >/dev/null` tests in `start_failure` (the `arm` test, the `-i` default-`PATH` test and the final test). Where both a non-executable and a later executable file exist, `type -P` already returns the executable one (probed), so working targets are unaffected. Mirror it in `scripts/concertino/test-gate-in-isolation.sh`. Add a `not_run` case in `test/scripts/test-gate-in-isolation.test.sh` with a mode-644 file in a temporary directory prepended to `PATH`. Reword the message and the spec and design phrase "not on `PATH`" to say that no executable of that name is on `PATH`.

### Non-blocking notes
- For the PR description: name the limit as the ticket does, plus "a file bash does not take for binary", as the spec does.
- `ticket.md`'s title is still the old "never passes without running its target"; Linear's title is now "fails when it can tell its target did not run". Use the new one for the PR.
- macOS behaviour is reasoned, not tested.
