## 1. Test

- [x] 1.1 Add the section to `test/scripts/openspec-validate-cmd.test.sh` as design.md describes
- [x] 1.2 Put `openspec validate --change "<CHANGE_NAME>"` in `config/examples/concertino.json` (mutation with `git apply`, reverted) and require the new section's own `FAIL` line, naming that config. Also show that without openspec on PATH it prints the `SKIP` line and counts no pass

- [x] 1.3 (F1) In the new section assert directly that `openspec validate --changes "<valid name>"` exits non-zero (0 without the decoy, 1 with it), and in `design.md` name that assertion, not the check function's rejection of `--changes`, as what shows the decoy is present and invalid. Test: with the decoy removed (mutation, reverted), this assertion goes red

## 2. Documentation

- [x] 2.1 Add the `--changes` warning at `validateCmd` in `docs/config-reference.md`

## 3. Verification

- [x] 3.1 Run `test/scripts/rendered-scripts-drift.test.sh` alone first, then the full suite
