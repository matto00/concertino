## Skeptic Report: design gate (round 1, skeptic-design-1.md)

Reviewed at HEAD 1bf85896579eb0cbd8fa04e7eaf4173f6fd01625 plus the uncommitted change directory.

### What I verified (with evidence)

- **uutils fault: true.** `gh api repos/uutils/coreutils/issues/15697` describes it for 0.10.0 on Ubuntu 26.04, with the same table (005 becomes 512, 050 becomes 501). `%N` is correct there. CI logs of runs 49706688500 and 47277265927 show `Image: ubuntu-26.04`.
- **-831: reproduced through the real `assert-phase.sh`** with a stub `date` (.095123456, then .120): `"duration_ms":-831`.
- **The same stub gives -831 through the real `start-servers.sh`** (reuse branch, local listener), with `status` pass. Each script calls the clock twice, and `emit-event.sh` calls it a third time.
- **Where CI really fails.** See change request 1. All four red main runs fail in `start-servers.test.sh`, not in `assert-phase.test.sh`.
- **The fault fits the timing of the failures.** In every failing log the gate runs at about .05 to .2 of a second.
- **`EPOCHREALTIME`.** On bash 5.3 with compiled locales: de_DE gives a comma, fa_IR a dot, ps_AF a single stray byte (octal 331). Stripping non-digits gives 16 digits in all three. An inherited environment value is ignored by bash 5. After `unset` it is an ordinary name.
- **`BASH_ENV` trick: works**, in the script, in `$(...)` and in a child script.
- **`lib/` reaches consumers.** `copyAssets` walks `core/scripts` recursively, the manifest lists every rendered path, and `setup-worktree.sh` copies that list.
- **Clocks.** A grep over the tree finds no millisecond clock missing from D4.
- **Readers.** D5 does not mention the readers in `hooks/fleet-pane/*.ts`. They treat `t` as a number, so the conclusion holds. No reader depends on the digit count.
- **Spec.** `openspec validate ms-clock-wrong-digits --type change`: valid.

### Verdict: REFUTE

The fix (D1 to D3) is sound and should stay. Two statements in the artifacts are false, and each leaves a hole in the proof.

### Change Requests

1. **The design and the red test name the wrong script for the red main.** `gh run view <run> --log-failed` for main runs 47035115043, 47287347483, 49677096975 and 49706688500 shows `FAIL duration_ms non-negative` under the `start-servers.sh` heading, after `136 passed, 0 failed` for assert-phase. It is the reuse-branch check at `test/scripts/start-servers.test.sh:77`. Only PR run 47277265927 attempt 1 failed in `assert-phase.test.sh` (line 74). The check has the same name in both suites, which is how the ticket got it wrong. Required:
   - `design.md` Root cause: state both failing sites, with the run numbers, and say that the ticket's attribution is wrong for main.
   - `design.md` Testing and `tasks.md` 1.1: add the same fixed-instant end-to-end red case for `start-servers.sh` (reuse branch, -831 before the fix, 25 after) and put it in `evidence/red.txt`.
   - `specs/gate-telemetry/spec.md`: add the matching `start-servers.sh` scenario.
   - Task 3.2: the mutation "a `%3N` call put back in one script" must also be run on `start-servers.sh`.

2. **"A missed fixture ... the full suite shows this" (Risks) is false for `emit-event.test.sh`.** I applied the planned change in a scratch clone and left the fixtures alone. `harness-identity`, `instrumentation-digest`, `answer.test.js` and `cli-help-flags.test.js` go red, but `emit-event.test.sh` still reports 244 passed, 0 failed. Its copies at lines 614 and 662 then write `{"t":,"kind":...}`, which is not JSON and which `lib/ui/store.js` drops, with exit code 0. D1 is also inexact: `emit-event.sh` without `lib/auditor-lease.sh` still writes a valid event today, so for this script a partial deployment does work. Required:
   - Correct the Risks line and the D1 sentence.
   - List the fixtures in task 2.5: `emit-event.test.sh` 614 and 662, `harness-identity.test.sh` 98, `instrumentation-digest.test.sh` 31, `cleanup.test.sh` 89 to 94, `test/answer.test.js` 31, `test/cli-help-flags.test.js` 42.
   - State what `emit-event.sh` does when `lib/now-ms.sh` is missing. Either decide that a corrupt line is acceptable and say so, or never write a line with an empty `t`. Add one check for the chosen behaviour.

### Non-blocking notes

- The guard says "`%3N` clock call". Define the pattern: the helper's own comment will mention `%3N`, and so may corrected comments.
- `core/scripts/README.md` has no section for `lib/` files. They appear only inside the `check-pr-mergeable.sh` row. Task 2.3 should say where the text goes.
- "Costs no process": `$(now_ms)` still forks a subshell. "Starts no program" is exact.
- `cleanup.sh` 659 and 695 use a local variable also called `now_ms`. Bash keeps the two apart, but renaming it would avoid confusion.
- The comment at `lib/ui/screens/drilldown.js` 54 (durations quantised to whole seconds) is already stale. It is not part of this change.
- CI cancels the other matrix leg on failure, so check the host line in both legs of the PR run.
