# CON-142 verification

## Selftest passing

`nice -n 19 npm run test:selftest`

```
selftest.test.sh (CON-142: real sync of the helio example, asserted)
  ok   helio example renders: rendered 81 files, 17 prompt files and 26 var uses checked
  ok   unknown block in a role template -> FAIL [token] .claude/agents/concertino-executor.md has an unrendered token: {{block:noSuchBlock}}
  ok   misspelt var in a role template -> FAIL [empty-var] {{var:project.nmae}} in executor.md renders to nothing
  ok   role source truncated -> FAIL [size] .claude/agents/concertino-skeptic.md: body is 19 bytes, expected at least 5000
  ok   config without commitTrailer -> FAIL [pinned] .claude/agents/concertino-orchestrator.md does not contain "Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>"
  ok   config with another frontend port base -> FAIL [pinned] the rendered env text lacks CONCERTINO_FRONTEND_PORT_BASE=5173
  ok   config that changes the guard hook -> FAIL [hooks] .claude/settings.json does not wire the guard hook for matcher Bash|Monitor|Read|Grep
  7 passed, 0 failed
exit=0
```

## Selftest failing on a broken template

Same command with `{{block:noSuchBlock}}` appended to the real `core/roles/executor.md`
(restored afterwards). Excerpt:

```
  FAIL helio example renders
       FAIL [token] .claude/agents/concertino-executor.md has an unrendered token: {{block:noSuchBlock}}
       FAIL [token] .codex/roles/concertino-executor.md has an unrendered token: {{block:noSuchBlock}}
       FAIL [token] .codex/agents/concertino-executor.toml has an unrendered token: {{block:noSuchBlock}}
  ...
  1 passed, 6 failed
exit=1
```

The other failures are red cases that copy the broken core: each requires only
its own assertion to fail, so the extra `token` failure fails them too.

## Assertions no `--core`/`--config` input can drive

Shown once by damaging a copy of a scratch render and running
`test/scripts/lib/selftest-assert.js` on it. Each run exited 1.

```
== settings.json and hooks.json emptied (exit 1)
FAIL [hooks] .claude/settings.json does not wire the guard hook for matcher Bash|Monitor|Read|Grep
FAIL [hooks] .codex/hooks.json does not wire the guard hook for matcher Bash
FAIL [empty] .claude/settings.json is empty
FAIL [empty] .codex/hooks.json is empty
== executor agent, opening frontmatter lines cut (exit 1)
FAIL [frontmatter] .claude/agents/concertino-executor.md does not start with a --- block
== executor agent, name line changed (exit 1)
FAIL [frontmatter] .claude/agents/concertino-executor.md frontmatter lacks "name: concertino-executor"
== command without frontmatter (exit 1)
FAIL [frontmatter] .claude/commands/concertino-deliver.md does not start with a --- block
FAIL [pinned] .claude/commands/concertino-deliver.md does not contain "helio"
== a script lib file emptied (exit 1)
FAIL [size] scripts/concertino/lib/field-answers.js: 0 bytes, its source has 3913
FAIL [empty] scripts/concertino/lib/field-answers.js is empty
```

## What can make it fail

- The sync exits non-zero.
- An expected role, command, prompt, `AGENTS.md`, hook, script, law or generated file is missing.
- Any written file is empty.
- A prompt body is under its floor (5000 bytes for roles, 1500 for the others).
- A claude-code agent or command has no frontmatter block, or an agent's block lacks its `name:` line.
- A copied script or law is smaller than its source, or a `.sh` file is not executable.
- `.claude/settings.json` or `.codex/hooks.json` does not parse or does not wire the guard hook.
- `speeds.json` does not parse or its budgets differ from 3/3/2/2.
- The env text the renderer produces lacks a pinned base branch, worktree base or port base,
  or the written env file's size differs from that text.
- The project name, ticket id or commit trailer is missing from a pinned file.
- A `{{...}}`, `<change-dir>` or `<base>` token is left over, or a `{{var:...}}` renders to nothing.
- The manifest and the files on disk differ, or there are fewer than 81 files.

## What it does not cover

- The content of the written `scripts/concertino/.concertino.env`. The file is never opened,
  because its name is on the secrets list the agent guard enforces. Its values are checked on
  the renderer's output, so a written file with wrong content of the same size passes.
- OpenCode output (`helio.json` declares only claude-code and codex).
- Wrong but non-empty text, a block that renders wrongly or empty, or a lost section that
  leaves a body above its floor.
- Script and law contents beyond size. Other keys of the two hook files.
- Adapters are always read from the repo, so no red case injects a broken adapter template.
- `{{var:...}}` use inside block strings in `lib/cli/render.js`.

## Full suite

The `npm test` chain run step by step with `node --test --test-concurrency=2`, under `nice -n 19`:

```
# tests 4770
# pass 4770
# fail 0
suites=61 failed=0
```

Run locally on Node 22 only.
