# CON-101: The doctor test checks again that a stale base branch is only a warning

## Description

The doctor test for a base branch behind its remote checks again that this is a
warning and not an error, with or without the `claude` command on the machine.

The check is commented out. On a machine without `claude`, doctor also reports the
missing command as an error, and the check could not tell the two apart.

## Done when

- The disabled check in the doctor base-branch test runs again.
- The test passes on a machine without the `claude` command, and on one with it.
- If doctor reported a stale base branch as an error, the test would fail.

## Must not

- Change what doctor reports.
- Depend on which tools are installed on the machine that runs the suite.

## Notes

`test/scripts/doctor-base-branch.test.sh`, near line 67.
`test/scripts/doctor-artifacts.test.sh` already puts a stub `claude` first on
`PATH`; the same pattern should do. The wider sweep (CON-103) is not part of this.
