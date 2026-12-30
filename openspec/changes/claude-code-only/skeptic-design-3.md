## Skeptic Report — design gate (round 3, skeptic-design-3.md)

### What I verified (with evidence)
- `prior-reports.sh` returned `READY count=2`; I read both reports in full from its output. HEAD is `54a4990f9574`; only the change directory is untracked (`git status --short`).
- Re-read `ticket.md`, `proposal.md`, `design.md`, `tasks.md` and the spec delta.
- D5a against `lib/ui/launcher.js`, `queue-cache.js`, `presets-cache.js`, `harness.js`, `prompt.js` `submitTicket`, `controllers/launchpad.js`, `controllers/drilldown.js` (restart) and `watch.js` (`cfg`, `ctx.cfg`, launcher construction).
- `git grep -nE 'submitTicket\(|session\.spawn\('`: the only `session.spawn` call is in `submitTicket` (`prompt.js:169`).
- `git grep -n 'cfg.launchCommand'`: the configured value is read outside `launcher.js`, at `controllers/launchpad.js:373`.

### Stated selection criterion
"Carrying Codex, OpenCode and Ollama routing puts an exception in every rule, prompt and renderer." (proposal, Why). The change artifacts name no alternative approaches.

### Prior change requests
- skeptic-design-1.md #1: "**D5: the old 4th argument is not always empty.** D5 says \"An old orchestrator prompt passing an empty 4th argument stays harmless\". The old resume path (`core/roles/orchestrator.md:640`, installed copy line 693) passes `\"<harness from run.start>\"`, which is `claude-code` for every existing run, and step 1 passes it for a `harness:claude-code` label. Under the new signature that value is `STACK_MEMBERS`, so the script exits `FAIL only a STACK-<n> id takes members` (lines 131-133). In this repo this is reachable: `scripts/concertino/` is tracked, so the script changes when main is updated, while the rendered orchestrator prompt is untracked and stays old (the automatic `sync` is refused by this repo's own config, per D7 and the Risks section; a session already running keeps its old prompt in any project). Decide and write down the behaviour: for example, on a non-`STACK-<n>` id, accept and ignore a 4th argument of exactly `claude-code` (with a note on stderr), and keep failing on any other value. Add a test for it to D9. If it is to fail instead, D5 must say so, with a message that names the fix, and it belongs in the PR's post-merge notes." — RESOLVED (D5: exactly `claude-code` is accepted and ignored with a note on stderr, with a test).
- skeptic-design-1.md #2, shared lines: "`delete lines <a>-<b>` is only safe when the key has its lines to itself..." — RESOLVED (D2 "Shared lines").
- skeptic-design-1.md #2, empty array and tests: "With `\"harnesses\": [\"codex\"]`, deleting the entry leaves `[]`, which stays invalid; the message must say to delete the whole `harnesses` key... add both cases to the D9 refusal tests." — RESOLVED (D2 "Nothing left", "Both shapes have tests").
- skeptic-design-2.md #1, batch command: "`queue.json` stores a top-level `launchCommand` as well as `perTicket`... State that the rule applies to the stored batch `launchCommand` too, at restore." — RESOLVED (D5a names the batch `launchCommand` and each `perTicket` command, at restore).
- skeptic-design-2.md #1, flags: "**\"The default command\" drops `--no-agent-merge` and the speed.** ... Say that the replacement is the Claude Code command with the stored command's agent-merge and speed tokens re-applied" — RESOLVED (D5a: built-in template with both tokens re-applied).
- skeptic-design-2.md #1, configured command: "**A configured `dashboard.launchCommand`** is the \"default command\" when set... D2 lists no refusal in the dashboard's own start-up, so a `codex` value there would still be launched. Either name the built-in Claude Code template as the replacement, or say what the dashboard does when the config has a finding." — UNRESOLVED. The replacement is now named, but it is applied only "when the launcher reads it", and the launcher is not the only reader, so a `codex` value is still launched (change request 1).
- skeptic-design-2.md #1, coverage: "Neither `tasks.md` (4.1 cites D4 only) nor D9's new tests mention D5a. Add it to a task and add tests..." — RESOLVED (task 4.2; D5a lists the tests).

### Criterion drift
Unchanged.

### Verdict: REFUTE

The stored-queue half of D5a now holds. The configured-command half does not.

### Change Requests
1. **D5a: a configured `codex` launch command is still started through the launch plan.** D5a normalises `dashboard.launchCommand` "when the launcher reads it". `lib/ui/controllers/launchpad.js:373` does not go through the launcher: it sets `plan.launchCommand = ctx.cfg.launchCommand || ...` from the raw config (`ctx.cfg` is `config.dashboard`, `watch.js:182` and the `ctx` object). Confirming the plan stores that string as the queue's `launchCommand` (`launchpad.js:699-705`), and the queue tick passes it to `launcher.launch(ticket, result.queue.launchCommand)`. `specFor` returns a passed base command unchanged when `dashCfg.launchCommand` is set, so `codex` starts. The restore-time normalisation does not run on a freshly created queue. This is the main launch route, and it breaks D5a's own "No removed CLI is ever started". The listed test ("a configured `codex` launch command is not started") can pass on the launcher path alone.
   Say where the normaliser is applied so that no reader can bypass it. Either normalise `cfg.launchCommand` once in `watch.js`, before both the launcher and `ctx.cfg` see it, or apply the function inside `submitTicket` (`prompt.js`), which holds the only `session.spawn` call. Require the configured-command test to go through launch-plan confirm and a queue tick, not only `launcher.launch`.

### Non-blocking notes
- If the normaliser sits only in `submitTicket`, the launch plan and queue rows will still display the `codex` command. Normalising where the config is read avoids that.
