## Context

`test/scripts/openspec-validate-cmd.test.sh` already guards the command's text. openspec 1.10.0 exits non-zero on an unknown option and on an invalid change, so the exit status is the signal. CI has no openspec.

## Goals / Non-Goals

**Goals:** run each example config's command and see openspec accept it.

**Non-Goals:** installing openspec in CI; testing a project's own untracked config; changing the test runner.

## Decisions

- **Same test file, one new section.** The configs are every `config/examples/*.json` with a `specProvider.validateCmd`, read with node. Finding none is a failure.
- **Synthetic project in a scratch folder** with two changes: a valid one, and an invalid one (no delta). `<CHANGE_NAME>` is replaced by a name and the command is run there with `bash -c`. It must exit 0 for the valid name and non-zero for the invalid name. The invalid change makes a command that validates every change (`--changes`) fail on the valid name. A direct assertion that `openspec validate --changes "<valid name>"` exits non-zero (0 without the decoy, 1 with it) is what shows the decoy is present and invalid. Running the invalid name catches a command that never fails (for example one ending `|| true`).
- **No side effects outside scratch:** `HOME` and the XDG folders point into the scratch folder and `OPENSPEC_TELEMETRY=0`.
- **Failure proof in the test:** the same check function, given `openspec validate --change "<CHANGE_NAME>"` and `openspec validate --changes "<CHANGE_NAME>"`, must reject both.
- **openspec absent** (`command -v openspec` fails): print a `SKIP` line saying the commands were not run, count none of the new checks as passed, and name the not-run check in the summary line. Exit status stays driven by failures, which is how the suite reports a check that did not run (`resolve-speed.test.sh`, `plugin-mod.test.sh`). The runner still counts the file as passed, because the file's other checks ran.

## Risks / Trade-offs

- CI does not run the new section, so only machines with openspec catch a bad command. Installing it is outside this ticket.
