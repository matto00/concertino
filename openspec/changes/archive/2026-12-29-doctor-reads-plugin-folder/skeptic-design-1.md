## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- Spawn-cwd guard: `assert-cwd.sh` printed READY for branch bug/doctor-reads-plugin-folder/CON-354. `prior-reports.sh` printed `READY count=0`. HEAD 54d4eb2; only the change dir is untracked.
- Read ticket.md, proposal.md, design.md, tasks.md, the spec delta, the current `openspec/specs/form-answer-record/spec.md`, `lib/cli/ask-doctor.js`, `test/ask-doctor.test.js`, `test/support/claude-config.js`, `docs/form-answers.md`, and the claude section of `lib/cli/doctor.js`.
- The bug is real here: `claude plugin list --json` (2.1.358, run from the main checkout) shows concertino@concertino with version 0.1.1, `installPath` in the cache, `readFromFolder` = the local checkout, `folderVersion` 0.1.2. `known_marketplaces.json` has `source: {source: "directory", path: <checkout>}`. `ask-doctor.js:56-62` reads only `installPath`.
- `git grep` for "plugin update / installed plugin is / plugin is a copy": the only hits are in docs/form-answers.md, so the docs task covers the right place.
- NOT verified: the documentation statements in design.md Context (no web tool), including the 2.1.289 floor for `readFromFolder`. The local binary does contain the string `readFromFolder` in 2.1.355, 2.1.357 and 2.1.358, which says nothing about the floor. I also did not run the test suite (design gate, no code yet).

### Stated selection criterion
"**Goals:** check the copy that is used; say so when that cannot be established." With, for the rejected alternative, "No source says from which version that is true, and the ticket forbids reporting the hook from a folder Claude Code does not read." and, for decision 3, "A failure would be the reported bug again for every owner whose folder is in fact read; a pass would claim a hook that may not be loaded."

### The "cannot tell" result (driver's question)
I agree with a warning when the two copies differ. A failure reproduces the reported bug, a pass claims a hook that may not be loaded, and the warning is visible and names what would settle it. The cost (exit status alone does not show it) is stated in decision 3.

### Verdict: REFUTE

### Change Requests
1. **AC3 is narrowed without saying so.** The ticket says: "When `doctor` cannot tell which copy is used, it says so and names both." Design decision 2 makes the both-register case a plain pass, so doctor cannot tell and says nothing, and the spec delta adds the qualifier "and only one of the two registers the hook" to fit. Keep the pass/fail outcome of decision 2 if you like (the hook is present either way), but the output must still say that doctor cannot tell which copy is used and name both directories (for example a note or warning next to the "registered" line; the neither-has-it failure already names both). Update decision 2, the delta requirement, add a scenario for agreeing copies, and have task 2.1's "agreeing copies" test assert the two names and the statement.
2. **Outcome undefined when a copy cannot be established.** (a) Decision 1 says an unresolvable folder directory is only a naming matter ("the message names the marketplace folder instead"), but decision 2 compares "both copies". An implementer can treat the unresolved folder as lacking the hook, so that "neither does" fails: the reported false failure again. State that an unresolved copy is unknown, neither "has" nor "lacks", and give the result for installed-has and installed-lacks (the delta's "only one of the two" wording must cover it). (b) Step 1 sends a marketplace that "is unknown there" to the installed copy with certainty. `readJson` returns null for a missing or broken `known_marketplaces.json` too, so doctor would then assert which copy is used, and fail, when it has no information. Decide and state the result for a missing, unparsable or entry-less `known_marketplaces.json` (and for an unreadable marketplace manifest), with the reason.
3. **Decisions without an acceptance signal in task 2.1.** Add tests for: the folder resolution rules (`file` source, `metadata.pluginRoot` with a bare name, an object source going to the installed copy without calling `claude`, unresolvable folder); decision 5 (another hook in the folder copy is reported when the folder is used, both copies when unknown); decision 6 (a stub `claude` that writes a sentinel on stdout/stderr and fails: the sentinel never appears in doctor's output).

### Non-blocking notes
- `doctor.js` runs `claude --version` through `shell()`; check whether it has a timeout. The "hanging claude" stub should hang only on `plugin list`, and a 15 s wait in the suite is worth making shorter for the test if it can be done without a production knob that changes behaviour.
- With no `claude` on PATH doctor already exits 1 on the harness check, so that test must assert on the Form answers section, not on the exit status.
- Several installed entries with no `installPath` match against several `plugin list` entries: say it is "cannot tell". The "any entry that registers passes" aggregation across scopes is pre-existing behaviour.
