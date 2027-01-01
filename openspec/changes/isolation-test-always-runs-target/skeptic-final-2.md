## Skeptic Report — final gate (round 2, skeptic-final-2.md)

Reviewed `97c27dc8a36b9fcaf1901da9e7ea278a3d83212a` against base `521e732f15e44e5200ffb49bac525b6774e406b5`.

### What I verified (with evidence)
- Read the ticket in Linear (with the owner's comment), `ticket.md`, design, proposal, tasks, spec delta, both design reports, `skeptic-final-1.md` and `evaluation-6.md`. `verdict-findings.cjs round` printed `ROUND 2`.
- Since round 1 the code change is one line (CR, `\v`, `\f` separate words after `env -S`), one test case and one design sentence. The rendered copy differs from core only by its banner line.
- Gate `test`: `REUSED` (log `test-1798832565763-363493.log`: `npm test`, commit `97c27dc8`, 228 of 228 files, exit status 0, isolation test 129 passed).
- Spot check: `SPOT-CHECK PASS test` (fresh log `test-1798834492998-3677026.log`: 228 of 228, isolation test 129 passed, 0 failed).
- Probes on the real helper in `mktemp -d` git repos, each also run directly:
  - CRLF `env -S node`, CRLF `env -S node --no-warnings`, CRLF `env -S -i bash`, vertical tab between an assignment and `bash`: all run and PASS. The round-1 change request is resolved.
  - `env -S -i FOO=1 bash` (control) and `env -S 9X=1 bash`: run and PASS.
  - `env -S -i 9X=1 bash`: fails, see below.
- AC "a non-executable `.cjs` is run" and "`.sh`, `.js`, `.mjs` behave as before": met (test cases pass).
- UI: none configured.

### Verdict: REFUTE

### Change Requests
1. [behaviour] A working target is reported "could not be run" and is never run. In `core/scripts/test-gate-in-isolation.sh`, `start_failure`, the `env -S` loop skips an assignment only when it matches `[A-Za-z_]*=*`. `env` takes any word with `=` as an assignment. After `-i`, the `ignore_env` branch then looks the assignment up as a command name.
   - Input: executable `a` containing `#!/usr/bin/env -S -i 9X=1 bash\necho ran\n`.
   - Run directly: prints `ran`.
   - Helper: `FAIL target script 'a' could not be run: env cannot find '9X=1' on the default PATH`.
   - This also makes two sentences false: design.md decision 2 ("A name that starts with `-` or contains `=` is not checked") and the spec delta ("names starting with `-` or containing `=` are not checked").
   - Severity, stated plainly: the input is very unlikely in a real commit check (a variable name that starts with a digit or punctuation, together with `-S -i`). It blocks because it is confirmed wrong behaviour, and the fix is one line.
   - Fix: replace the arm `[A-Za-z_]*=*) words="${words#"$name"}" ;;` with two arms, `-*) break ;;` and `*=*) words="${words#"$name"}" ;;` (after the `-i` arm). Mirror it in `scripts/concertino/test-gate-in-isolation.sh`. Add a `runs` case for `#!/usr/bin/env -S -i 9X=1 bash` in `test/scripts/test-gate-in-isolation.test.sh`. The design and spec sentences then hold as written.

### Non-blocking notes
- For the owner, and for the PR description: the ticket's "never a pass" is not met for every shape. Probed again: `#!/usr/bin/env -S -u FOO con289-missing` gives `PASS` with only env's "No such file or directory" in the transcript. Design, proposal and spec state this limit, and design review round 1 asked for it to be stated rather than closed, so I do not raise it as a change request. I found no owner answer that accepts it (the two answered escalations are about other things).
- macOS behaviour is reasoned, not tested.
