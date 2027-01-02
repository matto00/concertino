## Context

`cmdDoctor` (`lib/cli/doctor.js`) exits non-zero and prints "action required" only
for `fail()` findings: node missing, invalid or removed config, `claude` missing,
and the form hook checks. The test already fixes the Claude config directory
(CON-335) and needs `node` to run at all, so `claude` is the one finding that
depends on the machine.

## Decisions

- Use the stub from `doctor-artifacts.test.sh`: a `claude` script in the test's
  scratch folder, first on `PATH`, set before the first doctor run. It is used
  whether or not a real `claude` exists, so both kinds of machine run the same way.
- Re-enable the existing `hasnt ... "action required"` line unchanged and replace
  the "disabled" comment.

## Risks

- Another `fail()` added later for an installed tool would fail this test on a bare
  machine. That is the wider sweep (CON-103), not this change.

## Verification

- The test passes here.
- The test passes with the real `claude` hidden from `PATH` (`node` still
  reachable). The same run without the stub and with the check enabled fails, which
  shows that `claude` was really hidden.
- In a scratch copy, a `git apply` patch that makes the stale-branch finding an
  error makes the re-enabled check fail.
