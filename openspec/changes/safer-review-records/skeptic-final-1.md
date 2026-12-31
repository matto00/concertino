## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed head `4a3c8f2da5ee4fffe68d379cf4f62ffcfe5d5bb4` against base `05b675401e49ddabe07ea35500fd0f506551cdf9` (resolved live with `resolve-review-base.sh`).

### What I verified (with evidence)

- **Spawn guard and tree:** `assert-cwd.sh` answered `READY`. `git status --porcelain --untracked-files=all` lists only `evaluation-2.md` and `workflow-state.md`, both in the change folder.
- **Ticket:** `ticket.md` and the Linear issue agree on the acceptance criteria. The issue's submodule point is in `ticket.md` as item 4.
- **Gate:** `run-gate.sh CON-352 test` answered `REUSED` for this commit (224 of 224 files, exit status 0, 734.3 s). The spot check ran the suite again and ended `SPOT-CHECK PASS test` (224 of 224, 819.0 s).
- **Diff read:** `core/scripts/**`, `core/roles/**`, `lib/next/**`, the docs and the spec deltas. The 15 changed rendered files under `scripts/concertino/` differ from `core/scripts/` in nothing but the sync header line.
- **The new tests can fail:** in a disposable clone outside the worktree, with `core/` and `lib/` put back to the base and the tests left at the head, run one file at a time:
  - `squash-branch.test.sh`: 154 passed, 3 failed (22.1 renamed file, 22.3 submodule with `ignore = all`, 22.5 failing listing).
  - `silent-git.test.sh`: 32 passed, 34 failed, with a failing case for each changed row of design D5.
  - `check-gate-verdicts.test.sh`: 217 passed, 26 failed (W1 to W7).
  - `verdict-clean.test.js`: 0 of 16 passed. `stack-verdict-clean.test.js`: 1 of 7 passed (the one that pins unchanged text).
  - `next-decide.test.js`: 40 passed, 5 failed (the five worktree cases).

### Acceptance criteria

| Criterion | Evidence |
| --- | --- |
| Every verdict says whether the worktree was clean | `emit-event.sh` adds `clean`/`dirty` in both verdict branches (skeptic and evaluator through `reviewFields`, every other role through the `clean` mode). Caller keys `clean` and `dirty` are dropped, and unknown keys are JSON-escaped, so no other key can write them. |
| A gate refuses an unclean or unrecorded verdict | `gate-verdicts.cjs` `cleanProblem` requires `clean === true`; `judge`, `lastFinal`, `lib/next` and the stack readers use it. I searched `core/scripts`, `lib` and `hooks` for other readers of a passing verdict and found none that gates. |
| The plan says what happens to runs under way | design D4, `core/scripts/README.md` and `docs/ticket-stacks.md`. |
| A git command that fails silently fails the check | the D5 rows, each with its status checked in the diff. I searched for unchecked `git` captures, `status`, `diff` and `ls-files` reads. The ones outside D5 refuse on an empty value, or only change a message or a transcript (`test-gate-in-isolation.sh` `fixture_status` does not feed its verdict). |
| Both names of a renamed file | `squash-branch.sh` uses `--no-renames`; so does the executor's handoff listing. |
| A staged submodule move | `squash-branch.sh` uses `--ignore-submodules=none`. |
| Each has a test that was red first | the red runs above. |

- **UI:** none configured for this project.
- **Root cause:** the four gaps are stated in the ticket and design, and each has a regression test that fails on the base code.

### Verdict: CONFIRM

No blocking finding and no `record` finding.

### Non-blocking notes

- The `emit-write-status` delta's scenario "Recorded history is unchanged" speaks of logs already recorded. In a newly written log, a repeat recorded as not clean is left out of judging but still counts as a use of its report for a later emit (deliberate, and pinned in `next-decide.test.js`; the `verdict-worktree-state` delta states the wider search). The scenario could say so in a later edit.
- `evaluator.md` and `skeptic.md` say a pass "given over an uncommitted or untracked file does not count". Files in the ticket's change folder and ignored files are exempt; `core/scripts/README.md` states the exact rule.
- `workflow-state.md` in the change folder is untracked and holds a local path. It should not be committed as it stands.
