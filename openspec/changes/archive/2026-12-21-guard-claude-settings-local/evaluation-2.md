## Evaluation Report — Cycle 2 (evaluation-2.md)

Reviewed commit: fc5c61b73703ee67e5aa916a85b85b04b0dfacb1. Probes used synthetic fixtures in temp dirs with a temp HOME.

### Phase 1: Spec Review — PASS
Issues: none blocking. Cycle 1 change requests 1 to 3 are resolved: the `-f` and `-at`/`-ft`/`-vt` copy forms are judged correctly in both directions, the free-text scan is linear, and the four missing mutation markers have cases.
- S1: reads, searches, copies and moves through a symlinked directory, and copy, move and link of a `.claude` directory holding the file, are refused. `cp -r .claude backup/` (existing directory) is allowed.
- S2: `sudo -D`/`--chdir`, `tar -C`/`--directory` (clusters included) and `make -C`/`--directory` are tracked. See suggestion 1 for two cluster forms.
- S3: rg excludes are matched against the file name or path; `!*.claude*`, `!.claude` and `!x.claude` no longer count as leaving the file out.
- S4: a `cd` in `bash -c`, a shell heredoc or `find -exec` does not carry over; `eval` does.

### Phase 2: Code Review — PASS
Gates, run here: `npm test` under `nice -n 19` exited 0 (node tests 4556 of 4556, last shell suite 197 of 197).
- The `--test-concurrency=3` flag given to `npm test` is appended to the last shell script and never reaches `node --test`, so the node tests ran at the default concurrency (both cycles).
- `test/agent-guard-render.test.js` stalled for about 10 minutes in `concertino doctor`, waiting on its `npx playwright --version` child. I stopped that child (started by my own run) and the suite then finished. This looks environmental: this change does not touch `doctor`.
Red on the previous commit: the new test file run against `5acafa5` gave 54 failures of 229.
Rendered copies under `scripts/concertino/` are identical to `core/scripts/`.
Slow paths: 100,000-character tokens take 12 to 40 ms (about 6 s in cycle 1); 10,000-word commands take under 300 ms with realpath following; 10,000 bare mentions of the file name take about 330 ms. No problem found.
Over-refusal: `cp * backup/`, `mv * src/`, `cp -r * /tmp/x`, `cp -r . /tmp/x`, `make -C src test`, `tar -C src -czf`, `sudo -D /tmp ls` and commit messages naming the file stay allowed. `cp *` and `mv *` are refused only when the glob also matches a symlink to `.claude`.

### Phase 3: UI Review — N/A

### Overall: PASS

### Non-blocking Suggestions
1. `make -sC .claude show F=settings.local.json` and `sudo -ED .claude cat settings.local.json` are allowed: the `-C`/`-D` flag is not read inside a short-flag cluster (`core/scripts/lib/guard-shell.cjs`, `commandDirs`). Accept a cluster ending in the flag, or list it as a limit.
2. `rsync -a --exclude=settings.local.json .claude/ /tmp/x` is refused although the exclude leaves the file out.
3. `mv link link2`, where `link` points at `.claude`, is refused although renaming a symlink moves no content.
