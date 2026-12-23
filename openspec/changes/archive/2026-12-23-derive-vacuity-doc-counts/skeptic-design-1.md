## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- Spawn-cwd guard: `READY ambient=/home/matt/Development/concertino branch=task/derive-vacuity-doc-counts/CON-219`. HEAD `c852788d1edfe08396edb1754c6551c3efb94e63`; only the change dir is untracked.
- `prior-reports.sh ... skeptic-design` printed `READY count=0`.
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md`, the spec delta, `workflow-state.md`, the live spec, `package.json` and the whole of `docs/verification-vacuity-2026-09.md` (416 lines).
- Counted from the document: B has 14 entries; D lists caught 2,3,4,6,9,10 (6) and missed 1,5,7,8,11,12,13,14 (8); E has 11 entries; the R3 lists are 8 caught and 3 missed. These agree with each other.
- The five families at lines 233-241 cover #1, #5, #11, #12, #13, #8, with #14 named separately. #7 is in none, so the design's claim is confirmed.
- `git grep` for the document name found no existing test that reads it. `8a96bd1` and `5a8edb8` exist. `npm test` runs `node --test test/*.test.js`, so the planned test file would be picked up.
- A `grep` over lines 1-316 for `N of (the) N` returned lines 80, 201 and 233. Line 80 is "24 of the 25", a measurement of test suites and not an instance count.
- No test suite was run; this gate judges artifacts.

### Stated selection criterion
"A JSON sidecar was rejected because adding an instance would mean editing two files." and "Option 2 of the ticket (recompute and compare hand-typed figures) was rejected: it fails acceptance criterion 2, since a new instance would still mean editing several places." The goal line reads: "one place to edit per instance; drift fails `npm test`."

### Verdict: REFUTE

The overall approach (classification on each entry, committed generated blocks, a `node --test` check) is sound. The revisions below are needed before execution.

### Change Requests

1. **R4 coverage is left out.** Lines 251-252 say "**R4** — name the consumer of the signal (catches #13)". This is a detection-coverage id list, and the ticket's AC1 and AC2 apply to it. The design's Context lists only R3 coverage, decision 1 defines no R4 line, and the planned count scan would not notice `#13`. As designed, a new instance that R4 catches still needs a hand edit in section D. Add an R4 classification to the entries and a generated block for it, and include it in the figure list in Context.

2. **The #7 correction has no content, and #14 is not defined.** "Fix the #7 family omission" (decision 2, task 2.2) does not say which family #7 belongs to. An implementer could put it in "measurement-harness error" (the only example given) or create a new wrong-artifact family, which changes "five whole families" to six. The first option would be doubtful: §C Amendment 1 and lines 216-218 describe a mutation aimed at the wrong artifact, not a swallowed exit status. Also, decision 5 requires a family for every missed entry, while the document puts #14 "entirely outside" the families (lines 238-240). Name the family for #7 and say how #14 is classified and rendered.

3. **Which entries must carry a verdict is ambiguous.** Decision 5 says "every B and E entry needs an R3 verdict where the document currently states one (B entries not listed as caught by R3 are recorded as not caught)". For a newly added instance the document states nothing, so one reading makes R3 optional and lets the new entry count silently as not caught. That contradicts "Missing or unknown values are errors" and the spec scenario "An unclassified instance is not silently skipped". State that every B and E entry carries an explicit line for each rule that applies to it (R1+R2, R3 and R4 for B; R3 for E), with no default. Say that the existing "missed" R3 values for B come from reading the document's three-id list as closed.

4. **The prose scan conflicts with text that must stay.** Decision 3 fails on `N of N` and "of the N" anywhere outside generated blocks and section F. Line 80, inside entry B#7, says "24 of the 25 `SCRIPT=`-setting suites do it". The same decision says such numbers "must not trip it". Decision 4's list of restated section F figures also omits this one. Say how line 80 is handled (narrower patterns, an explicit and visible exemption, or moving the measurement to section F with its command), so the executor does not loosen the scan until it passes. Also say whether "six recommendations" (line 29) is in scope. It is a hand-typed count in the intro that no listed pattern matches.

5. **The test plan does not show that the check fails for the right reason.**
   - A generated block whose markers are deleted is not covered: nothing requires the expected set of blocks, so a check that compares only the blocks it finds would pass with a figure gone. Require each named block exactly once, and add a mutation for a removed block.
   - "Each expected red" does not say what red means. Require every mutation case to assert the specific diagnostic (the stale block name, the unclassified entry number, or the offending prose line), with the unmutated copy passing through the same invocation as the control. A crash or an unrelated parse error would otherwise satisfy the case. The spec already requires that the failure "names the stale block".
   - The red baseline in task 1.2 fails for any script, because the current document has no classification lines or markers. It is not evidence that drift is detected. Say that AC3's demonstration is the mutation cases, or make the baseline something that can tell the two apart.

6. **One figure would be generated without being true (AC4).** Lines 311-313 say "the eleventh consecutive case in this run where a *count* reported success while the thing it purported to measure was still broken, and it was found by reading". Context treats this as the probe-failure total. Entry E#8 is a naming error, not a count, and lines 248-249 themselves call it "not a probe at all". Generating the ordinal from the number of entries would assert the claim for every future entry. Decide on a correction (for example, reword so it does not claim each entry was a count) and put it in the design. The related sentence "each caught ONLY by a control, never by a gate" (lines 257-258) deserves the same check, since lines 246-250 say E#4, E#8 and E#9 were not found by a positive control.

### Non-blocking notes
- Decision 4 says "`8a96bd1`, or the ledger's stated base" and does not say what to do if a section F figure does not reproduce. State that a mismatch is reported in the document and not silently overwritten.
- The generated "why missed" text must keep the retracted name "ambient-state contamination" only as the explicit retraction (lines 183-185).
