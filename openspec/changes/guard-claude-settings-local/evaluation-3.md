## Evaluation Report — Cycle 3 (evaluation-3.md)

Reviewed commit: bfb8c57d570f494c5a485d1f7658acc0ea78b837. Probes used synthetic fixtures in temp dirs with a temp HOME.

### Phase 1: Spec Review — PASS
Issues: none blocking. The three second-review findings are fixed:
- `-T`, `ln -n`, `cp --parents`, `rsync -R`, backup and exchange options are read when judging where a copy lands.
- rg excludes with a slash are matched against the path built from the operand: `rg K sub/.claude -g '!.claude/**'` is refused, `-g '!sub/.claude/**'` is allowed.
- `-C`/`-D` are read inside clusters: `sudo -nD`, `sudo -ED`, `make -sC` and `tar cfC` are now refused when they reach the file.

### Phase 2: Code Review — PASS
Gates, run here:
- `node --test --test-concurrency=3` under `nice -n 19`: 4624 of 4624 passed.
- Shell suites under `nice -n 19`: all passed. `start-servers.test.sh` failed 4 reuse-path assertions on the first run and passed 38 of 38 when rerun alone. The branch touches neither that script nor its test, so this looks flaky. The chain was rerun from the suite after it to the end and exited 0.
- The new test file run against `fc5c61b` gave 40 failures of 286.
- Rendered copies under `scripts/concertino/` are identical to `core/scripts/`.

Wrapper parse change: old and new decisions were compared over every one- and two-letter flag cluster for each wrapper, with `.env`, settings-file, recursive-grep and environment-dump commands. Decisions change only where a cluster ends in a value-taking flag, and they move both ways in step with getopt: the next word is now the value, so the command after it is judged. `xargs -0rn 1`, `timeout -vs KILL 5`, `nice -n 19`, `sudo -Hu postgres` and `env -iC src` before a reader are refused. The one exception found is suggestion 1.
Ordinary commands: `cp`, `mv`, `ln`, `ln -sfn`, `install` and `rsync` forms, unquoted-variable copies not involving the file, template copies onto `.env` or the settings file, `tar`, `make` and `rg` with ordinary excludes stay allowed. `cp -b <template> .claude/settings.local.json` is now refused, as the design intends for a backup of the file.

### Phase 3: UI Review — N/A

### Overall: PASS

### Non-blocking Suggestions
1. `env -iS grep -r K .` was refused at `fc5c61b` and is now allowed, because `-S` in a cluster now takes the next word as its value although `env -S` runs that value. The unclustered `env -S grep -r K .` was already allowed before this commit. Judge the `-S` value as part of the command, or list it as a limit.
