## Skeptic Report — final gate (round 2, skeptic-final-4.md)

Reviewed head `fb327720d43b31a28aa5ade59bf73a7c6b5a93a9` against base `19b076f69931e9bfa4b2c4ec5262a2f6f4b96e5c` (resolved live with `resolve-review-base.sh`). `verdict-findings.cjs round` answers `ROUND 2`, one earlier refusal (`skeptic-final-2.md`), `SINCE 32585c21`, `NOW a96c092a`. The previous confirmation was of `ac168292`.

### What I verified (with evidence)

- **Spawn guard and tree:** `assert-cwd.sh` answered `READY`. `git status --porcelain --untracked-files=all` listed only `evaluation-7.md`, in the change folder.
- **The two merges:** read `git show --remerge-diff` of `8171dacf` and `fb327720`, and `git diff 19b076f6 HEAD` for `lib/next/`, the role files, `squash-branch.sh`, the specs and the docs. Both sides are kept:
  - `decide.js`: paired final verdicts must count and have no executor change after them; the other confirmation at slow speed and `listRun` also apply the clean rule.
  - `facts.js`: CON-341's recorded-path handling and `uncommitted`, with this ticket's shared `ownWorktree` and `onBranch`.
  - `verdicts.js`: exports both `unclean` and `executorReturned`.
  - `orchestrator.md`: CON-341's list-check wording with `--no-renames --ignore-submodules=none`.
  - `squash-branch.sh`: this ticket's listing sits under CON-238's classification and reviewed-commit comparison. Both read the same `--no-renames` staged list, and a comparison that fails counts as changed.
- **Passing verdicts in `lib/next` after the merge:** the gates (through `judge`), `finalVerdicts`, the other confirmation, `listRun`, the latest verdict in `decide` and `done.js` apply the clean rule. `listDue` requires the final gate `ok`, which applies it. The evaluator pass read in `standsWith` does not, and only selects which record-edit lists are gathered.
- **Merge fixes can fail (R1):** in a scratch copy of this head, with each fix removed in memory by a preload script that fails if the text to replace is absent:
  - without `--ignore-submodules=none` in `uncommitted`, `next-run` fails 1 of 18;
  - without the clean check in `done.js`, `next-decide` fails 2 of 69;
  - without the unread answer in `planning.js`, `next-run` fails 1 of 18.
  Unchanged, `next-decide` 69, `next-run` 18 and `verdict-clean` 28 pass.
- **Rendered copy:** each changed file under `core/scripts/` differs from `scripts/concertino/` by one line, the sync header.
- **Gate:** `run-gate.sh CON-352 test` answered `REUSED` for this commit; the log ends `224 of 224 files passed, 0 failed, 0 not run`, `exit status: 0`. The spot check ran the suite again: 224 of 224, `SPOT-CHECK PASS test`.
- **Published folder:** a search of the change folder for home paths, the user name and other projects' ticket numbers found nothing.

### Acceptance criteria

| Criterion | State |
| --- | --- |
| Every verdict says whether the worktree was clean; a gate refuses an unclean or unrecorded one | Met: `emit-event.sh` with `verdict-findings.cjs` records it, `gate-verdicts.cjs` `passProblem` refuses; kept through both merges. |
| The plan says what happens to runs under way | design D4 and `core/scripts/README.md`. |
| A git command that fails silently fails the check | `silent-git.test.sh`, in the passing suite; the unreadable planning document is now "cannot tell". |
| Both names of a renamed file have to be declared | `squash-branch.sh` `--no-renames`; scenario 24.1 and 24.2 pass. |
| A staged submodule move has to be declared | `--ignore-submodules=none`; scenario 24.3 and 24.4 pass. |
| Each has a test that was red first | Recorded in skeptic-final-1.md and evaluation-4.md; the merge-added checks shown able to fail above. |

The owner's answer on `core.fileMode` and `core.symlinks` was not reopened. UI: none configured.

### Verdict: CONFIRM

### Fix before merge

- `openspec/changes/archive/2026-12-31-safer-review-records/design.md` (line 90): replace the sentence ``` `lib/next/facts.js` also gets `--ignore-submodules=none` on its `status`, so its "dirty" agrees with the gates. ``` with: ``` `lib/next/facts.js` also gets `--ignore-submodules=none` on its `status`, so a submodule that `.gitmodules` says to ignore counts there too. That status only decides what `next` runs: what a verdict records and what the gates count is D1's measurement. ``` Since CON-341 merged, that status leaves out every change folder except spec deltas, so it does not agree with the gates in general.

### Non-blocking notes

- `core/scripts/triage-followup.sh:146` still turns a failed `git diff` into an empty list. design.md D5 names it as not a check; unchanged here, nothing filed.
