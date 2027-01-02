## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md`, `.openspec.yaml`. `prior-reports.sh` printed `READY count=0`.
- The disabled line is at `test/scripts/doctor-base-branch.test.sh:72`, and the stub it reuses is in `test/scripts/doctor-artifacts.test.sh`, as the artifacts say.
- `lib/cli/doctor.js`: the `fail()` findings are node missing (201), invalid JSON config (218), removed config (223), `claude` missing (227) and what `checkFormHook` raises (233). This matches the design's Context.
- Trial of the planned change in a disposable `git archive` copy of HEAD `343614a3` (stub set before the first doctor run, line 72 re-enabled), with `taskset -c 0-2`, `nice -n 19`, `TEST_JOBS=2`, this one test file only:
  - real `PATH`: 13 passed, 0 failed, exit 0.
  - `claude` hidden (a scratch `PATH` of symlinks to every executable except `claude`; `command -v claude` found none) with the stub: 13 passed, 0 failed, exit 0.
  - `claude` hidden, without the stub: 12 passed, 1 failed, on "staleness is a warning, not an error", exit 1.
  - `claude` hidden, with the stub, and doctor patched to report the stale branch with `fail`: 12 passed, 1 failed, on the same check, exit 1.
- All three "Done when" items and both "Must not" items are covered: tasks 1.2, 2.1-2.3; no product code changes; the stub removes the one machine-dependent error. `skip_specs` is right, as no behaviour or contract changes.
- The scratch copy was removed; the worktree holds only the untracked change directory.

### Stated selection criterion
"Use the stub from `doctor-artifacts.test.sh`: a `claude` script in the test's scratch folder, first on `PATH`, set before the first doctor run. It is used whether or not a real `claude` exists, so both kinds of machine run the same way."

### Verdict: CONFIRM

### Non-blocking notes
- For task 2.3: `checkBaseBranch` is handed only `{ ok, warn }` (`lib/cli/doctor.js:255`). The mutation patch must also pass `fail` there. A patch that only changes `r.warn` to `r.fail` at line 113 would crash doctor instead of reporting an error, and the re-enabled check would not fail.
- For task 2.2: on this machine `claude` and `node` are both in the same `~/.local/bin`, so hiding `claude` cannot be done by dropping that directory from `PATH`. A scratch directory of symlinks that leaves `claude` out works.
