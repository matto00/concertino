## Evaluation Report — EVAL_CYCLES=1 (evaluation-4.md)

Reviewed: `e904fa0533b1598dd4ec4aed455cc02fbba521f7` against `origin/main` (`292b6dd7`, includes CON-328).

### Phase 1: Spec Review — FAIL

Issues:

- AC6 ("The PR lists every test it removes") is not met. `removed-tests.md` says it holds every test case present at
  the base and absent now. It does not: see change request 1.
- AC1, AC2, AC5: `git grep -iE 'codex|opencode|ollama'` outside history and tests matches only `.gitignore`,
  `lib/removed.js`, the refusal text in `docs/config-reference.md` and `docs/dashboard.md`, the `claude-code-only`
  spec and two dated audit documents. The two merges of `main` brought no harness branch back that this search or the
  diffs show.
- AC3: covered by `test/removed-config.test.js` in the gate run. I did not repeat it by hand.
- AC4: the post-merge parts cannot be done before the merge. The PR lists them unticked.
- `openspec validate --specs`: 149 passed, 0 failed.

### Phase 2: Code Review — PASS

- Gate `test`: `REUSED` answer. The log (`test-1798713795002-2874614.log`) is for commit `e904fa05` and ends
  "218 of 218 files passed, 0 failed, 0 not run", exit status 0.
- All changed test files that exist at the head exit 0 when run on their own from an export of `e904fa05`.
- Merge `b26c39f0`: the combined diff keeps CON-328's "Fix before merge" sentence and the new `report rounds` flags
  and drops the harness text. `e904fa05` changes one test comment and two change documents.
- Merge `f879d411`: I read the first part of its combined diff (manifests, README, orchestrator role, form-answers,
  config reference, completion, diff), not all of it. The rest rests on the gate and the search above.
- Tracked `scripts/concertino/` copies equal `core/scripts/` apart from the sync header line.
- `lib/cli/agent-guard.js` changes; the caller states the owner approved removing the Codex and OpenCode parts. I did
  not check that approval, as instructed.

### Phase 3: UI Review — N/A

No UI review is configured.

### Overall: FAIL

### Change Requests

1. [proof] `removed-tests.md` omits removed test cases, so its first sentence ("Every test case present at the base
   commit (`292b6dd7`, origin/main) and absent now, by file and name") is false and AC6 fails.
   - How to see it: run these files from exports of `292b6dd7` and `e904fa05` and compare the `ok` names. 166 names
     present at the base and absent at the head are not listed:
     - `test/scripts/auditor-render.test.sh`: 82 (`d.1` to `d.47` for `.codex` and `.opencode`, for example
       `d.1 .codex auditor runs merge-pr.sh with the audited head`). The section lists only five `a.*` / `d.0` cases.
     - `test/scripts/assert-helpers.test.sh`: 43 (the `has` / `hasnt` / `lacks` self-tests of the five removed test
       files, the `has_str` and `harness_of` cases, and `discovered 44 file-form assertion helpers`). Only a prose line
       about `harness_of` mentions this file.
     - `test/scripts/run-gate.test.sh`: 20 (`.codex/roles/...` and `.opencode/agents/...` cases, for example
       `.codex/roles/concertino-executor.md calls test`). No section.
     - `test/scripts/codex-ollama-render.test.sh`: 10, the `check_eq` cases (`speeds.json ...` and `resolve-speed: ...`,
       for example `resolve-speed: routed codex executor is the Ollama model`). The section lists only the other cases.
     - `test/long-command-timeouts.test.js`: 6 (`codex:` and `opencode:` cases). No section.
     - `test/design-gate-prior-reports.test.js`: 4 (`codex:` and `opencode:` cases). No section.
     - `test/scripts/rendered-copy.test.sh`: 1 (`1.2 sync created 116 files (sanity: a real render)`, a count in the
       name). No section.
   - Cause to fix: the names are built in loops or printed by helpers (`check_eq`), so a reading of the source misses
     them. Regenerate the list from run output of both trees, not from the source. My comparison covered only test
     files that differ between the two commits; compare unchanged files too.
   - Then update the list in the PR body, which still has the older list (base `fcdc6b5`) and lacks the same names.

### Non-blocking Suggestions

- The PR body also needs the new base and test count (it says 197 of 197; this head ran 218 of 218) and a new gate
  table. `workflow-state.md` already plans this.
- `lib/config.js`: the reworded old-shape `models` error lost a space ("by role:models.orchestrator=").
- `config/concertino.schema.json`: two descriptions still say "per harness".
- CI on `e904fa05` when last read: `part (16, 1)` and `part (22, 1)` passed, the other two were still running.

### Process notes

- One call of mine was refused by the agent guard (rule `in-place-edit`): a `node -e` that would have written copies
  of two scratch scripts. I did not reshape it. I wrote the two scratch files with the Write tool, the route the
  refusal names.
- No `.concertino.env` file was rendered for comparison, opened or compared.
