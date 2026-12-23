## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- cwd guard: `assert-cwd.sh` returned `READY ... branch=bug/configured-gates-emit-results/CON-234`; reviewed HEAD 8e58084e45f3758605b10651f2c7b70c4b593592 (the change dir is untracked).
- `prior-reports.sh ... skeptic-design` printed `READY count=0`.
- Read ticket.md, proposal.md, design.md, tasks.md and the spec delta.
- `lib/cli/render.js` (`case 'gates'`) renders bare commands; `{{block:gates}}` appears only in executor.md and evaluator.md, so the proposed render point reaches both roles.
- `lib/ui/reducer.js` `case 'gate.result'` replaces an existing entry by `gate.name`.
- `lib/cli/init.js` `detectGates` appends to one list for every ecosystem present.
- `lib/config.js` (Gates section) checks only that name/when/command are present; no uniqueness check.
- `core/scripts/setup-worktree.sh` (CON-253, header and line 300 onwards) supports gitignored rendered output by copying it into the delivery worktree; `core/roles/evaluator.md` clean-worktree steps use a plain `git worktree add --detach`.
- No test run was needed at this gate.

### Stated selection criterion
"every configured gate run by the executor or evaluator is recorded mechanically (not from agent narration)." (design.md, Goals; Decision 1 adds "Having the role call `emit-event.sh` after a bare command would put the status back in agent narration.")

### Verdict: REFUTE

### Change Requests
1. **A gate name does not identify a gate (design decisions 2, 5, 7).** `detectGates` in `lib/cli/init.js` accumulates across ecosystems, so `concertino init` itself writes two gates named `test` for a repo with `package.json` plus `pyproject.toml`, `Cargo.toml`, `go.mod` or `build.sbt` (and two named `lint` for package.json plus python). Nothing rejects duplicates. `run-gate.sh <TICKET_ID> test` then has no defined command: a first-match lookup runs only one of the two suites, and the rendered role would contain two identical calls. Also, the reducer folds `gate.result` by name, so a later pass under the same name hides an earlier fail, which is the exact symptom this ticket is about. Today both commands are rendered and run, so this would be a regression. Specify how a gate is addressed and what name is recorded when names repeat (for example a unique derived identifier used both as the argument and as the event's `gate`, or a refusal plus a validation rule and an `init` fix that keeps existing configs working). Add the task, a spec scenario, and a test with two same-named gates.
2. **The relative script path does not exist in the clean-worktree re-run for gitignored renders (decisions 4 and 7).** The design says "worktrees and the clean-worktree rerun work unchanged". A project may gitignore `scripts/concertino/` (CON-253; `setup-worktree.sh` copies it into the delivery worktree for this reason). The evaluator's clean worktree is a plain `git worktree add --detach`, which does not get those files, so `scripts/concertino/run-gate.sh ...` run there fails with "No such file". The bare command worked. State how the script is located when the cwd is the clean worktree (for example render it as `"$WORKTREE_PATH/scripts/concertino/run-gate.sh"` while the command still runs in the caller's cwd, or state it in evaluator.md's clean-worktree section) and cover it in the tests.

### Non-blocking notes
- Decision 5: "the first output line that looks like an error" is not defined. Name the pattern so the test has an expected value. In `node --test` output a naive `error` match can hit a passing test's title.
- Decision 5: the captured output file holds unredacted text. State that it is a private temp file removed on every exit path, that redaction happens before truncation, and that `redact-secrets.cjs` exit 3 (nothing matched) means use the line as is, not "redaction failed".
- Risks: the owner constraint is "No change to ... what the agent guard allows or refuses". The guard's code is unchanged, but a configured command the guard would refuse when typed bare is no longer seen by it once wrapped (the same is already true of `npm test`). The ticket asks for this routing, so I do not block on it, but the delivery summary should tell the owner plainly. "Only owner-configured commands can run" also assumes agents do not edit `concertino.config.json`; I found no guard rule naming that file.
- A background process started by a gate that keeps the output pipe open would make a tee-style capture wait. Capturing to a file or bounding that wait avoids it.
