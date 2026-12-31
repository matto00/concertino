## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- `prior-reports.sh` returned `READY count=0`. HEAD is `54a4990f9574`; only the change directory is untracked.
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md`, the spec delta and step 1's source design document.
- Surface: `git grep -ilE 'codex|opencode|ollama'` over `lib`, `bin`, `core`, `adapters`, `scripts`, `test`, `docs`, `openspec/specs`. The readers D4 names exist (`fleet.js:541,677` gate, `merge-pr.sh:129`, `merge-stack.sh:65`, `stack-common.sh:99`, `reducer.js:193,199`, `archive.js`, `drilldown.js`, `metrics.js`).
- Planner facts: `jq` over the four configs. helio, graft and rama list only `claude-code` with no `providers` and no codex/opencode model keys. This repo's config lists all three harnesses and `providers.ollama`.
- `migrate.js`/`update.js`/`withDefaults`/`buildConfig`: confirmed the write paths that add `models.codex`, `modelTiers.*`, `providers`, `harnesses` today; D1 to D3 cover them.
- D8: requirement headings of the six listed specs match removed features; the "check each" wording covers the partly surviving `cli-harness-flag`.
- Saved helio logs exist at `.concertino/replay/helio-2026-12-29/`.
- `setup-worktree.sh` argument handling (lines 110-133) against the callers in `core/roles/orchestrator.md:499,640`, `stack.sh:363`, and the installed (untracked) `.claude/agents/concertino-orchestrator.md:552,693`.

### Stated selection criterion
"Carrying Codex, OpenCode and Ollama routing puts an exception in every rule, prompt and renderer." (proposal, Why). The change artifacts name no alternative approaches.

### Verdict: REFUTE

### Change Requests
1. **D5: the old 4th argument is not always empty.** D5 says "An old orchestrator prompt passing an empty 4th argument stays harmless". The old resume path (`core/roles/orchestrator.md:640`, installed copy line 693) passes `"<harness from run.start>"`, which is `claude-code` for every existing run, and step 1 passes it for a `harness:claude-code` label. Under the new signature that value is `STACK_MEMBERS`, so the script exits `FAIL only a STACK-<n> id takes members` (lines 131-133). In this repo this is reachable: `scripts/concertino/` is tracked, so the script changes when main is updated, while the rendered orchestrator prompt is untracked and stays old (the automatic `sync` is refused by this repo's own config, per D7 and the Risks section; a session already running keeps its old prompt in any project). Decide and write down the behaviour: for example, on a non-`STACK-<n>` id, accept and ignore a 4th argument of exactly `claude-code` (with a note on stderr), and keep failing on any other value. Add a test for it to D9. If it is to fail instead, D5 must say so, with a message that names the fix, and it belongs in the PR's post-merge notes.
2. **D2: the delete instruction can be wrong for valid config shapes, against AC3 ("say which line to delete").** "`delete lines <a>-<b>`" is only safe when the key has its lines to itself. With `"models": { "claude-code": {...}, "codex": {...} }` on one line (or a minified config) it tells the user to delete the surviving `claude-code` settings. With `"harnesses": ["codex"]`, deleting the entry leaves `[]`, which stays invalid; the message must say to delete the whole `harnesses` key. State the rule for both (when the key or entry shares a line, name the line and the text to delete, not the line) and add both cases to the D9 refusal tests.

### Non-blocking notes
- D1 should say that the `harnesses must not be empty` check (`lib/config.js:637`) goes for an absent key and stays for `[]`; the spec scenario already requires the absent case.
- The dashboard stays, and it persists state: `presets-cache.js` `isValidEntry` silently drops an entry that fails validation, and `queue-cache.js` stores a batch with harness/provider. Say what happens to a saved preset or queue row naming `codex` or `ollama` (dropped, or read with the field ignored), and that it never launches a removed CLI.
- D5 "Re-render the tracked `scripts/concertino/` copies": `sync` on this repo's own config will be refused after task 1.1, so the render has to use a scratch config copy.
