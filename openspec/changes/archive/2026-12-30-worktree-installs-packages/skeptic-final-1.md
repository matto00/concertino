## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed HEAD `001bbae471f9d68edde466155cc063f170c0677b` against the live review base `03f1389a774e666a8e37d944007689d74374838c`.

### What I verified (with evidence)

- Read ticket.md, proposal.md, design.md, tasks.md, the spec delta, the diff of the scripts, docs, schema and tests, and `evaluation-1.md` (as claims).
- `npm test`, run fresh: exit 0. Node tests 5081 passed, 0 failed. 6304 shell `ok` lines, 0 `FAIL` lines. `worktree-packages.test.sh` reported 76 passed, 0 failed.
- The tests can fail. In a scratch copy of the base `core` and `test` trees, with the new test files and the new library added: `worktree-packages.test.sh` reported 30 passed, 46 failed; `stack.test.sh` reported 144 passed, 4 failed, among them N6.1 and N6.2 (the new cases). The other two (H3.1, H3.2) pass in the full suite on the branch; I did not investigate why they fail in the partial copy. This is a before/after run, not mutation testing; I edited no script.
- The installed-tree check, read-only, on the three installed package folders of a real consuming project: two match, one mismatches, as the design gate recorded.
- No local machine paths or other project names in the added lines of the diff (the same pattern finds a planted control line). No closing keywords in the commit messages.
- AC2 (lock file unchanged), AC3 (no npm, pnpm, yarn, bun) and AC4 (guard) trace to code and to tests 5.9, 7.6, 7.7, 9.1 to 9.3 and 10.1 to 10.7.
- AC1 holds for a fresh worktree and does not hold for the reused worktree below.

Probe (stand-in `npm`, throwaway project): one root npm package, main checkout installed to match.

1. Setup without `node_modules` named: `WARNING . has a lock file but no node_modules ...`.
2. `mkdir -p <worktree>/node_modules/.cache/tool`, standing for a tool run in the borrowing worktree.
3. Setup again, still not named: no `WARNING`.
4. Add `node_modules` to `linkModules`, as the warning says, and run setup: `note: node_modules already present in worktree: nothing installed`, exit 0, 0 npm runs, the listed package absent.
5. `assert-phase.sh setup`: `PASS setup`.
6. Control: remove that folder and run the same setup: `installed node_modules (copied)`, package present.

The probe shows the behaviour. That real tools create such a folder (`node_modules/.cache`, `node_modules/.vite`) is my knowledge of them, not something I observed here: the consuming project had no worktrees to inspect.

### Verdict: REFUTE

### Change Requests

1. **A `node_modules` that holds only tool caches counts as installed, so the worktree still silently borrows the main checkout's packages and passes the gate.** `pkg_populate` in `core/scripts/lib/worktree-packages.sh` keeps any existing `M` (`[ -e "$2/$m" ]`), and the warning loop in `core/scripts/setup-worktree.sh` skips any existing folder (`[ -e "${WORKTREE_PATH}/${_m}" ] && continue`). This affects a worktree that ran tools before the folder was named, which is where a project adopting the fix on in-flight tickets is, and following the warning's own advice there does nothing. AC1 asks setup to install the packages "or fail clearly when they are missing".
   - Required: for a folder named `node_modules` whose lock file lists required packages, do not count one with no non-dot entry as present. Remove it with `pkg_remove` (so `cp -al` does not nest inside it) and populate it.
   - Apply the same test to the unnamed-folder warning, and to the `-e` early return in `pkg_missing`, which has the same hole for a folder with no lock file.
   - Keep a folder with real entries as it is now (no reinstall on resume).
   - Add a test for the cache-only case (named and unnamed), and narrow the spec, design and `docs/config-reference.md` sentence "a folder that is already there ... is kept". Update the rendered copies.

### Non-blocking notes

- A named folder not called `node_modules`, in an npm folder, that the main checkout lacks is never produced by `npm ci`, so each setup runs `npm ci` again. Unusual configuration.
- The evaluator's two notes (a named folder under a parent that is a link out of the worktree; "use" against "may use" in the warning) are fair and not blocking.
- UI review: none configured.
