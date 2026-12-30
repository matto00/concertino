## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed `f8700bdb1145429d5c1f0b906292ee5fa69d7f5b` against the live-resolved base `54d4eb280a93c98cc6abc2aa207f09e976fa0c95`.

### What I verified (with evidence)

Gates, run fresh:
- `npm test` (`nice -n 19`, `--test-concurrency=2`): exit 0; node tests 5036 pass, 0 fail, 0 skipped. Shell suites in the same log end at 0 failed.
- `claude plugin test`: 270 pass, 0 fail, 5 files.
- `openspec validate driver-rulings-recorded --strict`: valid.
- Rendered `emit-event.sh` and `lib/gate-verdicts.cjs` differ from `core/` only by the sync header line.

The tests can fail (mutations on a `git archive` scratch copy, `test/rule.test.js`, 32 tests):
- driver skip removed from `gate-verdicts.cjs`: 1 fails.
- `emit-event.sh` allowed to resolve an unlogged ruling: 3 fail.
- `checkSpawned` removed from `rule.js`: 2 fail.

Acceptance criteria:
1. Policy file decides, raiser cannot set it: `lib/ask/policy.json` `driver` rules; `lib/ask/rule.js` `checkDelegated` reads only the installed package's file and matches the exact option set; `PASSING` rejects a gate-passing option whatever the file says.
2. `rule` accepts one extra round per gate per run and follow-up triage: `lib/cli/rule.js`, `checkFirstRound`. Probed: a second ruling on a new final-gate question is refused, also after a re-written `run.start`; a repeat on the answered id exits 2.
3. Everything else refused with "the owner must decide": gate-passing options, `halt`, unknown sets, the reviewer split, multi-part, form-answered (code and tests).
4. Inline refused: `checkSpawned` needs at least one `run.topology` since the last `run.start` and all `spawned`; the orchestrator role records it on each entry. This rests on the role being followed, which the docs state.
5. Told apart: drilldown, dashboard history, fleet snapshot and pane label; skeptic, evaluator, auditor and orchestrator role text.

Must not (a driver ruling clears no gate): `answersWith` skips `answer_source=driver`; no other reader in `core/scripts` or `lib` matches the passing tokens for clearance (`git grep`). `answer --channel=self-approved` is refused and no role or skill still instructs it.

Own probes on temporary projects: reasons `007`, `1e999`, `{"a":1`, `true`, quotes and backslash, injected `answer_source`, and a lone surrogate all produced parseable single events with `answer_source=driver`; an over-long reason is refused with nothing written; a traversal id is refused; a `--wait-only` on a new raise after a ruled one does not resolve from the old answer file.

Public-repository check: no local path or private project name in added lines; `docs/driver-rulings.md` states it is not a security boundary.

No UI review applies.

### Verdict: CONFIRM

### Non-blocking notes

- Stray space removals: `lib/cli/completion.js` (`rule:'Record a driver ruling',report:`, and `-a"followup-survival parked"`), `test/support/form-answers.js` export line (`git,render`).
- `core/roles/orchestrator.md`, "Refused, exit 1, nothing was recorded": the parenthetical names only the several-open and unknown-id cases, not the new "a driver ruling is being written or was never logged" refusal. The command's own message is self-explanatory.
- `concertino rule` needs an escalation id. The fleet-driver skill says `<escalation-id>` without saying where to read it (the run's `events.jsonl`).
- `run.topology` has no human label in the pane or drilldown timelines.
