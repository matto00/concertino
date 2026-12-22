## Skeptic Report — final gate (round 3, skeptic-final-3.md)

Reviewed commit: a88179f95f3793ba13961adbdbc8a5844858a030. Diff base (live): 16aa5318987620b517e61d549458cd09b320ee07.

### What I verified (with evidence)
- Full node suite over tracked `test/*.test.js`, `nice -n 19 node --test --test-concurrency=3`: 4681 pass, 0 fail.
- The new `test/agent-guard-settings.test.js` against a `git archive` of e3c59ac: 36 of 338 fail, so the round 2 fix has red tests.
- `agent-guard.cjs`, `guard-paths.cjs` and `guard-shell.cjs` under `scripts/concertino/` are byte-identical to `core/scripts/`.
- Own probes on a synthetic git repo (fake value, temp HOME, settings file gitignored), guard verdict against what ripgrep 15.2.0 really searches:
  - Every Grep glob that round 2 listed as "allowed and read" is now refused: the bare name, `*.json`, `**/*.json`, `*.{json,md}`, `*`, `s*`, and the space and comma forms.
  - `rg -g/--glob/--iglob` with `--hidden`, `-.`, `*`, `--glob-case-insensitive`, `timeout`, `bash -c` and `cd` forms is refused.
  - `*.md,.env` and `*.md .env` are refused.
  - The routes the refusal names work: `type: json`, `*.json !settings.local.json`, `path: src` with `*.json`, and `grep -r --exclude=settings.local.json`.
- Over-refusal: allowed are `rg KEY`, `rg --hidden KEY`, `rg -g '*.json' KEY` (no hidden), `rg -g '**/*.ts'`, `rg --hidden -g '!.git' -g '*.md'`, Grep `*.ts`, `*.{ts,tsx}`, `*.test.js`, `package.json`, `*.lock`, `git grep` and `git commit`.
- AC1 to AC5: the earlier rounds' traces hold, and the round 2 gap in AC1 (Grep tool and globs) is closed. AC6: design.md decision 9 records the decision. I did not check the ticket comment (orchestrator step).

### Verdict: CONFIRM

### Non-blocking notes
1. Add to CON-299: `rg --files --hidden -g '*.json' | xargs grep KEY` is allowed and reads the file, because `--files` is skipped as a name listing. It takes `--files`, `--hidden`, a positive glob and an `xargs` reader together. The usual forms (`rg --hidden -g`, `find | xargs`, `rg --files -uu | xargs cat`, `rg -l ... | xargs cat`) are refused.
2. Add to CON-299: `git grep --untracked --no-exclude-standard KEY` is allowed (deliberate flags).
3. Over-refusal, for CON-299: Grep `src/**`, `src/**/*`, `test/*`, `src/*.json`, `config/*.json`, and shell `rg -g '**/*.json'` or `rg -g 'src/**'` without `--hidden`, are refused although rg does not read the file. The first group is documented in design decision 3a. For the shell pair, `globsReachHidden` counts a `**` segment as matching `.claude`. The refusal names a way out, and `path` narrowing also works but is not mentioned in the message.
4. The residuals already accepted (copy then move, case-insensitive filesystems, abbreviated chdir options, `env -S` values) are listed in docs/agent-guard.md. Record them on CON-299.
