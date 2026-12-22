## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed commit: bfb8c57d570f494c5a485d1f7658acc0ea78b837. Diff base (live): 16aa5318987620b517e61d549458cd09b320ee07.

### What I verified (with evidence)
- Full node suite, `nice -n 19 node --test --test-concurrency=3` over tracked `test/*.test.js`: 4624 pass, 0 fail, exit 0. Agent-guard files alone: 1823 pass.
- `test/agent-guard-settings.test.js` against a `git archive` of the base: 198 of 286 fail, so the tests are red without the change.
- The three rendered files under `scripts/concertino/` are byte-identical to `core/scripts/`.
- Own probes (synthetic fixtures, temp HOME), branch and base side by side:
  - AC1: Read and Grep tools (direct, `~`, symlinked file, symlinked directory, `.claude` target, globs), cat/less/head/jq/diff/base64/source, globs, cp/ln/cp -r, `rg .claude`, recursive grep from the root, find -exec, find | xargs, interpreter one-liners, `$VAR` and command-substitution parents, cd/pushd into `.claude`: all refused.
  - Allowed as intended: `git grep`, `ls`, `stat`, `git check-ignore`, redirect write, `.claude/settings.json`, `config/settings.local.json`, `cat *.json` in the root, a commit or PR message naming the file, adding it to `.gitignore`, the suggested `--exclude` forms.
- AC2: the route text names `[ -n "${VAR:-}" ]`. AC3: the guard is still only a PreToolUse judge. AC5: all five role files use `{{block:secretsRule}}`, which names the file, and so does the fleet-driver brief. AC6: design.md decision 9 and docs/agent-guard.md record the coverage decision. The ticket comment is the orchestrator's step and I did not check it.
- tasks.md has no unchecked box.

### The two open items
Neither needs a fix in this PR. Both should be recorded on CON-299.

1. Abbreviated long chdir options: REAL, reproduced. GNU env 9.12 accepts `env --c=d cat f`. The guard allows `env --c=.claude cat settings.local.json`, `env --ch=...`, the separate-word `env --c .claude ...`, and `make --di=.claude`. Park it: an agent does not reach these forms by accident, which is what this guardrail is for (docs/agent-guard.md). For env files the gap predates this branch (`env --c sub grep -r FAKE .` and `env --ch .claude grep -r FAKE .` are allowed on the base). For the settings file it is an incomplete new protection, not a loss. A complete fix touches both `toolDirs` (the `>= 3` threshold) and `takesNext` (the `>= 5` threshold and env argFlags). The fail-closed alternative is a new rule with its own false positives and is better designed under CON-299 than added at the final gate.
2. `env -iS grep -r K .`: REAL, reproduced, and it is also a change against the base, not only against fc5c61b (`env -iS grep -r K .` and `env -vS grep -r K .` are refused on the base and allowed now). Park it: the unclustered `env -S grep -r K .` was already allowed on the base, so the base refused the clustered form only incidentally, and `-S` is a shebang-line feature an agent does not type to search. Dropping `-S` from the value flags is not a safe one-line fix: `env -S 'cat .env'` is refused today and depends on the value being skipped. The right fix is to judge the `-S` / `--split-string` value as a command line (`env --split-string 'cat .env'` is allowed on base and branch).

### Verdict: CONFIRM

### Non-blocking notes
- Before delivery, add both items above to CON-299, with the exact forms, so the residual risk is on record. A line under "What it cannot catch" in docs/agent-guard.md (abbreviated chdir options under three letters; the value of `env -S`) would be worth adding there.
- The comment above `toolDirs` in core/scripts/lib/guard-shell.cjs says "(or a prefix of them)"; only prefixes of three or more letters are read.
- evaluation-3.md is untracked and workflow-state.md is modified in the worktree; commit them with delivery as the workflow requires.
