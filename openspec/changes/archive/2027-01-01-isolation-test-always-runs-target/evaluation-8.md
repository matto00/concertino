## Evaluation Report — EVAL_CYCLES=3 (evaluation-8.md)

Reviewed `beae57362371992b3c9a1dbbeca23addbd3eded2` against `521e732f15e44e5200ffb49bac525b6774e406b5`.

This round rests on the owner's answer to escalation CON-289-1798839393150-f910ad, "Last round, settle the limit" (`concertino verify` exit 0, status `owner`). The ticket and its newest comments were read again from Linear.

There is one finding. It is very unlikely to happen in practice, but it is confirmed and it breaks a "Must not" that the ticket gained in this last text. It has been in the change since its first commit, and my earlier rounds did not catch it.

### Phase 1: Spec Review — FAIL
Issues:
- "Must not: report a target that runs today as one that could not be run" is broken for an execute-only binary (finding 1). The general limit covers failures that still pass, not working targets that are failed.
- The other criteria are met: a non-executable `.cjs` runs; the four listed start failures fail by name; the spec lists what is caught and says any other can still pass; `.sh`, `.js` and `.mjs` behave as before for readable files.
- The pull request must state the limit; no PR exists yet.
- The change request of `skeptic-final-3.md` is done: an `env` name with no executable file fails, and a later executable file behind a non-executable one still runs (probed).
- Plan fixes (CON-370): F1 yes, F2 yes. Their cases passed.

### Phase 2: Code Review — FAIL
Gate: `npm test` through `run-gate.sh`, reused for this commit. Log `test-1798841969705-2789126.log`: 228 of 228 files passed, exit status 0, `test-gate-in-isolation.sh` 135 passed, 0 failed.

Mutation check: with this commit's core-script change reversed (`git apply -R`), the test file reports 131 passed, 4 failed. Restored. The rendered copy differs by its banner only.

Issues: finding 1.

Not tested: files the kernel hands to another handler (`MZ` and the like), and macOS.

### Phase 3: UI Review — N/A
Issues: none.

### Overall: FAIL

### Change Requests
1. [behaviour] `core/scripts/test-gate-in-isolation.sh`, first line of `start_failure` (`[ -r "$TARGET_ABS" ] || { echo "the file is not readable"; ...`). A native binary with mode 111 runs without being readable. Input: `cp /usr/bin/true xonly; chmod 111 xonly`. Run directly it exits 0. The helper says `FAIL target script 'xonly' could not be run: the file is not readable` and does not run it. Before this change the helper ran it.
   Suggested fix (not probed):
   - Apply the readability check only to the `node` and `bash` arms.
   - On the direct arm, after the `-x` check, `[ -r "$TARGET_ABS" ] || return` (the first line cannot be read, so nothing more can be checked).
   - An unreadable `#!` script on the direct arm then records a pass, as it does today. Name it among the examples of what can still pass, in the spec and design, which the general limit allows. The ticket's list of failures that must fail does not include an unreadable file.
   - Make the "unreadable target" case a `.sh` with mode 000, and add a case for an execute-only binary that exits 0. Mirror the rendered copy.

### Critical Path
- Finding 1 is the only thing between this change and a PASS.
- Recommendation for the human: either allow the small fix above, or accept the case as it is and say so in the ticket (for example: "an execute-only binary is reported as not readable"). It fails loudly, never by mistake passes, and needs a manual `chmod`, so accepting it is reasonable.

### Non-blocking Suggestions
- `ticket.md` carries the new title already; use it for the PR.
