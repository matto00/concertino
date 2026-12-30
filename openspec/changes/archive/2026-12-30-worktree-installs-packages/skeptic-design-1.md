## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- Read ticket.md, proposal.md, design.md, tasks.md and the spec delta. `prior-reports.sh` returned `READY count=0`.
- Read `scripts/concertino/setup-worktree.sh` (module loop, hooks, `run.start` emission), `core/scripts/stack.sh` (`refresh_modules`, `cmd_build` cleanup), the module tests in `test/scripts/stack.test.sh`, the `setup` phase of `core/scripts/assert-phase.sh`, `check-gate-verdicts.sh`, `lib/gate-verdicts.cjs` and the resume steps in `core/roles/orchestrator.md`.
- The design's description of today's loop matches the code.
- Probed the decision 3 rule, read-only, on the three package folders of a real consuming project (621, 959 and 136 lock entries). Two matched with no false mismatch and no unlisted entry. The third reported 5 installed versions older than its lock file. So the check is workable and catches real drift.
- No tests were run (design gate).

### Stated selection criterion
"**Reuse `worktree.linkModules`; no new setting.** It is \"the places the project names\". A second setting would need merging rules and would collide with the config files two open PRs are changing." (design.md decision 1)

### Verdict: REFUTE

### Change Requests
1. **A failed or killed re-setup still leaves a worktree that looks finished.** Decision 2 says "No `run.start` is written, so the gate scripts do not treat the run as set up". This holds only for a first setup. On a resume, or any re-run for an existing run, the earlier `run.start` stays in the log (`lib/gate-verdicts.cjs` takes the last one), so the earlier verdicts keep counting. `assert-phase.sh setup`, the orchestrator's gate after setup, checks the env files, rendered paths and premise evidence, and nothing about packages; the design does not change it. So after a killed or failed install the pending marker is read by nothing except the next `setup-worktree.sh`. Required: make `assert-phase.sh setup` fail while a pending marker exists (naming the folder and the fix), add the task, spec scenario and test, and correct the sentence in decision 2. Another mechanism is fine if it has a named consumer other than the next setup run.

2. **The "install or fail" promise contradicts the fallback, and the fallback leaves the ticket's own symptom silent.** proposal.md says "Each folder named in `worktree.linkModules` is installed from its lock file, or setup fails". Decision 2's first bullet instead emits a note and never fails when the parent has no `package.json`, no npm lock file, or the folder is not called `node_modules`. The spec says "each npm folder" without defining it. This also covers a named `node_modules` whose parent has a `package.json` with dependencies and no lock file of any package manager (for example a lock file that was never committed): the main checkout has the packages, the worktree gets none, and setup succeeds. Acceptance criterion 1 says "or fails clearly when they are missing". Required: decide that case explicitly (fail, or warn with the reason AC1 allows it), keep pnpm, yarn and bun projects unaffected, define "npm folder" in the spec, make proposal.md agree with the design, and add a scenario. Also reword the bullet: "today's behaviour" runs `npm ci` whenever a lock file exists, so "copy when possible as now, else a note" is not today's behaviour for a folder not called `node_modules` that has a lock file, and an implementer can read it two ways.

3. **An npm workspaces root is reported as installed while part of it is missing.** Decision 3 checks only lock entries that start with `node_modules/`. In a workspaces lock file, version-conflicting packages are listed as `<workspace>/node_modules/<name>`. `cp -al` of the named root `node_modules` does not copy those folders, the check still says "match", and the worktree then resolves the hoisted version or walks up to the main checkout's root. Required: when the lock file lists any entry under a `node_modules` outside `P/node_modules`, do not copy (treat as unverifiable, so `npm ci` installs the whole tree), and add the fixture to task 2.1.

### Non-blocking notes
- `stack.sh build` removes the worktree when setup fails, and the `npm ci` log lives in that worktree's git directory, so the `FAIL` message would name a file that no longer exists. Put the log under the run's directory in the main checkout, or print its tail for stacks.
- `refresh_modules` in `stack.sh` runs `npm ci` with the inherited `GIT_*` variables. Decision 7's stripping should apply there too.
- The unnamed-folder warning is the only thing a project with an unnamed root gets, and the orchestrator role parses only `READY` and `FAIL` lines. No role change is fair scope, but consider making the line stand out, and say in the delivery report that such a project keeps borrowing until its config changes.
- Decision 6 looks only for `package-lock.json`; decision 2 also accepts `npm-shrinkwrap.json`. Make them agree.
- Decision 8 does not give the guard file's content. State it (valid JSON, `private: true`, a description saying why it exists). Note that a `package.json` there also changes how `.js` files under scratch are interpreted when the root declares `"type": "module"`.
