## Evaluation Report — EVAL_CYCLES=0 (evaluation-1.md)

Reviewed commit: `a07dc3ae64a6170ac3d2889f7eb225d7c9405f48`, base `c31bb706b983a3f0bf4c4b111cd427b766e6678c` (resolved live).

### Phase 1: Spec Review — FAIL
- Task 2.3 is ticked and lists "changed ... folder". No test fails when the folder is removed from the key (change request 2).
- Design decision 6 has two parts without a test: "a speed other than `slow`" (a `run.start` with no speed) and a failure "in the whole event log" (change request 2). Decision 8's redacted log has none either.
- Everything else matches the ticket, the driver's requirements and the 16 decisions. `check-gate-verdicts.sh`, `check-merge-readiness.sh`, permissions and the agent guard are unchanged. The before/after table for the real run is the orchestrator's step 4.2.

### Phase 2: Code Review — FAIL

**Gate (new rule, first real use).** `run-gate.sh CON-264 test` answered `REUSED`, exit 0, commit `932c1849`. I opened the log:
- command `npm test`, folder `.`, last line `exit status: 0`;
- SHA-256 equals the event's `b85553a0...`;
- 4889 node tests: 4889 pass, 0 fail, 0 skipped; no `FAIL`/`not ok` line; the chain is joined by `&&` and reached its last suite (`gate-reuse`, 136 passed), so all 67 bash suites passed.
- The only files that differ between `932c1849` and the reviewed commit are `tasks.md` and `workflow-state.md` in the ignored folder. The reuse was correct.

**Own probes** (disposable copy, now removed):
- Node 16.20.2: `gate-records.test.js` passes, `gate-reuse` 136/0, `run-gate` 73/0.
- 32 single faults, run against `gate-reuse` and `run-gate`: 21 caught, 11 not caught. Log: `/home/matt/Development/concertino/.concertino/scratch/CON-264/eval1-mutations.log`. Two that survived (`status=pass` and `exit_code=0`, each removed alone) are harmless, because the script always writes both together. The other nine are in change request 2.
- I checked the behaviour behind most of the survivors by hand (folder, no speed, failure before the last `run.start`, rename across the ignored folder, inherited `GIT_INDEX_FILE`, redaction of log and command). All of them work today; what is missing is the test. I did not try `CI` and `NODE_OPTIONS` by hand.
- Signals sent to the script's process group: see change request 1.

**The two test-only fixes outside the scope** are sound.
- `emit-event.test.sh`: clears the caller's role. The first real run failed at the default-role check.
- P22.3: not weaker. With the 200-character cut removed from `check-merge-readiness.sh`, the new check fails (`expected [yes] got [1147]`), and it is the only failure of 261.

**Secrets:** a token in the gate's output and in the command is masked in the log and in the event. Environment values are only hashed. Reasons and error lines name files, never values.

**No config or old `gates.json`:** defaults are applied by sync; a list without `reuse` runs every gate and says so. **`slow`:** decided by the script, never reuses, spot check `SKIPPED`.

**Role texts:** short, consistent with the script and with each other. They use one shared gate block, so the three harnesses get the same calls (checked by the render test in the log and by reading the sources; I did not make my own render). Leftover old wording is a suggestion below.

Issues: change requests 1 and 2.

### Phase 3: UI Review — N/A

### Overall: FAIL

### Change Requests

1. **A run that was told to stop, but exits 0, is stored as a reusable pass.**
   `core/scripts/lib/gate-records.cjs`, `record()`: `interrupted` is only used when `rc !== 0`, so for `rc === 0` the script knows that TERM or INT arrived and drops it.
   Reproduced: gate `node srv.js`, where `srv.js` prints `stopping early` and exits 0 on a signal, and would exit 1 with `real failure` after 6 s. INT or TERM to the process group after 3 s gives `status=pass`, no `interrupted`, `(reusable on this code)`, and the next call answers `REUSED grace: passed on this code`. An unfinished run then stands for the whole suite. This breaks the driver's rule that a partial run never counts as the whole suite, and the design's "when unsure, run the gate". (`node --test` itself exits 1 when stopped, so it is not affected.)
   Change: when the script was told to stop and the command exits 0, record `interrupted=true` and no key, and print the reason (for example "the run was told to stop"). Keep the exit status. In `run-gate.sh`, an interrupted spot check that exits 0 must not print `SPOT-CHECK PASS`; with no such line the roles already treat it as not done.
   Add a test next to the "interrupted run" cases (a gate that signals its parent and exits 0, then a second call that must run). Update decision 6 and the spec sentence about interrupted runs, and the `interrupted` words in `docs/config-reference.md`. Re-render `scripts/concertino/`.

2. **Add tests for rules that can be removed without any test failing.** In `test/scripts/gate-reuse.test.sh`, each with its control:
   - a failure recorded **before** the last `run.start` still blocks reuse (survived: `ctx.events` to `ctx.after` in `failedOn`);
   - a `run.start` **without a speed**: the gate runs;
   - the **folder**: a pass from the root is not reused from `src/` (survived: `out.rel` removed from the key);
   - **redaction**: a token-shaped string in the gate's output and in its command is absent from the stored log and from the event, with the masked text present (survived: each `redact` call removed);
   - a staged **rename** from outside into an ignored folder: the gate runs;
   - `CI` and `NODE_OPTIONS`: a changed value runs the gate;
   - an inherited `GIT_INDEX_FILE` that names another file does not change the answer.

### Non-blocking Suggestions
- Old wording: `lib/cli/emit.js:142` (rendered into `AGENTS.md`, which Codex reads in every phase), `adapters/claude-code/agents.json:44`, `docs/harness-capabilities.md:83` and `:100`, and `README.md:27` still say the evaluator re-runs the gates. `adapters/codex/prompt.md` was already changed; use the same words.
- `SPOT-CHECK FAIL <id> the recorded pass was on other code` is also printed when the code is the same but the pass was not reusable (`reuse: false`, reuse switched off, an earlier failure). "no reusable pass on this code" would be true in every case.
- `run-gate.sh` reads the command from `gates.json` and `plan` then reads the file again for the key. A sync between the two could store a pass of the old command under the new one. The window is milliseconds; handing the command to `plan`, or comparing it, would close it.
