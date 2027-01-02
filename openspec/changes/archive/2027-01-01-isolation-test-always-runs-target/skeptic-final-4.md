## Skeptic Report — final gate (round 4, skeptic-final-4.md)

Reviewed `bc6f62878fb809101c3e9c4667d3c28d0c9a72f7` against base `521e732f15e44e5200ffb49bac525b6774e406b5`.

### What I verified (with evidence)
- Read the ticket and all its comments again from Linear, `ticket.md` (it matches), proposal, design, tasks, spec delta, `changed-files.md`, `evaluation-9.md` and `skeptic-final-3.md`. `verdict-findings.cjs round` printed `ROUND 4`.
- `concertino verify` exits 0 with status `owner` for `CON-289-1798839393150-f910ad` (last round, limit settled) and `CON-289-1798842083138-6a590c` (unreadable target accepted).
- The rendered copy differs from core only by its banner line (`diff`).
- Gate `test`: `REUSED`, log `test-1798841969705-2789126.log`: 228 of 228 files, exit status 0, isolation test 135 passed. No code or test file differs from that commit.
- Spot check: `SPOT-CHECK PASS test` (fresh log `test-1798844425262-281025.log`: 228 of 228 files, 0 failed, isolation test 135 passed).
- Probes on the real helper in `mktemp -d` git repos. The round-3 case is fixed: a non-executable `env` name fails by name in the plain, `-S` and `-S -i` forms, and an executable file later on `PATH` still runs. Missing name, non-executable or directory interpreter, non-executable target and ELF garbage fail by name. A non-executable `.sh` and an executable `.cjs` run. One shape passes without starting, below.
- The hook-shaped environment of the run is unchanged (diff read).
- UI: none configured.

### Verdict: REFUTE

### Change Requests
1. [contract] The spec says a missing name after `env -S` fails, but a tab after `-S` records a pass. `core/scripts/test-gate-in-isolation.sh:218` recognises the form only as `'-S '*` (a literal space), while the rest of that parser treats space and tab alike. With anything else after `-S`, the name starts with `-` and is not checked.
   - Input: an executable target whose first line is `#!/usr/bin/env -S<TAB>con289-absent`. Result: `PASS g`, exit 0, and the transcript holds `env: 'con289-absent': No such file or directory`. `-S<TAB>-i con289-absent` does the same.
   - Control: the same line with a space after `-S` gives `FAIL target script 'g' could not be run`.
   - Why it blocks: the spec delta says the helper SHALL exit non-zero when a target "uses `env` with a name that has no executable file on `PATH` (after `-S`, the first word that is neither `-i` nor a `NAME=value` assignment ...)". This input meets that description, so it is a listed failure, and the owner's limit covers only failures the spec does not list. The design does say "starts with `-S `", but the spec does not.
   - Fix, either one. (a) Code: line 218 `if [[ "$args" == '-S'[ $'\t']* ]]; then` and line 221 `local words="${args#-S}"` (the loop already strips leading blanks), the same in the rendered copy, plus one `not_run` case with a tab. (b) Wording only, within the owner's general limit: in the spec delta write "after `-S` followed by a space" and add "`-S` followed by a tab or joined to its text" to the examples of what can still pass.
   - The attached form `-Sname` also passes (probed). It is a different spelling, and either fix may leave it as a limit if the spec says `-S` followed by a blank.

### Non-blocking notes
- `proposal.md` (What Changes) and `design.md` (Risks) still say the change falls short of the ticket's "never a pass". The ticket now asks that only for the listed failures. Reword when the files are next edited.
- For the PR description: name the accepted limits as the ticket does, plus "a file bash does not take for binary", as the spec does.
- macOS behaviour is reasoned, not tested. Files the kernel hands to another handler were not tested.
