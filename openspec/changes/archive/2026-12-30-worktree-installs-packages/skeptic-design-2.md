## Skeptic Report — design gate (round 2, skeptic-design-2.md)

### What I verified (with evidence)
- Re-read ticket.md, proposal.md, design.md, tasks.md, the spec delta and skeptic-design-1.md (`prior-reports.sh`: `READY count=1`).
- Read the current `linkModules` loop, hooks and `run.start` emission in `core/scripts/setup-worktree.sh`, `refresh_modules` and `cmd_build` in `core/scripts/stack.sh`, the start of `core/scripts/assert-phase.sh`, the setup and resume text in `core/roles/orchestrator.md`, and the module tests in `test/scripts/stack.test.sh`.
- `git check-ignore -v .concertino/scratch/package.json` in this repository: covered by `.gitignore:4`.
- A new file under `core/scripts/lib/` is picked up by the recursive script listing in `lib/cli/emit.js`, so no `render.js` change is needed for it.
- No tests were run (design gate).

### Stated selection criterion
"**Reuse `worktree.linkModules`; no new setting.** It is \"the places the project names\". A second setting would need merging rules and would collide with the config files two open PRs are changing." (design.md decision 1)

### Prior change requests
- skeptic-design-1.md #1: "A failed or killed re-setup still leaves a worktree that looks finished. [...] Required: make `assert-phase.sh setup` fail while a pending marker exists (naming the folder and the fix), add the task, spec scenario and test, and correct the sentence in decision 2. Another mechanism is fine if it has a named consumer other than the next setup run."
  - `assert-phase.sh setup` fails on a pending marker: RESOLVED (decision 4).
  - Task, scenario, test: RESOLVED (task 1.6; spec scenario "Unfinished install on an existing run"; task 2.1).
  - Sentence in decision 2: RESOLVED (the `run.start` sentence is gone; decision 4 states the re-run case).
  - The new reader introduces the problem in change request 1 below.
- skeptic-design-1.md #2: "The \"install or fail\" promise contradicts the fallback, and the fallback leaves the ticket's own symptom silent. [...] Required: decide that case explicitly (fail, or warn with the reason AC1 allows it), keep pnpm, yarn and bun projects unaffected, define \"npm folder\" in the spec, make proposal.md agree with the design, and add a scenario. Also reword the bullet [...]"
  - Case decided: RESOLVED (decision 2a, fails).
  - pnpm, yarn, bun unaffected: RESOLVED (decision 2a, any manager's lock file in `P` or above; Non-Goals; task 2.1).
  - "npm folder" defined in the spec: RESOLVED (first requirement).
  - proposal.md agrees: RESOLVED (first two bullets of What Changes).
  - Scenario: RESOLVED ("Named folder with no lock file at all").
  - Reworded bullet: RESOLVED (decision 2, "Not an npm folder: nothing is copied or installed, with a note, as today").
- skeptic-design-1.md #3: "An npm workspaces root is reported as installed while part of it is missing. [...] Required: when the lock file lists any entry under a `node_modules` outside `P/node_modules`, do not copy [...] and add the fixture to task 2.1."
  - RESOLVED (decision 3 "unverifiable"; spec scenario "Workspaces tree"; task 2.1 names the workspaces lock file).

### Criterion drift
Unchanged: the quoted text is identical to the round 1 quotation.

### Verdict: REFUTE

### Change Requests
1. **A pending marker can become permanent, and the documented way out leads into it.** Decision 4 makes `assert-phase.sh setup` fail "while any marker is pending" and gives the fix as "run `setup-worktree.sh` again". The Risks section says that for a folder that fails to install, "removing it from `linkModules` restores borrowing". Follow both: `npm ci` fails, the marker stays (decision 2); the user removes the folder from `linkModules`, syncs and runs setup again. Setup now loops only over named folders, so nothing touches that marker. Setup prints `READY`, then `assert-phase.sh setup` fails on the stale marker, on this and every later run of that worktree, with a fix that cannot work. The same happens to a folder that is still named but is no longer an npm folder on the branch, because the "Not an npm folder" step comes before the marker step in decision 2.
   Required: state what setup does with a marker whose folder is no longer named or no longer an npm folder. It should remove the partial `M` that setup was populating (never following a symlink) and clear the marker, so a half-installed folder is not left behind and the gate passes. Keep `assert-phase.sh setup` and setup in agreement about which markers count. Add the spec scenario and the test to task 2.1.

### Non-blocking notes
- `lock_of` in `stack.sh` hashes only `package-lock.json`. A folder with only `npm-shrinkwrap.json` is an npm folder under decision 2, but `refresh_modules` would remove its modules and install nothing. Use the same lock file choice in both scripts.
- The stack test fixtures write non-JSON lock files (`lock-v1`), which decision 3 makes unverifiable, so control N1 ("an unchanged lockfile links the main checkout's modules") would install instead. Make the fixtures valid lock files; do not relax the control.
- A pnpm, yarn or bun folder that also carries a leftover `package-lock.json` counts as an npm folder and can now fail setup. The message should make the way out clear.
