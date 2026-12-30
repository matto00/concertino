## Context

Step 1 of `docs/superpowers/specs/2026-12-28-claude-code-only-design.md`. Baseline 54a4990. The terminal dashboard
stays until CON-345, so its harness and provider choices are removed now and the rest of it is not touched.

Facts checked at planning: `AGENTS.md`, `opencode.json` and `concertino.config.json` are **untracked** (gitignored)
here; `AGENTS.md` is wholly inside the CONCERTINO markers, so it has no hand-written content. helio, graft and rama
configs all say `"harnesses": ["claude-code"]` and have no `providers`.

## Goals / Non-Goals

**Goals:** one harness; a clear refusal; identical Claude Code render apart from intended text.
**Non-Goals:** removing the dashboard or old answer paths; renaming `lib/ui/harness.js` or the word "harness" where it
means Claude Code (e.g. "Harness resume model"); changing the `models["claude-code"]` / `modelTiers["claude-code"]`
config shape; touching agent-guard rules or `.claude/settings.json`.

## Decisions

**D1 `harnesses` key.** Kept in the schema as optional and deprecated, enum `["claude-code"]`, no default. Dropped from
`withDefaults`, `init`, examples and every `harnesses.includes(...)` condition. Existing claude-only configs keep
working unchanged. Removing the key outright would break helio, graft and rama for nothing.

**D2 Refusal.** One module (e.g. `lib/removed.js`): given the raw config text and parsed object, returns
`{path, line, endLine, message}` per finding, using a small JSON position scan (zero dependencies). Findings: a
`harnesses` entry `codex`/`opencode` (array or string value), `models.codex|opencode`, `modelTiers.codex|opencode`,
`providers.ollama`, `dashboard.launchCommand` whose first word is `codex` or `opencode`. Message shape:
`<config path>:<line>: delete "codex" from "harnesses" (Concertino runs on Claude Code only)`; for a whole key:
`<path>: delete lines <a>-<b> ("providers.ollama")`, and say when a trailing comma on the previous line must go too.
**Shared lines:** "delete lines" is printed only when the key or entry has those lines to itself. Otherwise (e.g.
`"models": { "claude-code": {...}, "codex": {...} }` on one line, or a minified config) name the line and the text to
delete (`<path>:<line>: delete "codex": {...} on this line`), never the line itself. **Nothing left:** when removing the
named entries would leave `harnesses` empty (`["codex"]`, or a string), say to delete the whole `harnesses` key. Both
shapes have tests. The "harnesses must not be empty" check goes for an absent key and stays for `[]`.
`validate` (so also `sync`) reports each as an error; `diff`, `eject`, `doctor` report them; `migrate` and `update`
check the value they are about to write and write nothing on a finding. An empty `providers: {}` is accepted. The
dashboard settings save goes through `collectConfigIssues`, so it refuses too. Every other unknown harness value keeps
failing validation. `--harness` on sync/diff/eject: accept only `claude-code`, refuse any other value.

**D3 Ollama.** All of it goes: `providers` schema, `isOllamaRouted`, provider map in `resolveModel`/`speeds.json`,
gateway and `ANTHROPIC_*` lines in `.concertino.env`, doctor checks, `provider:` label, `CONCERTINO_PROVIDER`, the
launch plan and preset provider choices, the settings screen entries, `config/examples/opencode-ollama.json`.

**D4 `run.start` fields.** `harness` and `provider` are removed (a constant carries no information). Readers to change:
`lib/ui/reducer.js`, the drill-down header/timeline/cost line and restart path, the archive screen's harness column and
filter, the fleet metrics harness breakdown (model breakdown stays), the fleet controller's address-failure gate
(`run.harness !== 'claude-code'` must go, or every new run would be refused), `merge-pr.sh`, `merge-stack.sh` and
`lib/stack-common.sh` (the codex/opencode skip of the permission check goes: the grant is always checked, which is
stricter). Old logs keep the fields; nothing may fail on them. Verify with the saved helio logs under
`.concertino/replay/helio-2026-12-29/` in the main checkout, read only.

**D5 Scripts.** `resolve-speed.sh [SPEED]`, always `claude-code`, output drops `harness` and `provider`.
`setup-worktree.sh <TICKET_ID> <BRANCH> [SPEED] [STACK_MEMBERS]`: the 4th argument moves; update `stack.sh` and every
other caller and test. `READY harness=`, `provider=`, `harness_source=` go. `.concertino.env` loses
`CONCERTINO_HARNESS` and `CONCERTINO_IMPLEMENTED_HARNESSES`. An old orchestrator prompt (a running session, or an
un-re-synced `.claude/agents/`) passes a 4th argument: empty, or `claude-code` on the address-failure resume path and
for a `harness:claude-code` label. So for a ticket id that is not `STACK-<n>`, a 4th argument of exactly `claude-code`
is accepted and ignored with a note on stderr; any other value keeps failing as today. It has a test. Re-render the
tracked `scripts/concertino/` copies from the branch, using a scratch copy of the config with the removed keys deleted
(this repo's own config is refused after task 1.1).

**D5a Stored and configured launch commands: refuse, never rewrite.** No removed CLI or provider is ever started. The
dashboard goes with CON-345, so these rare cases get a clear refusal, not a translation.

One pure predicate (in `prompt.js`) takes `(command, env)` and returns a message, or null. It matches when the
command's binary (first word, basename) is `codex` or `opencode`, or `env` sets `CONCERTINO_PROVIDER`. The message
says that Concertino runs on Claude Code only and what to do: delete `dashboard.launchCommand`, or remove the queued
ticket and launch it again. It is applied in **two** places:
1. `submitTicket` (`prompt.js`), before `session.spawn`: it returns `{spawned: false, error}`, the path every failed
   launch already takes.
2. `restartConfirmed` (`control.js`), **before** `session.kill`, so a refused restart does not destroy the live session.

Why two places are enough (checked with `git grep` at 54a4990):
- *Session starts:* the only `session.spawn` call is `prompt.js` `submitTicket`. `session.js`'s `new-session` /
  `new-window` / `respawn-window` are reached only through that `spawn`, or start an idle placeholder. Callers of
  `submitTicket`: `launcher.js` `launch` and `launchSpec`; `control.js` `restartConfirmed`; `controllers/drilldown.js`
  restart (through `restartConfirmed`); `controllers/fleet.js` address-failure twice (fixed `claude` command); and the
  `n` prompt, queue tick and force-start (through the launcher).
- *Readers of a launch command:* `dashboard.launchCommand` in `launcher.js` (default command and `specFor`),
  `controllers/launchpad.js` (launch plan, `ctx.cfg.launchCommand`, baked into the queue) and
  `controllers/drilldown.js` (restart base); the queue's batch `launchCommand` in `watch.js` (tick) and
  `controllers/fleet.js` (force-start, bulk force-start), with `perTicket` specs beside it, stored and reloaded by
  `queue.js` / `queue-cache.js`; `ctx.launcher.launchCommand` in `controllers/fleet.js` and `launchpad.js` (new
  queues); `screens/fleet/render.js` and `screens/launchplan.js` only display or parse it. Every one of them starts a
  session only through `submitTicket`.

A saved preset with `harness` / `provider` fields keeps loading; the fields are ignored. A queued row's env without
`CONCERTINO_PROVIDER` is passed as before. Tests: a restored queue whose batch `launchCommand` names `codex`, and one
whose `perTicket` row does, spawn nothing and show the message; a row with a provider env likewise; a configured
`codex` launch command confirmed in the launch plan and run by a queue tick spawns nothing; a refused restart does not
call `session.kill`; a `claude` command still launches; an old preset loads.

**D6 Roles and renderer.** `renderBody`/`block` lose the harness parameter; codex/opencode branches go and the Claude
branch's text stays byte for byte, except the sentences that name a removed harness (e.g. the Linear tool presence
rule, "Codex or OpenCode there is no equivalent per-spawn call", the **Codex** paragraph under "Per-spawn model
overrides", Setup step 1's harness-label check and `HARNESS_OVERRIDE`). Delete sentences; do not reflow.

**D7 This repo's other files.** `git rm -r` the tracked `.codex/`, `.opencode/`, `.cursor/` OpenSpec files. Keep the
`.gitignore` entries for codex/opencode/AGENTS.md renders under a neutral comment: deleting them would make leftovers
of earlier renders show as untracked in existing checkouts and dirty them. This is a stated exception in the PR.
`concertino sync` deletes nothing old in consuming projects; docs say the old files can be deleted by hand.
`concertino.config.json` is untracked, so this PR cannot change it; the driver/owner edits the main checkout's copy
after the merge (lines listed in the report).

**D8 Specs.** A capability wholly about removed behaviour (likely `opencode-harness`, `model-providers`,
`cli-harness-flag`, `harness-identity`, `delivery-prompt-expansion`, `validate-ticket-local-provider`, maybe others:
check each) has its `openspec/specs/<name>/` directory deleted with `git rm`: OpenSpec cannot archive a capability
down to zero requirements. Partly affected specs are edited directly: remove the requirement or scenario about a
removed harness/provider and fix sentences that name one; keep every requirement about surviving behaviour. The only
delta file in this change is the new `claude-code-only` capability.

**D9 Tests.** Delete tests only for removed features. A test that covers surviving behaviour through a codex fixture is
rewritten to claude-code, not deleted. New tests: every refusal finding with its line number, migrate/update writing
nothing, claude-only and no-`harnesses` configs passing, a new run being eligible for address-failure, an old log with
`harness` fields still reducing. Files named in `test/run.js` (`ALONE`, `HINTS`) must keep existing or be edited out.
`removed-tests.md` in this change directory lists every removed test file and every removed test case (by name), each
with the removed feature; it goes into the PR body.

**D10 Render proof.** The "before" render of concertino's, helio's, graft's and rama's configs was made at 54a4990
with `sync --harness=claude-code` into a scratch folder. After the change, render the same four (concertino's with the
removed keys deleted from the scratch copy) and `diff -r`; every hunk must be an intended change, summarised in
`render-proof.md` in this change directory without local paths. Run `validate` and `doctor` against each scratch copy.

## Risks / Trade-offs

- [An old prompt resuming a new run passes some other 4th argument] → only with old prompt and new scripts at once; the
  PR's post-merge notes say to re-sync and restart running sessions.

- [The global `concertino` follows the main checkout, whose own config names codex, opencode and ollama] → `sync`
  there is refused after merge until those lines are deleted; reported to the driver before the merge.
- [Other lanes' branches change the same files] → delete-only edits, no reflow; rebase/merge conflicts are resolved by
  whoever merges second.
- [A deleted branch of code was also serving Claude Code] → the render proof and the surviving tests.

## Planner Notes

Self-approved: D1, D4, D5, D7 (breaking changes the ticket and the owner's design already call for).
