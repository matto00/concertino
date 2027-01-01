## Skeptic Report — final gate (round 2, skeptic-final-2.md)

Reviewed commit: 45cfa9cf535339e61a736215b0ed90c8a15fc3c2, against base 982a6f511e456bfabfd71d6e48cc5f9627f7d9fb.

No plan review confirmed this plan. The owner chose to build it: `concertino verify CON-370-1798776547809-9562eb` was reported settled by the caller and was verified as the owner's answer in round 1.

### What I verified (with evidence)
- `assert-cwd.sh` READY. Only `evaluation-4.md`, `workflow-state.md` and this report are uncommitted, all in the change folder.
- Gate: `run-gate.sh CON-370 test` answered REUSED; its log names this commit and ends `227 of 227 files passed`, exit status 0. The spot check ran it again: `227 of 227 files passed`, `SPOT-CHECK PASS test`.
- Read `plan-fixes.cjs`, `gate-verdicts.cjs`, `verdict-repeats.cjs`, the changed parts of `verdict-findings.cjs`, `emit-event.sh`, `check-gate-verdicts.sh`, `lib/next/{decide,facts}.js`, the role diffs and the spec deltas. Changes since round 1: two messages, the two new spec deltas, design, proposal and one test.
- Probes with the real emitter and gate scripts in throwaway repositories, and `carries()` called on a set of report shapes:
  - Strict reading, held: an open request not restated; one named only under the notes headings; `#10` for `#1`; a second or hidden change request; quoted, bold or lowercase dispositions; a conflicting second entry; a second heading; CRLF; U+2028.
  - Ways around, held: a mixed refusal with a `security` finding; `fix=` on `security`; a dirty second refusal, also when the same report is emitted again once clean; the carried report, or a byte copy, used for a `CONFIRM`; the list after a later `CONFIRM` and a restart; a `PASS` with no answer, a test under `openspec/`, a symlink or a glob; a `PASS` from a dirty tree; the test removed after the review (STALE, exit 4).
  - Did not hold: the two cases below.
- UI review: none configured.

### Verdict: REFUTE

Both findings are in `reportAllows` (`core/scripts/lib/plan-fixes.cjs` and its rendered copy `scripts/concertino/lib/plan-fixes.cjs`). Both were run end to end: second design `REFUTE`, then `plan-fixes.cjs carried` exits 0.

### Change Requests
1. [behaviour] **Underscore emphasis hides an open disposition.** `\b(not|partially|partly)...resolved\b` and `\bunresolved\b` treat `_` as a word character, so there is no word boundary next to it. Each of these is recorded `carried: true`:
   - `- skeptic-design-1.md #1: RESOLVED — _partially resolved_`
   - `- skeptic-design-1.md #1: RESOLVED` with the indented line `- argument 2: __UNRESOLVED__`
   - `- skeptic-design-1.md #1: RESOLVED` with the indented line `- argument 2: _not resolved_`

   The control with `**UNRESOLVED**` is not carried. The `small-plan-fixes` scenario "A prior entry without a disposition at its start" says an entry that holds "not resolved" or "partially resolved" is not carried, and `design.md` decision 2 says the word counts anywhere. The second line is the shape the skeptic role itself asks for (one disposition per argument, on indented lines).
   - Fix: bound both words by letters instead of `\b`, for example `(?<![A-Za-z])unresolved(?![A-Za-z])` and `(?<![A-Za-z])(not|partially|partly)[\s*_`-]+resolved(?![A-Za-z])`. Add the three lines above to the task 4.5 tests, and render.
2. [behaviour] **A request named as `<report file>#<n>`, with no space, is checked against the wrong report.** The mention pattern needs `\s+` between the file and `#`, so `skeptic-design-1.md#1` is read as a bare `#1`, meaning the entry's own report. With the one entry `- skeptic-design-2.md #1: UNRESOLVED — same gap as skeptic-design-1.md#1` and that entry restated, the refusal is carried although `skeptic-design-1.md #1` has no entry. The same happens for `` `skeptic-design-1.md`#1 ``. The control written with a space is not carried. The spec requirement says every request an entry mentions has an entry of its own, and `design.md` decision 2 gives the own-file reading only to a bare `#<n>`.
   - Fix: allow no space (`` [`'"]?\s* `` in place of `` [`'"]?\s+ ``). Add both forms to the task 4.5 tests, and render.

### Non-blocking notes
- `lib/ask/rule.js` `checkAway` takes a carried design `REFUTE` as a design review that does not pass, so after a carried run the driver cannot decide a marked choice while the owner is away. It fails closed and no delta or design line says it.
- A mention such as `skeptic-design-1.md, #1` is still read as a bare `#1` after fix 2. Reading any report file name that is not directly followed by its number as not carried would close that too.
