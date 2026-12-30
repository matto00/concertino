# Render proof (CON-330, design D10)

## Method

- Before: `sync --harness=claude-code` run by the `bin/concertino` of an export of `origin/main` at `e525fc8` (CON-351
  included, merged into this branch), into empty scratch directories.
- After: this branch's `bin/concertino sync`, same configs, into other empty scratch directories.
- Configs: copies of this repository's, helio's, graft's and rama's configs. Nothing was synced into any of those
  checkouts. Only this repository's copy holds removed values; the "after" render uses a copy with them deleted.
- `.concertino.env` was not opened or compared (see "Not done").

## Refusal on the unchanged copy of this repository's config

`validate` with the new code reports three errors and exits non-zero:

```
<cfg>:4: delete "codex" from "harnesses" (Concertino runs on Claude Code only)
<cfg>:5: delete "opencode" from "harnesses"; also remove the comma at the end of line 3 (Concertino runs on Claude Code only)
<cfg>: delete lines 95-105 ("providers.ollama") (Concertino runs on Claude Code only)
```

The helio, graft and rama copies report no removed value.

## Results

| Project copy | sync | validate                 | doctor                               |
| ------------ | ---- | ------------------------ | ------------------------------------ |
| concertino   | 0    | valid, 1 warning         | environment ready, 2 warnings        |
| helio        | 0    | valid, 5 warnings        | environment ready, 2 warnings        |
| graft        | 0    | valid, 1 warning         | environment ready, 1 warning         |
| rama         | 0    | valid, 3 warnings        | environment ready, 2 warnings        |

## Differences, before against after

The same set of files differs in all four, and no file is added or missing:

- `.claude/agents/concertino-{auditor,evaluator,orchestrator,skeptic}.md`
- `.concertino/workflow-state.template.md`
- `scripts/concertino/{README.md,cleanup.sh,emit-event.sh,merge-pr.sh,merge-stack.sh,resolve-speed.sh,setup-worktree.sh,speeds.json,stack.sh,lib/stack-common.sh}`

The `.claude/agents`, template and `speeds.json` differences of the helio render were read line by line. Each one
removes Codex or OpenCode text, the `harness:` label paragraph, the 4th `setup-worktree.sh` argument, or the other
harnesses' model tiers. The script differences are this change's own edits to `core/scripts/`.

## Not done

- A comparison of the `.concertino.env` key names before and after. The agent guard refused the command that did it,
  so the step is parked. From the source (`renderEnv` in `lib/cli/render.js`), the keys no longer written are the
  harness and provider ones.
- AC4 on the real checkouts (helio, rama, graft), and one real delivery in helio: after merge.

## `git grep -iE 'codex|opencode|ollama'` leftovers

Outside `openspec/changes/`, `docs/superpowers/`, the dated audit documents and `test/`:

| File                       | Why it stays                                                        |
| -------------------------- | ------------------------------------------------------------------- |
| `lib/removed.js`           | the refusal has to name what it refuses                             |
| `docs/config-reference.md` | "Claude Code only": lists the refused values and the leftover files |
| `docs/dashboard.md`        | says which launch commands are refused; one quoted ticket title     |
| `.gitignore`               | old rendered files stay ignored in existing checkouts               |

In `test/`, the matches are tests of the refusal, tests that old run logs, presets and queue files still load, old
fixtures, and incidental strings.
