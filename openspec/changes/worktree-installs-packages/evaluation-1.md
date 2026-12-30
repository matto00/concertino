## Evaluation Report — EVAL_CYCLES=0 (evaluation-1.md)

Reviewed HEAD `001bbae471f9d68edde466155cc063f170c0677b` against the live review base `03f1389a774e666a8e37d944007689d74374838c`.

### Phase 1: Spec Review — PASS

Issues: none.

- AC1: a named npm folder is installed or setup exits 1 (`core/scripts/setup-worktree.sh:542-545`, `core/scripts/lib/worktree-packages.sh`, `pkg_install` and `pkg_populate`). Times are recorded in `docs/config-reference.md`.
- AC2: `npm ci` only, and a changed lock file is restored and fails the install (test 5.9).
- AC3: non-npm, pnpm, yarn and bun cases are covered (tests 7.6, 7.7, 9.1 to 9.3).
- AC4: `write_scratch_guard` overwrites nothing and keeps the guard git-ignored (tests 10.1 to 10.7).
- The settled items 4.1 to 4.4 in `tasks.md` are present in the spec, docs and code. `CONSTRAINTS` is empty.

### Phase 2: Code Review — PASS

Issues: none blocking.

Gate, run fresh here: `npm test` exited 0 (node tests 5081 passed, 0 failed; the new `worktree-packages.test.sh` reported 76 passed, 0 failed; the rendered-script drift test passed). The new tests use a stand-in `npm`.

Removal and write safety:

- `pkg_remove` removes a link without following it and refuses a parent that resolves outside the worktree (test 4.1, and the probe below).
- With an empty `linkModules`, the only new behaviour is the warning, the scratch guard and the stale-marker sweep, none of which fails setup on the paths read and tested.

Not done: I planned mutation checks of the new tests on a scratch copy. The call that would have made them was refused by the agent guard (rule `in-place-edit`), and the caller's instruction was not to resend a refused call in another form, so they were dropped. The tests' own paired cases (copied against `npm ci`, marker present against cleared) are what show they can discriminate.

### Phase 3: UI Review — N/A

No UI review is configured.

### Overall: PASS

### Non-blocking Suggestions

- `core/scripts/lib/worktree-packages.sh`, `pkg_install`: `pkg_remove` refuses a folder whose parent leads outside the worktree, but the install side has no such check. Probe with a stand-in `npm`: with `web` a link to a folder outside the worktree and `web/node_modules` named, `pkg_populate` returned 0 and wrote `node_modules` outside; `pkg_remove` then returned 1 and left it. This needs a link of that kind as a named folder's parent, and the previous loop followed it too, so it is not a regression. The same containment test before `cp -al` and `npm ci` would close it.
- `core/scripts/setup-worktree.sh:591`: the warning says tools "use the main checkout's packages". For a subfolder whose packages also resolve from the worktree's own root `node_modules`, that overstates it. "may use" would be accurate.
