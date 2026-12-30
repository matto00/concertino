## Skeptic Report — final gate (round 2, skeptic-final-2.md)

Reviewed HEAD `04ad6a3adcd3f24eb3ad9d27ac709a26ba027278` against the live review base `1b968bcf310ded7f299a31f4fbb8e4bc92edc202` (current `origin/main`).

### What I verified (with evidence)

- Read ticket.md, proposal.md, design.md, the spec delta, `skeptic-final-1.md`, `evaluation-2.md`, the diff of the scripts, docs, schema and tests, and the fix commit `1dfabf3`.
- **The round 1 change request is fixed.** My own probe (stand-in `npm`, throwaway project, run with the scripts of HEAD and, as a control, of `001bbae`):
  - Cache-only `node_modules`, unnamed: HEAD warns; `001bbae` is silent.
  - Cache-only, named: HEAD replaces it and the listed package is present, with no nested `node_modules`; `001bbae` says "already present" and the package stays absent.
  - A re-run installs nothing.
  - A link to an outside folder that holds only dot entries: the link is removed and replaced, and the outside folder is left intact. A dangling link is replaced too.
  - A folder with a non-dot entry is kept, as the spec says.
- `pkg_missing`, the unnamed-folder warning and `refresh_modules` in `stack.sh` use the same presence test (`core/scripts/lib/worktree-packages.sh`, `pkg_present`). Spec, design decision 2 and `docs/config-reference.md` say what the code does.
- **Tests.** One `npm test` run exited 1: the Node tests (5130 passed, 0 failed) and the shell suites passed up to `standalone-triage-render.test.sh`, which reported 29 passed, 1 failed ("github: emits ticket.filed"). The change touches neither that test nor the role files it renders. The text printed with the failure contains the string the test looked for, so it was a false negative. The same suite then passed 4 times of 4 (30/30). I then ran all 31 suites from that one to the end of the chain, each by itself: 31 exit 0, including `stack.test.sh` (148/0), `merge-pr.test.sh` (320/0) and `worktree-packages.test.sh` (85/0, with cases 11.1 to 11.9).
- **Acceptance criteria.**
  1. Named folders are installed or setup fails: the loop in `core/scripts/setup-worktree.sh` with `pkg_populate` and `pkg_install`, and `pkg_missing` for a folder with no lock file. Times are written down in `docs/config-reference.md`.
  2. Lock file: `npm ci` only, with a backup, compare and restore in `pkg_install`.
  3. No npm: a folder that is not an npm folder gets a note only, and pnpm, yarn and bun lock files stop the missing-folder failure (suite above).
  4. Guard: `write_scratch_guard` writes it only where git ignores it and never over an existing file.
- The added lines of the diff hold no local machine path and no name of another project (the path pattern does find a planted line). No closing keyword for a ticket in the commit messages. `git status` shows only the uncommitted `workflow-state.md`.
- Not re-run this round: the read-only installed-tree check against a real project (the `check` mode is unchanged since round 1) and the timing measurements.
- UI review: none configured.

### Verdict: CONFIRM

### Non-blocking notes

- `test/scripts/standalone-triage-render.test.sh` failed once under load. It runs with `pipefail` and pipes `printf` into `grep -q`, which can report a failure when `grep` exits early. I infer this is the cause; I did not reproduce it. It is not part of this change, and a CI run could hit it.
- The new cache-only condition in `refresh_modules` has no case in `stack.test.sh` (also noted by the evaluator).
- After `npm ci`, `pkg_install` still checks only that the folder exists, not `pkg_present`. I did not observe `npm` leaving a cache-only folder with exit 0.
