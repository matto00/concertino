## Skeptic Report — design gate (round 2, skeptic-design-2.md)

### What I verified (with evidence)
- `prior-reports.sh` returned `READY count=1`; I read `skeptic-design-1.md` in full. HEAD is `54a4990`; only the change directory is untracked.
- Re-read `ticket.md`, `proposal.md`, `design.md`, `tasks.md` and the spec delta.
- D5 against `scripts/concertino/setup-worktree.sh` (argument block, stack-id guard) and the installed orchestrator prompt's two calls (lines 552 and 693): the values an old prompt passes are empty, a `harness:` label value, or `run.start`'s harness.
- D5a against `lib/ui/queue-cache.js`, `presets-cache.js` (`isValidEntry`), `queue.js` `createRestoredQueue`, `launcher.js`, `harness.js`, the three queue launch sites (`watch.js:627-630`, `controllers/fleet.js:236-239` and `719-722`) and `core/roles/orchestrator.md` "Input" (`AGENT_MERGE_OVERRIDE`).

### Stated selection criterion
"Carrying Codex, OpenCode and Ollama routing puts an exception in every rule, prompt and renderer." (proposal, Why). The change artifacts name no alternative approaches.

### Prior change requests
- skeptic-design-1.md #1: "**D5: the old 4th argument is not always empty.** D5 says \"An old orchestrator prompt passing an empty 4th argument stays harmless\". The old resume path (`core/roles/orchestrator.md:640`, installed copy line 693) passes `\"<harness from run.start>\"`, which is `claude-code` for every existing run, and step 1 passes it for a `harness:claude-code` label. Under the new signature that value is `STACK_MEMBERS`, so the script exits `FAIL only a STACK-<n> id takes members` (lines 131-133). In this repo this is reachable: `scripts/concertino/` is tracked, so the script changes when main is updated, while the rendered orchestrator prompt is untracked and stays old (the automatic `sync` is refused by this repo's own config, per D7 and the Risks section; a session already running keeps its old prompt in any project). Decide and write down the behaviour: for example, on a non-`STACK-<n>` id, accept and ignore a 4th argument of exactly `claude-code` (with a note on stderr), and keep failing on any other value. Add a test for it to D9. If it is to fail instead, D5 must say so, with a message that names the fix, and it belongs in the PR's post-merge notes." — RESOLVED (D5: for a non-`STACK-<n>` id a 4th argument of exactly `claude-code` is accepted and ignored with a note on stderr, any other value fails as today, and "It has a test").
- skeptic-design-1.md #2, argument 1 (shared lines): "\"`delete lines <a>-<b>`\" is only safe when the key has its lines to itself. With `\"models\": { \"claude-code\": {...}, \"codex\": {...} }` on one line (or a minified config) it tells the user to delete the surviving `claude-code` settings." — RESOLVED (D2 "Shared lines": name the line and the text to delete).
- skeptic-design-1.md #2, argument 2 (empty array and tests): "With `\"harnesses\": [\"codex\"]`, deleting the entry leaves `[]`, which stays invalid; the message must say to delete the whole `harnesses` key. State the rule for both (when the key or entry shares a line, name the line and the text to delete, not the line) and add both cases to the D9 refusal tests." — RESOLVED (D2 "Nothing left", "Both shapes have tests").

### Criterion drift
Unchanged.

### Verdict: REFUTE

Both round 1 requests are resolved. The one new section, D5a, does not hold against the tree.

### Change Requests
1. **D5a: the stored-queue rule is incomplete, loses the operator's flags, and no task or test covers it.**
   - **Batch command not covered.** `queue.json` stores a top-level `launchCommand` as well as `perTicket`. A row with no `perTicket` entry, which is every row of a uniform batch, launches `result.queue.launchCommand` (`watch.js:628-630`, `fleet.js:236-239` and `719-722`). D5a speaks only of "a queued row whose stored command starts `codex` or `opencode`". An implementer can fix `perTicket` alone, and a restored Codex batch then still starts `codex`, against D5a's own "no removed CLI is ever started". State that the rule applies to the stored batch `launchCommand` too, at restore.
   - **"The default command" drops `--no-agent-merge` and the speed.** Both are tokens inside the stored command (`withAgentMergeFlag`, `withSpeedFlag`). With the merge token gone, `agentMerge.enabled` from the config applies (`orchestrator.md`, "Input"), so a batch the operator queued with merging off can merge its own PRs; a `slow` batch runs at `default`. Say that the replacement is the Claude Code command with the stored command's agent-merge and speed tokens re-applied (`parseLaunchCommand` already reads both).
   - **A configured `dashboard.launchCommand`** is the "default command" when set (`launcher.js`: `dashCfg.launchCommand || defaultLaunchCommand`). D2 lists no refusal in the dashboard's own start-up, so a `codex` value there would still be launched. Either name the built-in Claude Code template as the replacement, or say what the dashboard does when the config has a finding.
   - **Coverage.** Neither `tasks.md` (4.1 cites D4 only) nor D9's new tests mention D5a. Add it to a task and add tests: a restored batch `launchCommand` and a `perTicket` row naming `codex` launch `claude` with the merge and speed tokens kept; a preset carrying `harness` / `provider` still loads.

### Non-blocking notes
- D5: a run started after this change has no `harness` in `run.start`, so an old prompt resuming it may pass a placeholder such as `unknown` and be refused. That needs an old prompt and new scripts at once; a line in the PR's post-merge notes (re-sync, restart running sessions) is enough.
