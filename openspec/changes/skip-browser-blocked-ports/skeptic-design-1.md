## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md` and `specs/worktree-ports/spec.md`. `prior-reports.sh` printed `READY count=0`. HEAD is `6b921362dd819663e391163ecdf2ede9e77a1987`.
- Blocked list: downloaded Chromium `net/base/port_util.cc` and Firefox `netwerk/base/nsIOService.cpp` (current main) and compared them with the list in design decision 1. Chromium has 81 entries, Firefox 83; the design's 83 equal the union exactly (nothing missing, nothing extra). Firefox alone adds 4190 and 6679. The commit ids and dates the design names (9fee7940, 2026-11-18; 6b5ba8cc, 2026-12-07) appear in the GitHub commit history of those files.
- Derivation sites: `git grep` shows the arithmetic only in `core/scripts/setup-worktree.sh` (lines 322-323), its render `scripts/concertino/setup-worktree.sh` (the port block is currently identical to core) and `derivePorts()` in `lib/ui/screens/launchplan.js`. Tasks 1.1-1.3 cover all three.
- Blocked ports (Done when 1): every listed port is at most 10080, so a port moved by 20000 or 40000 is not listed and stays below 65535, whatever the bases.
- Same ports per id (Done when 2) and unlisted ports unchanged (Done when 3): the step depends only on the port and the two bases; an unlisted port is not touched.
- Neighbours (Must not 1): a moved port equals another ticket's unmoved port only if the base difference (0 or plus/minus the configured difference), the team offset difference (at most 259) and the number difference (under 700) add up to the step. With step 20000 that needs a base difference of 19041..20959, which lies inside the 19000..21000 band that switches to 40000. With step 40000 that same band cannot reach 40000. Two moved ports are equal only if the unmoved ones were.
- Ports in use (Must not 2): no task touches that handling.

### Stated selection criterion
none stated

(The nearest statement is the reason given for the step itself, design decision 3: "All moved ports move by the same step, so two moved ports are equal only if the unmoved ones already were.")

### Verdict: CONFIRM

### Fix before merge
- `openspec/changes/skip-browser-blocked-ports/design.md`, Risks, second bullet: `cleanup.sh` does not read ports from `run.start`; it takes them as arguments (`core/scripts/cleanup.sh` lines 93-95). Replace "`cleanup.sh` reads ports from the run's `run.start`." with "`cleanup.sh` takes the ports as arguments, and a re-run of setup writes the new ports to `run.start` and to its `READY` lines."

### Non-blocking notes
- Task 2.1: the test should hold its own literal copy of the blocked list. A test that takes the list from either copy under test would pass when both copies omit the same port.
- `config/concertino.schema.json` line 73 and `lib/cli/init.js` line 174 also state a short form of the port formula. They already leave out the team offset, so this change need not touch them.
