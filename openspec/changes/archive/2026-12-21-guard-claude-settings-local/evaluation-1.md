## Evaluation Report — Cycle 1 (evaluation-1.md)

Reviewed commit: 5acafa55ae66ac4d328549f982266fe6e8fcd126, base 16aa5318987620b517e61d549458cd09b320ee07.
Probes used synthetic fixtures in temp dirs with a temp HOME.

### Phase 1: Spec Review — FAIL
Issues:
- AC1 and the spec scenario "Symlink and copy" are not met: several ordinary copy and move forms of the settings file are allowed (CR 1).
- The spec scenario "a copy of a template onto `.claude/settings.local.json` exits 0" fails with `-f` (CR 1).
- AC4 and design decision 7 are only partly met: new deciding lines lack mutation markers (CR 3).
- AC2, AC3, AC5 are met. AC6: recorded in design.md; the ticket comment belongs to the orchestrator.

### Phase 2: Code Review — FAIL
Gates, run here: `npm test -- --test-concurrency=3` under `nice -n 19` exited 0.
Red on base: the new test file run against the base `core/scripts` gave 103 failures of 151, and no `refused` case passed.
Rendered copies under `scripts/concertino/` are identical to `core/scripts/`.
Over-refusal probe: ordinary commands (gitignore appends, commit and PR bodies naming the file, `grep -rn foo src`, `rg foo`, `find . -name '*.js' | xargs grep`, `ls`/`test -f`/`rm`, `cat */*.json`) stay allowed. The only over-refusal found that is not intended by the design is the `-f` template copy in CR 1.
Issues: CR 1 to CR 3.

### Phase 3: UI Review — N/A

### Overall: FAIL

### Change Requests

1. `core/scripts/lib/guard-shell.cjs:522-533` (`copyExempt`): the option parsing is wrong for the new source-aware rule.
   - `-f` is in the takes-an-argument list (line 529), so the word after it is skipped. Allowed today: `cp -f .claude/settings.local.json /tmp/`, `cp -f .claude/settings.local.json src`, `mv -f .claude/settings.local.json src/`. Wrongly refused: `cp -f package.json .claude/settings.local.json` and `mv -f package.json .claude/settings.local.json`.
   - A `t` inside a short-flag cluster is not read as `--target-directory`. Allowed today: `cp -at /tmp .claude/settings.local.json`, `cp -ft /tmp .claude/settings.local.json`, `mv -vt src .claude/settings.local.json`, `cd .claude && cp -at /tmp settings.local.json`.
   - Fix: take `-f` as a plain flag for `cp`, `mv`, `ln` and `install` (check what each other listed option means per program before keeping it). Read a cluster ending in `t` (`/^-[A-Za-z]*t$/`, with the next word as the target, and the attached form) as a target directory. Add each command above to `test/agent-guard-settings.test.js`, the allowed ones included.

2. `core/scripts/lib/guard-paths.cjs:177` (`textMentionsProtected`): the new regex `[^...]*settings\.local\.json` takes quadratic time on a long run of non-delimiter characters, even when the text does not mention settings at all. Measured with `evaluate` on `python3 -c "d = '<100,000 A>'"`, `bash -c "echo <100,000 A>"` and a command that fails to parse: about 6.3 s each, against 9 to 23 ms on base. The function alone takes 15 s at 160,000 characters. A guard that stalls on a large inline script delays every such call, and if it passes the hook's time limit the call is not judged at all, env files included.
   - Fix: make the scan linear, for example split `text` on the same delimiter class and test only the pieces that contain `settings.local.json`. Add a test with a 200,000-character token and a generous time bound.

3. Add `guard-mutation:` markers and cases in `test/agent-guard-mutation.test.js` for the new deciding lines that have none:
   - `core/scripts/agent-guard.cjs:61` (Read and Grep path) and `:65` (symlink target). The env equivalents on the neighbouring lines are marked (`env-file-read-tool`, `symlink-target`).
   - `core/scripts/lib/guard-paths.cjs:156` (the shell word route in `protectedIn`) and `:179` (the free-text and parse-failure route).
   The existing tests already go red when these lines are disabled, so only the markers and cases are missing. Each marked line needs exactly one `if (`.

### Non-blocking Suggestions
- `cp .claude/settings.local.json $D/` is allowed because the unresolved destination counts as protected. The spec says a copy is allowed only to a protected path; either refuse an unresolved destination directory or list this as a limit in `docs/agent-guard.md`.
- `python3 -c "print('.claude/settings.local.json')"` is refused. This matches how env names are treated and needs no change.
