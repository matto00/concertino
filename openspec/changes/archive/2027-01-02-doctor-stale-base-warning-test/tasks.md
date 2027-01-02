## 1. Test

- [x] 1.1 In `test/scripts/doctor-base-branch.test.sh`, put a stub `claude` first on `PATH` before the first doctor run
- [x] 1.2 Re-enable the "staleness is a warning, not an error" check and replace the "disabled" comment

## 2. Proof

- [x] 2.1 The test passes here
- [x] 2.2 The test passes with the real `claude` hidden from `PATH`; the same run without the stub fails
- [x] 2.3 With a scratch copy of doctor that reports a stale base branch as an error (`git apply`), the check fails
- [x] 2.4 The project's gates pass
