## Skeptic Report — design gate (round 3, skeptic-design-3.md)

### What I verified (with evidence)
- Read ticket.md, proposal.md, design.md, tasks.md and the spec delta. `prior-reports.sh` returned `READY count=2`; both reports read in full.
- Read the current module loop, hooks and `run.start` emission in `core/scripts/setup-worktree.sh`, `refresh_modules` and `cmd_build` / `cmd_rebuild` in `core/scripts/stack.sh`, the `setup` phase of `core/scripts/assert-phase.sh`, `core/scripts/lib/git-child-env.sh`, and the clean-worktree step of `core/roles/evaluator.md`.
- `git grep` for `linkModules`, `LINK_MODULES`, `STRICT_MODULES`, `refresh_modules`, `lock_of`: every script consumer is covered by the tasks.
- `git check-ignore -v .concertino/scratch/package.json`: covered by `.gitignore:4`.
- Re-ran the decision 3 rule with an ad-hoc read-only probe on the three package folders of a real consuming project (621, 959 and 136 lock entries examined). Two match with no unlisted package; the third reports 5 entries that differ. The same probe reporting those 5 shows it can report a mismatch.
- The existing hand-made guard in that project is a `private` package.json with a name and description, so decision 8 writes something equivalent.
- No tests were run (design gate).

### Stated selection criterion
"**Reuse `worktree.linkModules`; no new setting.** It is "the places the project names". A second setting would need merging rules and would collide with the config files two open PRs are changing." (design.md decision 1)

### Prior change requests
- skeptic-design-1.md #1:
  > **A failed or killed re-setup still leaves a worktree that looks finished.** Decision 2 says "No `run.start` is written, so the gate scripts do not treat the run as set up". This holds only for a first setup. On a resume, or any re-run for an existing run, the earlier `run.start` stays in the log (`lib/gate-verdicts.cjs` takes the last one), so the earlier verdicts keep counting. `assert-phase.sh setup`, the orchestrator's gate after setup, checks the env files, rendered paths and premise evidence, and nothing about packages; the design does not change it. So after a killed or failed install the pending marker is read by nothing except the next `setup-worktree.sh`. Required: make `assert-phase.sh setup` fail while a pending marker exists (naming the folder and the fix), add the task, spec scenario and test, and correct the sentence in decision 2. Another mechanism is fine if it has a named consumer other than the next setup run.
  - Earlier `run.start` makes a failed or killed re-run look finished: RESOLVED. Decision 4 states the case and the pending marker fails `assert-phase.sh setup`.
  - The marker is read by nothing but the next setup: RESOLVED. Second reader is `assert-phase.sh setup` (decision 4, task 1.6).
  - Task, spec scenario, test: RESOLVED. Task 1.6; scenario "Unfinished install on an existing run"; task 2.1.
  - Sentence in decision 2: RESOLVED. The `run.start` claim is no longer in decision 2.

- skeptic-design-1.md #2:
  > **The "install or fail" promise contradicts the fallback, and the fallback leaves the ticket's own symptom silent.** proposal.md says "Each folder named in `worktree.linkModules` is installed from its lock file, or setup fails". Decision 2's first bullet instead emits a note and never fails when the parent has no `package.json`, no npm lock file, or the folder is not called `node_modules`. The spec says "each npm folder" without defining it. This also covers a named `node_modules` whose parent has a `package.json` with dependencies and no lock file of any package manager (for example a lock file that was never committed): the main checkout has the packages, the worktree gets none, and setup succeeds. Acceptance criterion 1 says "or fails clearly when they are missing". Required: decide that case explicitly (fail, or warn with the reason AC1 allows it), keep pnpm, yarn and bun projects unaffected, define "npm folder" in the spec, make proposal.md agree with the design, and add a scenario. Also reword the bullet: "today's behaviour" runs `npm ci` whenever a lock file exists, so "copy when possible as now, else a note" is not today's behaviour for a folder not called `node_modules` that has a lock file, and an implementer can read it two ways.
  - "Install or fail" contradicted by the fallback; the fallback silent on the symptom: RESOLVED. Decision 2a fails a named, absent `node_modules` with declared dependencies and no lock file; decision 6 warns for unnamed folders.
  - pnpm, yarn, bun unaffected: RESOLVED. Decision 2a counts any manager's lock file in `P` or above; Non-Goals; task 2.1.
  - "npm folder" defined in the spec: RESOLVED. First requirement of the spec delta.
  - proposal.md agrees: RESOLVED. First two bullets of "What Changes".
  - Scenario: RESOLVED. "Named folder with no lock file at all".
  - Reworded bullet: RESOLVED. Decision 2, "nothing is copied or installed, with a note, as today"; today's loop installs nothing without a `package-lock.json` in the worktree and copies only with one (setup-worktree.sh module loop, read this round).

- skeptic-design-1.md #3:
  > **An npm workspaces root is reported as installed while part of it is missing.** Decision 3 checks only lock entries that start with `node_modules/`. In a workspaces lock file, version-conflicting packages are listed as `<workspace>/node_modules/<name>`. `cp -al` of the named root `node_modules` does not copy those folders, the check still says "match", and the worktree then resolves the hoisted version or walks up to the main checkout's root. Required: when the lock file lists any entry under a `node_modules` outside `P/node_modules`, do not copy (treat as unverifiable, so `npm ci` installs the whole tree), and add the fixture to task 2.1.
  - Do not copy when the lock lists entries under another `node_modules`: RESOLVED. Decision 3 "unverifiable", hence `npm ci`; scenario "Workspaces tree".
  - Fixture in task 2.1: RESOLVED. Task 2.1 names the workspaces lock file.

- skeptic-design-2.md #1:
  > **A pending marker can become permanent, and the documented way out leads into it.** Decision 4 makes `assert-phase.sh setup` fail "while any marker is pending" and gives the fix as "run `setup-worktree.sh` again". The Risks section says that for a folder that fails to install, "removing it from `linkModules` restores borrowing". Follow both: `npm ci` fails, the marker stays (decision 2); the user removes the folder from `linkModules`, syncs and runs setup again. Setup now loops only over named folders, so nothing touches that marker. Setup prints `READY`, then `assert-phase.sh setup` fails on the stale marker, on this and every later run of that worktree, with a fix that cannot work. The same happens to a folder that is still named but is no longer an npm folder on the branch, because the "Not an npm folder" step comes before the marker step in decision 2.
  > Required: state what setup does with a marker whose folder is no longer named or no longer an npm folder. It should remove the partial `M` that setup was populating (never following a symlink) and clear the marker, so a half-installed folder is not left behind and the gate passes. Keep `assert-phase.sh setup` and setup in agreement about which markers count. Add the spec scenario and the test to task 2.1.
  - Setup states what it does with a marker whose folder is unnamed or no longer npm: RESOLVED. Decision 4, "Stale markers": before the loop, on every run, also with an empty `linkModules`.
  - Remove the partial `M` without following a symlink, clear the marker: RESOLVED. Same paragraph.
  - Setup and `assert-phase.sh setup` agree on which markers count: RESOLVED. A successful setup leaves no pending marker, so the gate fails on any pending one.
  - Spec scenario and test: RESOLVED. Scenario "Failed folder is no longer named"; task 2.4.

### Criterion drift
Unchanged: the quoted text is identical to the round 1 and round 2 quotations.

### Verdict: CONFIRM

### Non-blocking notes
1. The spec requirement says setup leaves the worktree with packages "installed from the worktree's lock file", but decision 2 keeps any `M` that exists and has no marker, so a lock file changed on a resumed branch keeps the old packages. That is the intended "no reinstall for nothing" rule; say so in the spec wording and in `docs/config-reference.md`.
2. A decision 2a failure writes no marker. On a re-run of an existing run the only signal is setup's own `FAIL` and exit status (as for the other `FAIL` paths in that script); `assert-phase.sh setup` would still pass. Writing a marker there too would be cheap and self-clearing.
3. A marker redone for a folder whose lock lists no packages ends at "nothing to install": that path must count as success and remove the marker.
4. With the guard, `npm install` in a scratch subfolder installs into `.concertino/scratch/` itself. Where the repository does not ignore that folder, the fallback `.gitignore` should also cover `node_modules/` and `package-lock.json` there.
