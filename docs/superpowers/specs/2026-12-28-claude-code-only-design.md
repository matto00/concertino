# Claude Code only, and a CLI for agents

Status: draft for review, 2026-12-28. The owner chose both removals by form.

## Why

- Every logged run in helio, concertino and rama used Claude Code.
- Since escalations got ids in September, none was answered only from the dashboard. All 8 "dashboard" answers are a
  second entry for an answer given elsewhere. It was used in August: 23 launches and up to 19 answers, all in concertino.
- About 16,500 of the 19,600 lines in `lib/ui` exist only for the dashboard.
- Three harnesses make every rule in the prompts carry exceptions.

After this the owner talks to the driver, the driver and the agents use the CLI, and nothing else asks the owner anything.

## Removed

| Area | What goes |
| ---- | --------- |
| Dashboard | `watch`, the screens, launch pad and its queue, presets, sessions view, tmux handling, run controls, watch lock |
| Answer paths | `--await`, `--wait-only`, `tui-attached.sh`, `concertino answer`, the fleet pane's draft-an-answer buttons |
| Harnesses | `adapters/codex`, `adapters/opencode`, `providers.ollama`, the `harness:` label, rendered `.codex`, `.opencode`, `.cursor`, `AGENTS.md`, `opencode.json` |
| Prompt text | Every Codex and OpenCode branch in the roles |

Things that depend on these today and must change in the same PR: `cleanup.sh` asks a fast-forward question through
`--await` (it becomes the warning it already prints when no dashboard is attached); `adapters/claude-code/command.md`
describes every old answer path; `/concertino-address-failure` is launched by the dashboard and becomes a command the
driver runs; `npm test` lists each test file by name.

Thirteen `lib/ui` modules, about 3,200 lines, are still used by other commands. They move to `lib/run/`: event reading,
the reducer, ticket providers, retention and formatting. Specs for removed behaviour are removed through an OpenSpec
change, not left behind.

The fleet pane stays: lanes, phases, tickets, PRs, cost. It shows an open question but cannot answer it.

## The CLI that remains

Rules for every command: no prompts, `--json` on anything that reports, a documented exit status, and errors that name
the next command to run. Bare `concertino` prints the fleet snapshot.

| For | Commands |
| --- | -------- |
| A run | `next`, `done`, `ask`, `verify`, `rule`, `fleet`, `report` |
| A ticket | `ticket check` |
| The order of work | `queue` and its subcommands ([queue design](2026-12-28-queue-design.md)) |
| Setup | `init`, `sync`, `diff`, `validate`, `doctor`, `prune` |

| Today | Becomes |
| ----- | ------- |
| `init` wizard | `init` with flags. The driver asks the owner what it needs through the form |
| `eject` | `sync --print <role>` |
| `update`, `migrate` | Edit the config and run `sync`, which adds missing fields and says so |
| `upgrade` | Part of `doctor`, which already checks drift |
| `gates` | `validate` lists them, `run-gate.sh` runs them |
| `completion` | Removed: nobody types these commands |

## Approaches considered

| Approach | Trade-off |
| -------- | --------- |
| **Delete, in three PRs (picked)** | Clean. Git keeps the history |
| Move the dashboard to its own repo | Costs upkeep for something unused |
| Hide it behind a flag | Keeps all the code and every exception |

## Order

1. Remove Codex, OpenCode and Ollama. Independent of everything else.
2. Remove the dashboard, once verified answers have settled ten real escalations.
3. Trim the remaining commands and move the shared modules.

## Consequences to accept

- **CON-83, local-first delivery, closes** (owner, 2026-12-28). CON-74, marked Urgent, has no subject left either.
- The README, the package keywords and `~/CLAUDE.md` describe three harnesses. The first two change in step 1.
  `~/CLAUDE.md` is the owner's file and needs their approval.
- A project whose config names a removed harness gets a clear refusal from `sync`, with the line to delete. Only
  concertino's own config does today.

## Done when

- No file outside history and changelogs mentions a removed harness or the dashboard.
- `sync`, `doctor` and a full delivery work in helio, rama and graft.
- `npm test` loses only tests of removed features, listed in the PR.
