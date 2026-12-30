- `core/scripts/cleanup.sh` — a failed worktree removal is deferred past the fast-forward; guarded `rm -rf` fallback (design decision 2); no branch deletion and no `run.end` while the folder remains
- `scripts/concertino/cleanup.sh` — rendered copy of the above (`concertino sync`)
- `test/scripts/cleanup-worktree-removal.test.sh` — new: scenarios and unmet conditions, in scratch repositories
- `test/scripts/cleanup.test.sh` — one assertion reversed to match the new spec: `main` is now fast-forwarded when the folder remains

## Root cause

`cleanup.sh` removed the worktree through `run_git`, whose failure path exits at once, before the fast-forward.
Probe: the "real failure" case of the new test (a folder without write permission in the worktree): git unregisters
the worktree, fails, and leaves the folder.

## Mutation check

One-line mutants of `cleanup.sh`, applied with `git apply` to scratch copies, each run against the new test.
29 mutants; 26 turned a case red on the first run. Of the three that did not:

- the nested-worktree check before the removal and the `mountinfo` read check were each masked by a second check;
  a case was added for each, and both mutants now turn the test red;
- removing `return 1` after an uncommitted change stays green: `WT_UNSAFE` is still set, and that alone blocks the deletion.

Run 2 (evaluation-1): the fallback also refuses a non-empty submodule folder and a tracked `filter` attribute, and
overrides status-hiding git settings (design condition 4). The new cases fail against the previous script
(both submodule reproductions among them); 9 further mutants, applied the same way, each turn the test red.
No case covers the `core.untrackedCache` and `core.checkStat` overrides.

Not covered by a case: a path that holds the main checkout (repository derivation refuses it first), a failing
`mktemp`, and a failing holder probe.
