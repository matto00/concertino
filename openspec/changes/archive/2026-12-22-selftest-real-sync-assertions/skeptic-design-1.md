## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)

All at HEAD `a2d9452713f193148817655bdf67c45700c38ec4`, equal to `origin/main`.

- Premise holds: `package.json` has `"test:selftest": "node bin/concertino sync --out=/tmp/concertino-selftest --config=config/examples/helio.json --dry-run"`. `CONTRIBUTING.md:23` calls it a dry run. `pr-ci.yml` runs only `npm test`.
- Real sync of `helio.json` into a scratchpad dir with a scratch `HOME`: exit 0, 81 files on disk, manifest `rendered` length 81, nothing written under the scratch HOME, worktree unchanged apart from the untracked change dir.
- That render wrote `.codex/agents/` for `executor`, `evaluator` and `auditor` only (`lib/cli/emit.js`, `emitCodex`: `for (const role of ['executor', 'evaluator', 'auditor'])`). All five codex roles are under `.codex/roles/`.
- Sync with a core copy whose `executor.md` ends in `X {{project.nmae}} Y {{block:doesNotExist}} Z`: exit 0, and the tail of the rendered agent is `X {{project.nmae}} Y {{block:doesNotExist}} Z`. From `lib/cli/render.js`: only `{{var:...}}` and `{{block:...}}` are substituted. An unknown block stays literal (`block()` default), but an unknown `{{var:...}}` renders to the empty string (`getVar`: `v == null ? '' : String(v)`), leaving no token behind.
- Sync with one config field removed at a time: `commitTrailer` gives exit 0 and renders ``- Trailer: `` `` in the executor; `ticketProvider.idExample` gives exit 0 and silently renders `TICKET-123`; `project.name`, `project` and `gates` give exit 1 from `cmdValidate`.

The overall shape (one check function shared by green and red cases, script and law lists taken from the repo's own `core/`, wiring into `npm test`, no change to `lib/` or permissions) is sound and in scope. The artifacts need the revisions below.

### Verdict: REFUTE

### Change Requests

1. `design.md` Decision 4, second bullet, is false against the renderer: there is no codex agent file for `orchestrator` or `skeptic`, so the assertion cannot be implemented as written, and the likely workaround (drop codex for those roles) would leave the codex role bodies unchecked. State the real set: claude-code agents for all five roles; `.codex/roles/concertino-<role>.md` for all five; `.codex/agents/concertino-<role>.toml` for executor, evaluator and auditor. Also name the other written prompt outputs the check expects (both claude commands, the codex prompt, `AGENTS.md`), since a manifest-derived existence check cannot notice that an emitter stopped writing one.

2. Expected config values are not pinned. Decision 3 pins only the role, script and law lists, while Decision 4 asks for "config-derived values" and "the config's budget values". If the check reads the expected values from the config it was given, removing `commitTrailer` or `idExample` removes or changes the expectation too, and the broken config passes. Require the expected values to be pinned in the script (or read from the repo's own `config/examples/helio.json`, never from the config under test), and list them: at least project name, ticket id example, commit trailer, and the budget numbers in `speeds.json`.

3. Red case (c) can be satisfied without proving anything new. "A config missing a field the renderer depends on" allows `project.name` or `project`, which fail in `cmdValidate` with exit 1; the old `--dry-run` command already fails on those. Require at least one config red case where the sync itself exits 0 and only the output assertion fails (`commitTrailer` is a confirmed example), asserting that specific reason. Update the spec scenario "Broken config" to match: it currently requires only a non-zero exit.

4. The placeholder assertion has a blind spot that red case (a) and the spec scenario "Broken template" do not address. A misspelt `{{var:...}}` renders to an empty string with no token left, so "no unrendered template token remains" cannot see it. Either add a check that catches it (for example, resolve every `{{var:...}}` key found in the role and adapter sources of the core under test against the pinned config and fail on any that is empty, with reasons for any intended exception), or say in design and in the task 3.2 report that this is not covered. Either way, specify which placeholder form red case (a) injects, so it fails for the stated reason (an unknown `{{block:...}}` does stay literal).

### Non-blocking notes

- `.concertino/workflow-state.template.md` (`{{var:budgets.X}}`) and `scripts/concertino/check-agent-merge-permission.sh` (`{{block:agentMergePermissionCheck}}`) contain literal tokens in the real render; Decision 4's "rendered prompt file" scope with stated exclusions covers them.
- Load at review time: 1-minute average 3.0 to 3.6, about 48 GB available. I ran only single sync commands under `nice -n 19`.
