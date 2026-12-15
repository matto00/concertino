## Skeptic Report — design gate (round 2, skeptic-design-2.md)

### What I verified (with evidence)
- Tickets CON-261, CON-286 and CON-247 re-read from Linear. `ticket.md` carries every criterion, and each row of the design's criteria map points at a decision that does meet it.
- Round 1 change requests, each against the current text:
  1. Monitor with no `command`: settled. D6 allows it and refuses only a non-string one. The spec has the sentence and a scenario.
  2. Base directory: settled. D3 "Directories" starts from the payload `cwd`, follows literal `cd`, substitutes literal assignments, and allows and lists an unknown variable. The spec has the `cd <worktree> &&` scenario.
  3. Four false refusals: settled. `git grep`, prose words with whitespace, `jq`/`yq`/`--jq` filters, and bare `*`/`**/*` are all allowed in D3 and D4.
  4. Evaluator clean worktree (`core/roles/evaluator.md:149-157`): settled. `cp`/`mv`/`install`/`rsync` pass when the copy stays protected, a copy into a directory is answered, and a copy to another name is refused.
  5. Leak shapes: settled. `find` into another program gets the walk; the Grep tool over an env file that is not ignored, and `docker compose config`, are listed limits.
- Claude Code docs: a `Bash|Monitor` matcher receives Monitor's own input; `${CLAUDE_PROJECT_DIR}` stays at the session's start directory while `cwd` follows the agent, which is what D3 and D7 assume. Exit 1 does not block; I confirmed a missing script makes `node` exit 1.
- Codex docs: `Bash` covers shell and unified exec and carries `tool_input.command`. `write_stdin` does not run PreToolUse again, so failing closed on a missing `command` does not break polling.
- OpenCode docs: one default export with `server()`, `setup()` and `id` is the documented form; V1 minimum 1.18.29. Throwing blocks on both.
- Live code: `readSettingsJson` (`lib/cli/emit.js:35`) is the only reader behind both existing mergers and `diff.js:125`, so D7's malformed-file rule can be built in one place. `noteRendered` is exported for the "unchanged but recorded" case. `cmdSync` has one end point where a non-zero exit can be set after the render manifest is written. `persist-evidence.sh` has one `cmp` and one `cp`, both of which D9 covers. Node is already a hard dependency of the scripts.
- Role prompts and the fleet-driver skill order no command the guard would refuse (`git grep` over `core/roles` and `skills`).

### Verdict: CONFIRM

All criteria are covered, the merge and removal rules are safe for a tracked settings file, and I found no common command wrongly refused and no common leak shape left unnamed.

### Non-blocking notes
1. **New rendered paths can stop worktree setup.** `setup-worktree.sh` (CON-253) fails when a rendered path is neither tracked nor gitignored. With the guard on by default, the next sync adds `.claude/settings.json`, `.codex/hooks.json` or `.opencode/plugins/concertino-agent-guard.js` to repos that have no rule for them. The failure is loud and names the path, so this is not blocking, but `docs/agent-guard.md` and the "Rendered output" docs should say to track or ignore them.
2. Test the form agents use most for long messages: `git commit -m "$(cat <<'EOF' ... EOF)"` and `gh pr create --body "$(cat <<'EOF' ...)"`, with an apostrophe and `.env` in the body. A heredoc inside a quoted substitution is where the tokenizer is most likely to fall into the parse fallback, which would refuse it.
3. Apply the whitespace-is-prose rule to `proc-environ` too. D3 states it only for `env-file-read`; `emit-event.sh ... reason="read /proc/1/environ"` should pass.
4. Consider `ln -s` (same rule as `cp`: the link keeps a protected name), `file`, and `tee` writing to a protected path. None prints the env file.
5. `for f in .env .env.example; do` needs a decided treatment: `for` is not in the keyword list, so it is refused as an unknown program.
6. Limits worth adding to the docs: `diff -r` over two trees with differing env files (prints the lines, reproduced with invented values), `rg --hidden` where the env file is not ignored (reproduced), `cat $(find ... -name .env)`, and `find ... | while read f; do cat "$f"; done`.
7. Merge: say what happens to the group's `matcher` when our handler already exists. "Update the handler in place" would leave an old matcher after a later release widens it. Update it when the group holds only our handler.
8. Redact on bytes (or latin1), so a non-UTF-8 file with a match is not altered elsewhere.
