## 1. Selftest

- [x] 1.1 Do one real sync of `config/examples/helio.json` into a scratch dir and record the written file list; base the assertions on it
- [x] 1.2 Write `test/scripts/selftest.test.sh` per design Decisions 1-4 and 6
- [x] 1.3 Add the red cases of design Decision 5

## 2. Wiring and docs

- [x] 2.1 Point `test:selftest` in `package.json` at the script and append it to the `npm test` chain
- [x] 2.2 Correct the `CONTRIBUTING.md` description of `npm run test:selftest`

## 3. Verification

- [x] 3.1 Capture a transcript of `npm run test:selftest` passing, and one of it failing when the real check is pointed at a deliberately broken input; put both in the executor report
- [x] 3.2 State in the report which conditions make the selftest fail and which it still does not cover
- [x] 3.3 Run the full `npm test` under `nice -n 19` and the load limits
