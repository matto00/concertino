## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed `641c63f295e9c85f16d911da330d52557d995489` against base `6b921362dd819663e391163ecdf2ede9e77a1987` (resolved live).

### What I verified (with evidence)
- Ticket read from Linear. It matches `ticket.md` in criteria and "Must not" list.
- Gate `test`: `run-gate.sh` answered `REUSED`. The log `test-1798796402826-3643210.log` shows `command: npm test`, this commit, 228 of 228 files passed, 0 failed, 0 not run, exit status 0, with `test/blocked-ports.test.js` run in it.
- Spot check: `SPOT-CHECK PASS test`, a fresh full run, 228 of 228 files passed (log `test-1798798681119-462399.log`).
- Original fault, on an archive of the base: `derivePorts` gives HEL-1233 6665, HEL-1235 6667, 1506 6679. At HEAD both `derivePorts` and the script's port block give 26665, 26667, 26679, with backend ports unchanged.
- The test can fail: in a disposable copy with the two `case` lines that move a port removed, `test/blocked-ports.test.js` ran 17 tests, 2 passed and 15 failed.
- Blocked list: fetched current Chromium `port_util.cc` (81 entries) and Firefox `nsIOService.cpp` (83 entries), union 83, highest 10080. The bash list, the JS set and the test's own copy each have no entry missing and none extra.
- AC 1 (no blocked port, default or configured bases): a moved port is at least 20000 and at most 50080, and every listed port is at most 10080.
- AC 2 (same ports per id): the block is arithmetic on the ticket id and the two bases only.
- AC 3 (good ports unchanged): only the two `case` lines, and `usable()` in `derivePorts()`, change a port.
- Must not, neighbours: a moved port meets another ticket's unmoved port only if the step equals the base difference (0 or plus or minus the gap) plus offset and number differences under 700. Step 20000 would need a gap of about 19040 to 20960, inside the band that uses 40000. Two moved ports move by the same step.
- Must not, port in use: the diff does not touch that handling. `git grep` shows no later assignment to `DEV_PORT` or `BACKEND_PORT` in `setup-worktree.sh` after the marked block.
- The marked block in `core/scripts/setup-worktree.sh` and `scripts/concertino/setup-worktree.sh` is identical.
- Docs: the "formulas above" sentence in `docs/config-reference.md` refers to the formulas in the `worktree` table directly above it.
- UI review: none configured for this project.

### Verdict: CONFIRM

### Fix before merge
- `openspec/changes/skip-browser-blocked-ports/changed-files.md`: this is a bug fix and the file records no root cause or probe. Append:

  ```
  ## Root cause
  The port derivation in `setup-worktree.sh` (mirrored by `derivePorts()`) adds base, team offset and ticket number with no check against the ports browsers refuse.

  Probe, on base 6b921362: `node -e 'const {derivePorts:d}=require("./lib/ui/screens/launchplan"); for (const t of ["HEL-1233","HEL-1235","1506"]) console.log(t, d(t,null).devPort)'`
  Output: `HEL-1233 6665`, `HEL-1235 6667`, `1506 6679`.
  ```

### Non-blocking notes
- The comment above `derivePorts()`, `lib/cli/init.js:174` and `config/concertino.schema.json:73` give a short port formula without the team offset. This predates the change.
