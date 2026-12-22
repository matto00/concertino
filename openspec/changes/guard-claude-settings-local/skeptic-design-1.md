## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- Read ticket.md, proposal.md, design.md, tasks.md and the spec delta. No TODO or TBD. AC1-AC5 each map to a task.
- Read guard-paths.cjs, guard-shell.cjs, agent-guard.cjs, env-keys.cjs and docs/agent-guard.md at 16aa531 (the change dir is the only untracked content).
- env-keys.cjs prints only names matching `^[A-Z][A-Z0-9_]*=`; JSON lines start with `"`, so the exemption is sound as planned.
- Probe of the current guard with a synthetic temp HOME (fake .env in $HOME/.claude):
  - REFUSE: `grep -r FAKE <absolute>/.claude`, `cd ~/.claude && cat .env`, `cat $D/.env`, `cat "$CLAUDE_CONFIG_DIR/.env"`
  - ALLOW: `grep -r FAKE ~/.claude`, `grep -r FAKE "$HOME/.claude"`, `find ~/.claude -type f -exec cat {} +`
  Env files are refused by name whatever the parent is. A rule that needs the `.claude` parent loses that, and the design covers only part of the gap.

### Verdict: REFUTE

The approach (one path predicate, stricter copy rule, names only) is sound. These cases need a stated decision, because an implementer following the text would leave them open. Small edits to design.md, the spec delta and tasks.md are enough.

### Change Requests
1. Unresolved parent with a known cwd. `cat "$CLAUDE_CONFIG_DIR/settings.local.json"` and `cat $D/settings.local.json` (D set outside the command) are not covered by Decision 1, which handles only an unknown cwd. By its predicate the parent is the literal `$D`, so both are allowed, while the `.env` forms are refused. Say whether a `settings.local.json` whose parent segment is an unresolved variable or a command substitution is refused (parity says yes) or is a documented limit. Add a test either way.
2. Globs under an unknown cwd. Decision 3 needs the parent to name `.claude` "literally, by glob, or as the resolved cwd", or the glob to hold `settings.local`. So `cd ~/.claude && cat *.json` and `cd "$X/.claude" && cat s*.json` are allowed: the cwd is unknown and Decision 1's refusal is only for the bare literal name. `cd ~/.claude` is the natural way to reach the home file. Specify the behaviour (for example, resolve a leading `~` and `$HOME` in `cd`, and/or keep the last segment of an unresolved cd target) and add a scenario.
3. Home directory walks. Decision 8 and the spec say the home file is covered "in any directory including the home directory", but `grep -r KEY ~/.claude`, `grep -r KEY "$HOME/.claude"` and `find ~/.claude -type f -exec cat {} +` are not walked (probe above: `~` is not expanded and unknown variables are skipped). Either expand a leading `~` / `$HOME` for walk operands (and for Decision 4's `rg` operand) with tests, or record it as a limit in design.md and docs/agent-guard.md and narrow the spec wording. The first is strongly preferable: these are the obvious ways to search the home file.
4. Decision 8, `~/.claude/settings.json`. The ticket (AC6) asks about the home `settings.json` too. The reason given against protecting `settings.json` by name is about the project file (tracked, holds the guard wiring). It does not apply to the home file, which can be told apart by path without opening it. Either cover `$HOME/.claude/settings.json` or give the reason for not doing so, so the ticket comment records real reasoning.

### Non-blocking notes
- Once Read is refused, the Edit tool cannot change `.claude/settings.local.json` either (Edit needs a prior Read). AC3 puts writing out of scope, but docs/agent-guard.md should say that a person edits this file, since check-agent-merge-permission.sh and the config reference point people at it.
- Decision 3's "glob text holds `settings.local`" branch refuses `cat config/settings.local*`, although the spec says such a file outside `.claude` is not protected. State that this over-refusal is intended.
- A shell read through a symlinked directory (`cat link/settings.local.json`, link -> .claude) passes the name predicate. Worth a line under limits.
- When a tree holds both an env file and the settings file, following the first refusal's `--exclude` leads to a second refusal. The recursive route text could name all the excludes together.
