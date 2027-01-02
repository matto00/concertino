# Reachability and "no outside user" results, on the final tree

## Method

Every relative `require`/`import`/`require.resolve` in tracked code under `bin/`, `lib/`, `hooks/`, `core/scripts/`
and `scripts/` was resolved. Then each name in a `lib/` module's exports was searched for a user outside that module.

## Reachability

- Before deleting: the only edges from staying code into removed files were `bin/concertino` to `lib/cli/watch.js`
  and `lib/cli/answer.js`, and the reached `lib/ui/` modules were the 13 of D1.
- After: no unresolved relative `require`, except that the script does not try the `.d.ts` extension for the seven
  `hooks/fleet-pane/*` imports of `../../types` (`types/index.d.ts`).
- `lib/` has 72 files. The only one without a requirer is `lib/next/replay.js`, which is run by hand.
- `git grep` for paths of the deleted files finds nothing in shipped text (see the sweep below).

## The merged tree (`b151e2b0`, CON-365, merged in)

- Re-run: no unresolved relative `require`; `lib/` has 74 files (CON-365 added `ask/away.js` and `cli/away.js`), and
  the only one without a requirer is still `lib/next/replay.js`. CON-365 uses nothing this change removed from
  `lib/ui/store.js`; its `AWAY_TICKET` and the `listTickets` filter are kept.
- Searched again for the deleted specs' and files' names: no mention. Searched again for the removed commands, modes
  and screens: only the removal messages, the text and specs that say a thing was removed or is refused, the
  `dashboard` config keys marked "No longer used", and the two kept spec ids.
- In resolving, CON-365's text that named `concertino answer`, `watch` or a waiting caller was brought in line.

## The merged tree (`343614a3` merged in, `a098e031`)

- Re-run by script over tracked code: no unresolved relative `require` (`.d.ts` now tried); `lib/` has 77 code files,
  13 of them under `lib/ui/`, and the only one without a requirer is `lib/next/replay.js`. Every destructured or
  namespaced import resolves to an existing export.
- Main added no use of a removed module or function. `test/port-block.js` stays whole: `test/blocked-ports.test.js`
  uses every export of it. CON-230's port rule is in `setup-worktree.sh` and that test; only the launch plan's copy of
  the arithmetic went with the launch plan.
- The names of the functions removed from `emit-event.sh` are still found only in the old-script fixture.
- The D12 search again: brought in line were main's new text naming `concertino answer` or the dashboard
  (`docs/config-reference.md`, `specs/github-ticket-ids`, the address-failure text in the orchestrator role, two lines
  of `docs/driver-rulings.md` and `docs/form-answers.md`) and one new test that copied `tui-attached.sh`. What still
  matches is the removal messages, the refusal and the text and specs that say so, their tests, the fixture and the
  dated audits.
- helio check, read-only with `--out` at helio, from `a098e031`: `fleet`, `fleet --json`, bare `concertino`,
  `report tokens`, `report rounds`, `prune --dry-run` and `validate` each exited 0. Pass.

## Removed beyond D7's list, or different from it

- `lib/ui/tickets/local.js`: `readTickets` and `parseTicket` are removed (D7 says `readTicket(s)` stays; no staying
  code calls `readTickets`), with `fetchTickets`, `resolveTeam`, `launchPadStatus`, `teamKeyFromConfig`,
  `stateTypesFromConfig`, `teamNotFoundMessage` and `createTicket`.
- `lib/config.js`: the helpers only the settings screen used (`getAtPath`, `loadSchema`, `resolveRef`, `flattenNode`,
  `flattenSchema`, `schemaSectionOrder`, `SCHEMA_PATH`), and the launch-pad team-key warning.
- `lib/ui/ticket-text.js`: `resolve`, whose only caller was the drill-down.

## Exports with no user outside their module, kept

| Module | Names | Why |
| --- | --- | --- |
| `followup-survival.js` | `weekStart` | used inside the module |
| `removed.js` | `removedBinary` | used inside the module |
| `ui/fleet-ticket-cache.js` | `cachePath` | used inside the module |
| `ui/linear.js` | `MAX_TICKETS`, `QUERY`, `deriveEpics` | used inside the module or by its tests |
| `ui/reducer.js` | `TIER2_KINDS`, `TIER3_KINDS` | D1 and D7 leave the reducer unchanged |
| `ui/escalations.js` | `shapeOf`, `targetOf`, `pickTarget`, `formatOpenList` | D7 leaves their behaviour; their caller was `concertino answer` (follow-up) |

## Functions removed from `emit-event.sh` (D3)

The function definitions of `core/scripts/emit-event.sh` at the merge base, less those at the head: `read_raised_field`,
`event_escalation_id`, `raise_info`, `disarm_kill`, `answer_logged`, `event_plan`, `try_resolve_from`, `try_resolve`,
`on_kill`, `log_state` and `close_unanswered`.

`git grep -nwE` for those eleven names over `core`, `lib`, `scripts`, `bin`, `hooks`, `test`, `skills` and `adapters`
finds them only in `test/scripts/fixtures/old-emit-event/emit-event.sh`, a frozen copy of an older script that defines
the ones it calls. No remaining path calls a removed function.

## helio check (task 6.4)

Run read-only with `--out` pointed at helio, from the tree committed as `1fcafde5`. Each exited 0: `fleet`,
`fleet --json`, bare `concertino`, `report tokens`, `report rounds`, `prune --dry-run` and `validate`. Pass.
`report followup-survival` and `report parked` were not run.

## The sweep of shipped text (after evaluation-3)

Scope: every tracked file except `test/`, `openspec/changes/`, `docs/superpowers/`, the dated audits and
`docs/verification-vacuity-2026-09.md`. Searched with `git grep`:

1. The name of each deleted spec.
2. The basename of each deleted file.
3. Each function or constant name that was defined in code at the merge base and is defined nowhere now (445 names,
   those holding a capital or an underscore, by a script).
4. Terms: launch plan, launch pad, the `n` prompt or key, METRICS, dashboard, TUI, drill-down, screen, panel, wizard,
   key binding, preset, queue runner, reap, tmux, window, pane, watch lock, sessions view, status line, footer, banner,
   mouse, scrollback, quick start, force start, multi-select, run archive, mark done, poll loop, waiter, answer
   command, `answer.json`, `--sub`, `--total`, `--channel`, escalation timeout.

What it found was corrected. In `lib/ui/reducer.js`, `escalations.js` and `retention.js` only comments changed, except
that `formatOpenList` now says to raise a question again with `answer_via=form` instead of printing
`concertino answer` commands. In `lib/ui/linear.js` the GraphQL operation name no longer says launch pad.

What still matches, and why:

| Hits | Why they stay |
| --- | --- |
| `concertino watch`/`answer`, `--await`, `--wait-only` in `bin/`, `emit-event.sh`, `core/scripts/README.md`, specs | they say the thing was removed or is refused |
| the `dashboard` config block: schema, `config.js` and its `Dashboard` heading in `validate`, `prune`, `retention.js`, `removed.js`, specs, docs | a live config key; its old keys (`tmuxSession`, `reapDeliveredAfterMinutes`, `launchPad`) say "No longer used" |
| `dashboard` as an event role and resolution channel; `answer.json`; `escalation.timeout`, `escalation.malformed`, `run.spawn`, `run.override`, "mark done" in the reducer and queue | readers of older logs, or behaviour that stays |
| `window` as a variable and field name in `reducer.js`; time windows | the reducer's liveness input, unchanged; or an unrelated meaning |
| `waiter`, `reap` in `await-sentinel.sh` and the orchestrator role; `poll loop` in `emit-event.sh` | a shell process waiting, or a statement about an older script |
| `screen`, `panel`, `dashboard-list` in the evaluator and skeptic roles, `setup-worktree.sh`, `squash-branch.sh`, the fleet-driver skill | the project under delivery has its own UI, or a sample name |
| `preset` | delivery speed presets, a different thing |
| `pane` | the Claude Code fleet pane, which stays |
| `Quick start`, `multiSelect`, the `banner()` of the CLI, Claude Code's status line in `docs/agent-guard.md` | unrelated meanings |
| spec ids `drilldown-ticket-context`, `launchpad-local-parity` | capability ids kept; their text describes behaviour that stays |
| the script's other names (`FIELDS`, `OTHER_FIELDS`, `titleLine`, `titleMatch`) | unrelated local names that a deleted file also used |

## The reader table, searched again

No file names `cli/watch`, `ui/queue`, the sessions view, the watch lock, `tui-attached` or the pane's drafting
names. The remaining hits, outside this folder, the archive and `docs/superpowers/`:

- `concertino watch`, `concertino answer`, `--await`, `--wait-only`, `CONCERTINO_CLEANUP_NO_ASK`: the removal
  messages, the `emit-event.sh` refusal and the text and specs that say so, tests that assert the removal, the
  old-`emit-event.sh` fixture, and two dated audit documents.
- "dashboard", "TUI", launch pad, presets, tmux, escalation timeout: the `dashboard.*` config block (kept for old
  configs) and its "No longer used" descriptions, the `dashboard` event role and resolution channel that older logs
  hold, delivery-speed "presets" (a different thing), test fixtures, and dated audit documents.
