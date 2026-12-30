## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed `cc2cf6fd80fdbc2cab0c4a8fc628742466da7479` against `origin/main` (`e525fc82`).

### What I verified (with evidence)
- Gate `test`: my call reused the recorded pass; I opened its log (195 of 195 files, exit 0). Spot check: `SPOT-CHECK PASS test`, a fresh run, 195 of 195 files, 680.1s.
- AC1: the adapters, the Ollama example, the `harness:` label and the tracked `.codex/`, `.opencode/`, `.cursor/` files are deleted in the diff. The specs part is not complete (change requests below).
- AC2: the role and renderer diffs delete the Codex/OpenCode branches. `git grep -iE 'codex|opencode|ollama'` outside history and tests hits only `.gitignore`, `lib/removed.js`, `docs/config-reference.md` and `docs/dashboard.md`. A scratch sync of this repo's cleaned config rendered none of those words.
- AC3: on a scratch copy of the main checkout's config, `sync`, `diff`, `doctor`, `migrate`, `update` and `validate` exit 1 and name lines 4, 5 and 95-105; the file's checksum is unchanged. Following those instructions literally gives a config that validates and syncs. `update` refuses to add `harnesses=codex`, `models.codex`, `modelTiers.opencode`, `providers.ollama` and a `codex` launch command, leaving the file unchanged. `--harness` with any other value is refused by `sync`, `diff` and `eject`. Edge shapes (string value, one-line objects, a full-path binary) give workable messages.
- AC4: not doable before merge except the scratch render, recorded in `render-proof.md`. The PR body must carry the rest, unticked.
- AC5: `package.json` keywords and the plugin manifest describe Claude Code only.
- AC6: `removed-tests.md` lists the removed files and cases; the five deleted test files are all harness or Ollama suites. The PR body does not exist yet.
- `.concertino.env`: judged from `lib/cli/render.js`. Only the harness, implemented-harnesses and Ollama gateway/direct lines are no longer written, and `git grep` finds no remaining reader of the two harness keys. I did not compare rendered env files (parked step).
- `scripts/concertino/` matches `core/scripts/` apart from the render markers. `setup-worktree.sh` and `resolve-speed.sh` diffs match D5.

### Verdict: REFUTE

### Change Requests
The living specs still require behaviour this change removes (ticket AC1 "along with their tests and specs"; design D8 "remove the requirement or scenario about a removed harness/provider and fix sentences that name one"). Each was read in the file at HEAD and checked against the code.

1. `openspec/specs/drilldown-run-cost/spec.md` is untouched by the diff. Lines 4, 19-38 require a "harness-attributed notice" and a "Non-Claude-Code run" scenario; this diff deletes that branch from `costText` in `lib/ui/screens/drilldown.js`. Line 9 also names `harnessText`, renamed to `modelText` here. Reduce the requirement to the one generic "cost not reported" state and fix the purpose line and the name.
2. `openspec/specs/agent-merge/spec.md:214-216` still says "On any harness other than `claude-code`, this check SHALL be a no-op", and lines 242-246 keep the "No-op on a non-claude-code harness" scenario. The renderer branch is deleted. Remove both, and the "the run's harness is `claude-code`" conditions at lines 219 and 224.
3. `openspec/specs/cli-shell-completions/spec.md:28-32` requires eject completion to offer `--role` and `--harness`. `concertino completion` for bash, zsh and fish no longer offers `--harness` (checked by running all three). Fix the scenario.
4. `openspec/specs/sync-provenance/spec.md:47-49` keeps a scenario for a merged-region `AGENTS.md` and `mergeMarkedRegion`. `mergeMarkedRegion` no longer exists under `lib/`, and its test is one this diff removes from `test/diff-coverage.test.js`. Delete the scenario.
5. `openspec/specs/address-failure-skill/spec.md:12` still lists `(branch/worktree/speed/harness)`; the role now says `branch`/`worktree`/`speed`. Drop `/harness`.

After these, search `openspec/specs/` again for requirements about removed behaviour that do not use the words codex, opencode or ollama; the earlier `git grep` could not find them.

### Non-blocking notes
- `core/roles/orchestrator.md:494` and `:2510` still say "a harness with no model-tier data"; `resolve-speed.sh` now reports missing `claude-code` tiers.
- `lib/ui/controllers/fleet.js:235`: comment still says "chosen harness/speed/provider".
- `concertino validate --ticket=X` now exits 0 and ignores the flag.
- PR body still owes: the removed-test list, the unticked post-merge AC4 commands, the parked env-key comparison, and the drafted `~/CLAUDE.md` paragraph.
