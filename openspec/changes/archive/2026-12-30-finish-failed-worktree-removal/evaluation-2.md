## Evaluation Report — EVAL_CYCLES=1 (evaluation-2.md)

Reviewed commit: 86a1db87f039823d25e341426254e2eb10e0b5be, against base b49638d4348674437d8c01500d0deaf8849be710.

### Phase 1: Spec Review — PASS

Issues: none.

- Change request 1: done. The fallback refuses any mode `160000` path that exists and is not an empty directory, and a failed `git ls-files -s`. It also refuses a tracked file with a `filter` attribute and overrides status-hiding git settings.
- Change request 2: done. Both reproductions have cases, the rule is in `design.md` condition 4 and the spec delta, and the rendered copy differs from the core script only by the sync header.
- The cases stated as not closed are consistent with the spec and the ticket. Ignored content (including a nested repository under an ignored path) is excluded by the spec's "Ignored files do not count" and is the ticket's own leftover. Line-ending, `ident` and `working-tree-encoding` differences are not changes by git's definition. A hand-made `.git` folder's contents are never listed by git. Work files beside such a folder inside a tracked directory are still listed (probed).
- `CONSTRAINTS` is empty. No scope creep, and no local machine paths in added lines.

### Phase 2: Code Review — PASS

Gate: `test` answered REUSED. The stored log records `npm test` on commit 86a1db87, 200 of 200 files passed, exit status 0.

- `test/scripts/cleanup-worktree-removal.test.sh`, run fresh: 492 passed, 0 failed.
- The same test file against the previous script (2cf58e3, scratch copy): 410 passed, 82 failed. The failures are the new cases, both submodule reproductions among them. The 9 further mutants the executor reports were not re-run.
- Every new refusal path sets `WT_UNSAFE` and returns 1, so a failed read cannot reach `rm -rf`.
- Status overrides, probed in scratch repositories: `fileMode`, `fsmonitor`, `untrackedCache`, `trustctime` and `checkStat` only make `status` look harder. `core.symlinks=false` and `core.ignoreStat=true` open no hole (the latter is caught by the `ls-files -v` check). One narrow exception for `ignoreCase` is listed below.

### Phase 3: UI Review — N/A

No UI review is configured and the change has no UI.

### Overall: PASS

### Non-blocking Suggestions

- `core/scripts/cleanup.sh`, `_wt_precheck`: forcing `core.ignoreCase=false` can also make `status` report less. Reproduced: with `core.ignoreCase=true`, `*.log` plus `!keep.log` in the ignore rules and an untracked `KEEP.log`, a plain `status` lists the file and the hardened call does not. It needs that setting (hand-set on Linux) and an ignore negation that differs in case from the file, so it is very unlikely. Running `status` both with and without this one override, and requiring both to be clean, would close it.
- No case covers the `core.untrackedCache` and `core.checkStat` overrides (already stated in `changed-files.md`).
