## Evaluation Report — EVAL_CYCLES=0 (evaluation-1.md)

Reviewed: `12e4d8ed018aa79991998e22e82e8651451a6489` against `origin/main` (`e525fc8`).

### Phase 1: Spec Review — FAIL

- AC1 is nearly met. One piece of the removed per-ticket `harness:` label path is left behind (change request 1).
- AC2: no Codex or OpenCode branch is left in `core/roles` or in the renderer (read from the source diff).
- AC3: verified on scratch configs. `sync`, `diff`, `eject`, `migrate`, `update` and `doctor` exit non-zero and leave
  the file unchanged for multiline, single-line, only-removed-entry, trailing-key and launch-command shapes. The
  `validate` messages name the line or line range and the comma to drop. `update harnesses=codex` and
  `update providers.ollama.baseUrl=x` are refused; `sync --harness=codex` and a bare `--harness` are refused.
- AC4: the parts on the real checkouts are after the merge, as `ticket.md` says. The PR body must list them with exact
  commands and leave them unticked.
- AC5: the package keywords are done. One README line still calls the core harness-neutral (change request 2).
- AC6: a script comparing test names found 231 JavaScript cases removed or renamed, all listed in `removed-tests.md`.
  Shell case names were not compared by script.
- PR body still owes: the removed-test list, the post-merge commands, the draft `~/CLAUDE.md` wording.
- Tasks are marked done and match the diff. No scope creep found. `openspec validate` passes for the change and for all
  138 specs. No non-retired constraints.

### Phase 2: Code Review — FAIL

- Gate `test`: `run-gate.sh` answered `REUSED`. The log it names records `npm test` on this commit, 195 of 195 files
  passed, exit status 0.
- `lib/ui/harness.js` against the version on `origin/main`: `addressFailureCommand`, the launch template,
  `launchSpecForChoices` and `sessionNameFor` behave the same (the control-character class is now written with escapes
  and covers the same range). `withSessionName` now decorates only a command whose first word is `claude`, which is the
  only real Claude Code binary.
- The speed-value fix (`12e4d8e`): `withSpeedFlag` writes only `fast` or `slow`, and two tests cover it.
- `setup-worktree.sh` argument shift and the old 4th argument, `resolve-speed.sh`, and the permission check that is now
  unconditional in `merge-pr.sh` and `merge-stack.sh` match design D4 and D5.
- Tracked `scripts/concertino/` copies equal `core/scripts/` apart from the sync header line.
- Dead code is left over (change request 1).
- Parked, not verified: my own before/after render of example configs was refused by the agent guard (rule
  `env-file-read`; the diff command named the rendered env file in an exclusion). It was not retried in another form.
  Render parity was judged from the source diffs of `core/` and `lib/cli/`, and from the executor's `render-proof.md`,
  which I did not reproduce. The `.concertino.env` change was judged from `renderEnv` only: the lines removed are the
  harness, gateway and `ANTHROPIC_*` ones.

### Phase 3: UI Review — N/A

No UI review is configured.

### Overall: FAIL

### Change Requests

1. Remove the code that only served `concertino validate --ticket`, which this change removes. `git grep
   fetchOneTicket -- lib bin` finds only definitions, the dispatcher and exports, with no caller:
   - `lib/ui/ticket-provider.js:170-180` and the export at `:193`
   - `lib/ui/linear.js:328-350` (function and comment) and the export at `:628`; also the comment at `:138-139`, which
     still describes `validate --ticket` and the `harness:` label, and the reference at `:353`
   - `lib/ui/tickets/local.js`: the function and its comment from `:292`, and the export at `:357`
   - their cases in `test/linear.test.js` (from line 677) and `test/tickets-local.test.js` (from line 272), each added
     to `removed-tests.md` under the removed `harness:` label check

   `test/cli-report.test.js:108-111` asserts that `report.js` never calls it; keep or drop that assertion, whichever
   keeps the test meaningful.
2. `README.md:39`: change "harness- & project-neutral source of truth" so it no longer claims harness neutrality (for
   example "project-neutral source of truth").

### Non-blocking Suggestions

- `openspec/specs/delivery-commit-wait/spec.md:40`: the scenario title "Rendered for any harness" is stale.
- `ROADMAP.md` still describes a METRICS cut by harness and launch presets that save harness and provider.
