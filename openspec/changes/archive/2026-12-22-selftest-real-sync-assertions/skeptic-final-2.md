## Skeptic Report — final gate (round 2, skeptic-final-2.md)

Reviewed commit: b18132456238bdce77b5404f356accc6ab897eb0. Base resolved live: a2d9452713f193148817655bdf67c45700c38ec4.

### What I verified (with evidence)

- Diff: `package.json`, `CONTRIBUTING.md`, `test/scripts/selftest.test.sh`, `test/scripts/lib/selftest-assert.js` and change artifacts. No `lib/`, `core/`, adapter, settings or agent-guard change. No UI, no server.
- `nice -n 19 npm run test:selftest`: exit 0, "81 files, 17 prompt files and 26 var uses checked", "7 passed, 0 failed". Each of the six red cases reports only its own assertion id.
- `tmp-leak-guard.test.sh`: 4 passed, 0 failed.
- My own probes on a real render (copied without the env file, which I never opened): emptied hooks, altered hook command, removed codex prompt, changed speeds budget, token appended to a law, `.sh` not executable, gutted codex toml. Each added its own failure line over the baseline.
- Renderer mutation on a scratch export of HEAD (`renderBody` returns ''): the green case fails with `size` on every role file.
- Previous round's change requests: (1) env values are pinned on `renderEnv` output and the written file is checked for presence and byte size; (2) empty-file loop and hook wiring are present; (3) frontmatter is required on claude-code agents and commands.
- AC trace: enumeration and "real sync?" in design.md "Current behaviour"; real sync with content and count assertions in the two new files; red demonstrated by committed red cases and verification.md; can-fail and not-covered conditions in verification.md.
- Full `npm test` chain (`--test-concurrency=2`, `nice -n 19`): node 4770 pass, 0 fail; shell suites up to `start-servers.test.sh` passed; that suite had 34 passed, 4 failed and stopped the chain. Run alone twice unchanged: 38 passed, 0 failed both times. Every suite after it, run as the remainder of the chain: exit 0, selftest last. The suite picks a random port (`start-servers.test.sh:39`) and neither it nor `core/` is touched by this diff. The cause is not established. Node 16 was not run locally; CI covers it.

### Verdict: CONFIRM

### Non-blocking notes

- The content of the written `scripts/concertino/.concertino.env` is still unchecked (a same-size wrong file passes). This follows from the secrets rule and is disclosed in verification.md. Say so in the PR body.
- `start-servers.test.sh` has now failed intermittently in two full runs (evaluator: 1 failure; mine: 4). Worth a follow-up ticket.
- `evaluation-2.md` and `workflow-state.md` are not committed yet.
