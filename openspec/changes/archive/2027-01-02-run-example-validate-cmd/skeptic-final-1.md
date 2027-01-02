## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed `0ad2b5e968265f0d23d33e5a8f6cd6524fbd866a` against live base `237daef1e279bba807612514a8793ae9080cdbac`.

### What I verified (with evidence)
- Ticket read from Linear: three "Done when" items and two "Must not" items match `ticket.md`.
- Diff: `test/scripts/openspec-validate-cmd.test.sh` (new section c), one row in `docs/config-reference.md`, and the change folder. No product code and no configured command changed.
- Criterion 1: section c reads every `config/examples/*.json` with a `validateCmd` (`concertino.json`, `helio.json`; `generic.json` has none) and runs each against a valid and an invalid scratch change. My runs on an export of HEAD, mutations applied with `git apply`, reverted and checked with `cmp`:
  - unchanged: 15 passed, 0 failed, with openspec 1.10.0 (`~/.local/bin` first) and with openspec 1.2.0 (`/usr/bin` first)
  - `concertino.json` uses `--change`: `c.1` FAIL naming `concertino.json`
  - `helio.json` uses `--changes`: `c.1` FAIL naming `helio.json`
  - `concertino.json` with an extra `--bogus` option, ending `|| true`, or set to `openspec validate --all`: `c.1` FAIL naming it in each case
- Criterion 2: with a PATH that holds no openspec the test printed `SKIP c ... was NOT run`, no `c.*` ok line, `10 passed, 0 failed; NOT RUN: the example configs' validateCmd (openspec is not installed)`, exit 0.
- Criterion 3: the `validateCmd` row of the table in `docs/config-reference.md` carries the `--changes` warning.
- Must nots: nothing in the diff installs or downloads openspec. Scratch HOME stayed empty and the scratch TMPDIR was left with 0 entries; the file's EXIT trap (`con181_cleanup_scratch`) removes the fixture project.
- Gate: `run-gate.sh CON-224 'test'` answered `REUSED`. I read the log `test-1798893088749-1359661.log`: `npm test`, this commit, exit status 0, and `c.1` (both), `c.2` (both) and `c.3` are ok in it.
- Spot check: `SPOT-CHECK PASS test`, a fresh full run, 171 of 171 files passed, 0 failed, 0 not run (log `test-1798895799771-1632495.log`), started when no other `npm test` was running.

### Verdict: CONFIRM

### Non-blocking notes
- Where openspec is absent (CI included) the runner counts the file as passed; only the file's own lines say section c did not run. `design.md` states this.
- `c.3` checks only a non-zero exit, so a future openspec that drops `--changes` would satisfy it without showing the invalid change is there. It holds on 1.2.0 and 1.10.0.
- The test runs whichever `openspec` comes first on PATH. This machine has 1.2.0 and 1.10.0; both pass.
