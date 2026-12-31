# CON-330: Remove Codex, OpenCode and Ollama support

## Description

Concertino runs on Claude Code only, and nothing in it mentions another harness.

**Why:** Every logged run in helio, concertino and rama used Claude Code. Three harnesses put exceptions in every rule and prompt.

## Acceptance criteria

1. Both adapters, the Ollama routing, the per-ticket `harness:` label and the files rendered for other harnesses are gone, along with their tests and specs.
2. The roles have no Codex or OpenCode branches.
3. `concertino sync` refuses a config that names a removed harness and says which line to delete (file, line, what to delete). `concertino migrate` and `update` never write such a value again.
4. `sync`, `doctor` and one real delivery work in helio, and `sync` and `doctor` in rama and graft.
   Only the scratch-render part can be done before the merge (see "Constraints"); the rest is listed in the PR as
   remaining, with exact commands, and is not ticked.
5. The README and package keywords describe Claude Code only.
6. The PR lists every test it removes, each for a removed feature.

## Must not

- Edit `~/CLAUDE.md`. Draft the new wording of its concertino paragraph in the PR body.

## Constraints (from the fleet driver)

- Only step 1 of `docs/superpowers/specs/2026-12-28-claude-code-only-design.md`. The terminal dashboard, `--await`,
  `--wait-only`, `concertino answer`, `tui-attached.sh` and tmux handling stay (CON-345).
- History stays: `CHANGELOG.md`, archived OpenSpec changes, design documents, dated audit documents, old run logs.
  Old logs carry `harness` / `provider` fields and must still be read.
- After the change, `concertino sync` output for Claude Code is identical to today's except for intended text.
- Do not change anything in helio, rama or graft, and do not read an env file there.
- `.claude/settings.json` and the agent guard's rules are the owner's: do not change them.
- Other lanes edit shared files (`core/roles/orchestrator.md`, `skeptic.md`, `evaluator.md`, `emit-event.sh`,
  `cleanup.sh`, `lib/ui/reducer.js`, `drilldown.js`, `lib/config.js`, the config schema, `setup-worktree.sh`). Delete whole
  sentences and branches; never reflow surrounding text.
- This repository is public: no private data and no local machine paths in committed files.
