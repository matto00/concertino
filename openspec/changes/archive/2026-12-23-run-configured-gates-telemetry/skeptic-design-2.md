## Skeptic Report — design gate (round 2, skeptic-design-2.md)

### What I verified (with evidence)
- cwd guard: `assert-cwd.sh` returned `READY ... branch=bug/configured-gates-emit-results/CON-234`; reviewed HEAD 8e58084e45f3758605b10651f2c7b70c4b593592 (the change dir is untracked).
- `prior-reports.sh ... skeptic-design` printed `READY count=1`; I read `skeptic-design-1.md` in full.
- Read ticket.md, proposal.md, design.md, tasks.md and the spec delta.
- `lib/cli/init.js` `detectGates` appends per ecosystem, so decision 8's duplicate-name case is real; `lib/ui/reducer.js` `case 'gate.result'` folds by `ev.gate`.
- `lib/config.js` `loadConfig` reads `args.config` when given, else `<out>/concertino.config.json`; `lib/cli/sync.js` uses it, and `concertino sync --config=PATH` is documented (README.md:96, lib/cli/help.js:23).
- `lib/cli/render.js` `renderEnv` does not record the config path or the gates.
- `package.json` `files` includes `lib/` and `core/`, so `render.js` can require `core/scripts/lib/gate-ids.cjs` in the published package.
- No test run was needed at this gate.

### Stated selection criterion
"every configured gate run by the executor or evaluator is recorded mechanically (not from agent narration)." (design.md, Goals; Decision 1: "Having the role call `emit-event.sh` after a bare command would put the status back in agent narration.")

### Prior change requests
- skeptic-design-1.md #1: "**A gate name does not identify a gate (design decisions 2, 5, 7).** `detectGates` in `lib/cli/init.js` accumulates across ecosystems, so `concertino init` itself writes two gates named `test` for a repo with `package.json` plus `pyproject.toml`, `Cargo.toml`, `go.mod` or `build.sbt` (and two named `lint` for package.json plus python). Nothing rejects duplicates. `run-gate.sh <TICKET_ID> test` then has no defined command: a first-match lookup runs only one of the two suites, and the rendered role would contain two identical calls. Also, the reducer folds `gate.result` by name, so a later pass under the same name hides an earlier fail, which is the exact symptom this ticket is about. Today both commands are rendered and run, so this would be a regression. Specify how a gate is addressed and what name is recorded when names repeat (for example a unique derived identifier used both as the argument and as the event's `gate`, or a refusal plus a validation rule and an `init` fix that keeps existing configs working). Add the task, a spec scenario, and a test with two same-named gates."
  - No defined command / identical rendered calls: RESOLVED (design.md decision 8 derives a unique id in config order, shared by `render.js` and the script).
  - A later pass hides an earlier fail: RESOLVED (decision 8, the id is the event's `gate`).
  - Task, spec scenario and test: RESOLVED (tasks.md 1.3; spec "Scenario: Two gates named test").
- skeptic-design-1.md #2: "**The relative script path does not exist in the clean-worktree re-run for gitignored renders (decisions 4 and 7).** The design says "worktrees and the clean-worktree rerun work unchanged". A project may gitignore `scripts/concertino/` (CON-253; `setup-worktree.sh` copies it into the delivery worktree for this reason). The evaluator's clean worktree is a plain `git worktree add --detach`, which does not get those files, so `scripts/concertino/run-gate.sh ...` run there fails with "No such file". The bare command worked. State how the script is located when the cwd is the clean worktree (for example render it as `"$WORKTREE_PATH/scripts/concertino/run-gate.sh"` while the command still runs in the caller's cwd, or state it in evaluator.md's clean-worktree section) and cover it in the tests."
  - Location stated: RESOLVED (decision 7 renders the `$WORKTREE_PATH` path; command runs in caller's cwd).
  - Test coverage: RESOLVED (tasks.md 1.4; spec "Clean-worktree re-run with gitignored renders").

### Criterion drift
Unchanged from round 1.

### Verdict: REFUTE

### Change Requests
1. **The script can look up a different config from the one the roles were rendered from (design decisions 2 and 3, task 1.1).** Decision 3 reads `<main checkout>/concertino.config.json` and says "the rendered role text already comes from the main checkout's config". That is not guaranteed: `concertino sync --config=PATH` is a documented flag, and `loadConfig` renders the gates from PATH. For such a project, today's bare commands run correctly; after this change either `<main>/concertino.config.json` is absent and every gate exits non-zero having run nothing, or it exists with other content and the script runs a different command under the same id and records its result as this gate's. The second case records a pass for a command the role never showed. State how the script finds the gate list that was rendered (for example `sync` writes the id/command list, or the config path, next to the other rendered script settings, resolvable from a worktree as `emit-event.sh` resolves `.concertino.env`; the argument stays an id, so decision 2 still holds), or justify and state another handling that does not break a `--config` project. Add a test with a project synced from a non-default config path.
2. **The spec delta contradicts the design (specs/configured-gate-telemetry/spec.md, first requirement).** It says the script SHALL "stream its output"; decision 4 prints the captured output only when the command ends. The same requirement addresses a gate by `<gate-name>` and records "the gate name", while decision 8 and the second requirement use the derived id (decision 2 and proposal.md also still say name). Make the contract say what will be built, so the evaluator does not have to pick between them.

### Non-blocking notes
- Decision 4, TERM/INT: bash defers a trap while a foreground `bash -c` runs, and running the child in the background changes its stdin and INT handling. Say what the trap does with the running child and which exit status results. A command that finished successfully should not be recorded as fail because of a late signal.
- Decision 5: `redact-secrets.cjs` also exits 3, leaving the input unmasked, when the file holds a NUL byte. Strip NULs from the candidate line before redacting.
- Task 3.1: add an id-collision case (a configured `test-2` beside two `test` gates), which decision 8 handles explicitly.
- Delivery summary: besides the guard note in Risks, a project whose `permissions.allow` covers the bare gate commands may now be prompted for `run-gate.sh`. The owner forbids permission changes here, so only tell them.
