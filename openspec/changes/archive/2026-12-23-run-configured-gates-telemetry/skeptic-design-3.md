## Skeptic Report — design gate (round 3, skeptic-design-3.md)

### What I verified (with evidence)
- cwd guard: `assert-cwd.sh` returned `READY ... branch=bug/configured-gates-emit-results/CON-234`; reviewed HEAD 8e58084e45f3758605b10651f2c7b70c4b593592 (the change dir is untracked).
- `prior-reports.sh ... skeptic-design` printed `READY count=2`; I read both reports in full.
- Read ticket.md, proposal.md, design.md, tasks.md and the spec delta.
- Read `.gitignore`, `lib/cli/gitignore.js`, `docs/config-reference.md` "Rendered output", `core/scripts/setup-worktree.sh` lines 420-452, `lib/cli/sync.js`, `lib/cli/diff.js`, `lib/cli/doctor.js` `checkArtifacts`, and `lib/cli/init.js` (init renders through `cmdSync`, so it would write `gates.json` too).
- `git check-ignore -v --no-index scripts/concertino/speeds.json` matched `.gitignore:11` (rc 0, the positive control); the same command for `scripts/concertino/gates.json` returned rc 1.
- `git ls-files concertino.config.json` lists nothing: this repo's config is ignored (`.gitignore:5`).
- No test run was needed at this gate.

### Stated selection criterion
"every configured gate run by the executor or evaluator is recorded mechanically (not from agent narration)." (design.md, Goals; Decision 1: "Having the role call `emit-event.sh` after a bare command would put the status back in agent narration.")

### Prior change requests
- skeptic-design-1.md #1: "**A gate name does not identify a gate (design decisions 2, 5, 7).** `detectGates` in `lib/cli/init.js` accumulates across ecosystems, so `concertino init` itself writes two gates named `test` for a repo with `package.json` plus `pyproject.toml`, `Cargo.toml`, `go.mod` or `build.sbt` (and two named `lint` for package.json plus python). Nothing rejects duplicates. `run-gate.sh <TICKET_ID> test` then has no defined command: a first-match lookup runs only one of the two suites, and the rendered role would contain two identical calls. Also, the reducer folds `gate.result` by name, so a later pass under the same name hides an earlier fail, which is the exact symptom this ticket is about. Today both commands are rendered and run, so this would be a regression. Specify how a gate is addressed and what name is recorded when names repeat (for example a unique derived identifier used both as the argument and as the event's `gate`, or a refusal plus a validation rule and an `init` fix that keeps existing configs working). Add the task, a spec scenario, and a test with two same-named gates."
  - No defined command / identical calls: RESOLVED (design.md decision 8, unique id in config order).
  - A later pass hides an earlier fail: RESOLVED (decision 8, the id is the event's `gate`).
  - Task, spec scenario, test: RESOLVED (tasks.md 3.2; spec "Two gates named test").
- skeptic-design-1.md #2: "**The relative script path does not exist in the clean-worktree re-run for gitignored renders (decisions 4 and 7).** The design says "worktrees and the clean-worktree rerun work unchanged". A project may gitignore `scripts/concertino/` (CON-253; `setup-worktree.sh` copies it into the delivery worktree for this reason). The evaluator's clean worktree is a plain `git worktree add --detach`, which does not get those files, so `scripts/concertino/run-gate.sh ...` run there fails with "No such file". The bare command worked. State how the script is located when the cwd is the clean worktree (for example render it as `"$WORKTREE_PATH/scripts/concertino/run-gate.sh"` while the command still runs in the caller's cwd, or state it in evaluator.md's clean-worktree section) and cover it in the tests."
  - Location stated: RESOLVED (decision 7).
  - Test coverage: RESOLVED (tasks.md 3.1 "from a cwd with no `scripts/concertino/`"; spec scenario).
- skeptic-design-2.md #1: "**The script can look up a different config from the one the roles were rendered from (design decisions 2 and 3, task 1.1).** Decision 3 reads `<main checkout>/concertino.config.json` and says "the rendered role text already comes from the main checkout's config". That is not guaranteed: `concertino sync --config=PATH` is a documented flag, and `loadConfig` renders the gates from PATH. For such a project, today's bare commands run correctly; after this change either `<main>/concertino.config.json` is absent and every gate exits non-zero having run nothing, or it exists with other content and the script runs a different command under the same id and records its result as this gate's. The second case records a pass for a command the role never showed. State how the script finds the gate list that was rendered (for example `sync` writes the id/command list, or the config path, next to the other rendered script settings, resolvable from a worktree as `emit-event.sh` resolves `.concertino.env`; the argument stays an id, so decision 2 still holds), or justify and state another handling that does not break a `--config` project. Add a test with a project synced from a non-default config path."
  - List comes from the rendered config: RESOLVED (decision 3, `sync` writes `gates.json`; the script never reads the config).
  - `--config` test: RESOLVED (tasks.md 3.2; spec "Non-default config path").
- skeptic-design-2.md #2: "**The spec delta contradicts the design (specs/configured-gate-telemetry/spec.md, first requirement).** It says the script SHALL "stream its output"; decision 4 prints the captured output only when the command ends. The same requirement addresses a gate by `<gate-name>` and records "the gate name", while decision 8 and the second requirement use the derived id (decision 2 and proposal.md also still say name). Make the contract say what will be built, so the evaluator does not have to pick between them."
  - Stream vs. print at end: RESOLVED (spec: "print its captured output when it ends").
  - Name vs. id: RESOLVED (spec, decision 2 and proposal.md use `<gate-id>`).

### Criterion drift
Unchanged from rounds 1 and 2.

### Verdict: REFUTE

All earlier requests are resolved. One new problem comes from the `gates.json` added to answer round 2.

### Change Requests
1. **`gates.json` is a config-derived file, but the design treats it like a core-derived script (design.md decision 3, tasks.md 2.1).** Both say to commit this repo's copy.
   - **Committing it breaks this repo's own rule.** `.gitignore` lines 6-11 keep config-derived renders (`.concertino.env`, `speeds.json`) untracked because they "carry whatever this checkout happens to be configured for", and `concertino.config.json` is itself ignored. A committed `gates.json` would publish one checkout's gate list. Any later local gate edit plus a sync (including `cleanup.sh`'s end-of-run sync) would leave a tracked file modified in the main checkout, which `cleanup.sh`'s fast-forward treats as `dirty` (`core/scripts/cleanup.sh:795`), and which `docs/config-reference.md` warns gets swept into an unrelated PR.
   - **The consumer ignore rules are missing.** `lib/cli/gitignore.js` `PATTERNS` lists the files under `scripts/concertino/` generated from the config, and `docs/config-reference.md` names the same set. No task adds `gates.json` to either, or to this repo's `.gitignore`. As planned it is untracked and not ignored until someone commits it, and `setup-worktree.sh` lines 440-451 FAIL on exactly that for any rendered path in the manifest.

   Required: treat `gates.json` like `speeds.json`. Add it to this repo's `.gitignore`, to `lib/cli/gitignore.js` `PATTERNS`, and to the list in `docs/config-reference.md`; drop "commit this repo's copy" and "committed where rendered scripts are committed". State in Migration Plan what an existing project whose `.gitignore` block predates this change must do (`init` never updates an existing block: ignore or commit `gates.json`, or setup fails naming it), and tell the owner that in the delivery summary. Cover it with a test: after `init` in a fresh repo, `gates.json` is ignored. The script's "main checkout first, else beside itself" lookup already works with an ignored file, because `setup-worktree.sh` copies manifest paths into worktrees.

### Non-blocking notes
- Task 2.1 "covered by `doctor`/`diff` like other rendered files": `diff.js` needs an explicit line beside the `speeds.json` one, and `doctor`'s `checkArtifacts` compares only copied core assets (it does not check `speeds.json`). Say which check is meant, or drop `doctor`.
- Decision 3's "the rendered-scripts drift test accounts for it" needs no work: that test enumerates from `core/scripts/` only.
