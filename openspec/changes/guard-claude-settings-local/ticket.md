# CON-315: Agent guard: protect .claude/settings.local.json like an env file

## Description

The follow-up policy's dispatch check reads Linear labels with `LINEAR_API_KEY`. In helio the key now lives in
`.claude/settings.local.json` under `"env"`, which Claude Code sets for every command and agent. The agent guard
(`core/scripts/lib/guard-paths.cjs`, `isProtectedName`) protects only `.env`, `.env.*` and `.concertino.env`, so any
agent can cat, grep or list that file and put the key in a transcript.

## Acceptance criteria

1. The guard refuses reading, searching, copying or printing `.claude/settings.local.json` (any directory) by every
   route it already covers for env files: Read and Grep tools, shell readers, globs, symlink targets, and directory
   walks such as a recursive grep.
2. The refusal names a route: to check a variable, test it by name (`[ -n "${VAR:-}" ]`).
3. Writing the file through Claude Code's own settings flow is out of scope; the guard does not block Claude Code from
   loading it (it stays a PreToolUse hook on agent tool calls only).
4. Tests are red on the current code for each route and green after; mutation markers match the existing guard tests.
5. The secrets rule text in role prompts and the fleet-driver skill (section 19) names the file.
6. Decide whether `~/.claude/settings.local.json` and `settings.json` files holding an `env` block are covered, and
   record the decision with its reasoning (design.md, and a comment on the ticket posted by the orchestrator).

## Run constraints (binding on every agent)

- Never read, search, cat, grep or print any `.claude/settings.local.json` in any repo, including this repo's own and
  the worktree's. Tests use synthetic fixtures in temp dirs with fake values. Same for `.env`, `.env.<name>` and
  `.concertino.env`.
- No environment dumps (bare env, printenv, set, export -p, /proc/*/environ). Check a variable by name only.
- Do not touch the helio repo; do not run `concertino sync` in helio.
- Never `gh pr merge --auto`. No claude.ai session links in PRs or commits. Quoted heredocs only (<<'EOF').
- Cap parallel test or probe work at 3-4 workers under `nice -n 19`.
- Out of scope: CON-299 (parked guard tidy-ups), CON-316 (evidence size).
