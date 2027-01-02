## Context

Step 2 of `docs/superpowers/specs/2026-12-28-claude-code-only-design.md`. CON-330 (step 1) and CON-342 (the form is
the only answer path for new questions) are merged. CON-349 (step 3) later trims the CLI and moves the kept modules to
`lib/run/`, so **nothing moves in this change**.

The design orders step 2 "once verified answers have settled ten real escalations". This repo's logs hold one form
answer and helio's none. That bears on when to merge, not on what is built; the PR says it.

## Goals / Non-Goals

**Goals:** the `Done when` list in `ticket.md`; no module another command uses is removed.

**Non-Goals:** moving or renaming kept modules; any compatibility layer for unsynced projects; changing `lib/ask/`
or `lib/ui/escalations.js` (CON-365 works there now) beyond a text that names a removed command; changing
`lib/queue/`, `lib/next/` or gate scripts beyond text that names something removed; filing follow-ups.

## Decisions

### D1: What stays, by reachability

Method (run on 05b67540): follow every `require`/`import`/`require.resolve` from all tracked code in `bin/`, `lib/`
(without `lib/ui/`, `lib/cli/watch.js`, `lib/cli/answer.js`), `hooks/`, `core/scripts/` and `scripts/`.

- **Edges into removed files from staying code:** only `bin/concertino` to `lib/cli/watch.js` and `lib/cli/answer.js`.
- **`lib/ui` reached (13, all kept):** escalations (by store, lib/ask), fleet-ticket-cache, format, linear, reducer
  (fleet, queue/state, escalations, ask), retention (prune), run-terminal, shquote, store, ticket-provider,
  ticket-text, ticket (by tickets/local), tickets/local.
- **Every other file under `lib/ui/` is not reached and is deleted** (about 64 files, including `controllers/`,
  `screens/`, `widgets/`, `watch.js`, `watch-lock.js`, `session.js`, `harness.js`, `launcher.js`, `queue.js`,
  `queue-cache.js`, `presets-cache.js`, `discovery.js`, `reap.js`, `control.js`, `prompt.js`, `cache.js`).
- **Non-ui `lib/` modules:** each other module keeps a requirer (`lib/next/replay.js` is an entry point run by hand
  and stays). `lib/token-metrics.js`, `lib/usage-traces.js`, `lib/followup-survival.js` are used by `report`.
- **Core scripts:** only `tui-attached.sh` goes (and its tracked rendered copy). `watchdog.sh` is unrelated and stays.
- `hooks/` is not under `lib/`; the fleet pane reads `concertino fleet --json` only.

The executor re-runs this check on the final tree and records it: no unresolved relative `require`, and no file
under `lib/` without a requirer except `bin`-dispatched entry points and `lib/next/replay.js`. Text references
(`require` built from strings, paths in shell scripts and tests) are searched with `git grep` for `lib/ui/`.

### D2: A project that has not synced

The `concertino` command is linked to this repo's main checkout, so a merge changes the command for every project at
once; each project's scripts and role text change only when it runs `concertino sync`. helio and graft are on older
files today. What such a project would see after a merge and before its sync:

| It does | It sees |
| --- | --- |
| `concertino answer ...` (its roles call it for chat answers, 11 places in helio's orchestrator) | Exit 1: the removal message below. Nothing is recorded. |
| `concertino watch`, or bare `concertino` expecting the dashboard | `watch`: removal message. Bare: the fleet snapshot. |
| Its own `emit-event.sh --await` / `--wait-only` (its copy) | Still runs, but nothing can write an answer for it except a hand-written event; `--await` times out. |
| Its own `tui-attached.sh` | Says no dashboard, since none can start. Cleanup skips the question and warns. |
| `concertino fleet`, `report`, `prune`, `validate`, the fleet pane | Unchanged. |

A run that is open on the old files at merge time therefore loses its only chat answer command. No compatibility
layer is built. Instead:

- **Merge precondition (the owner/driver's hold):** helio (and graft, if it has an open run) has been synced and has
  no run still waiting on the old files, or the owner accepts that. The PR body says this at the top.
- The `answer` removal message names the next step: the command is gone; answer through `concertino ask <id>`; if the
  project's scripts are older, run `concertino sync` there and raise the question again.
- After a sync the orchestrator role already raises an old unstamped question again (CON-342), so no open question is
  stranded silently.

### D3: `emit-event.sh`

- `--await` and `--wait-only` are **refused**: a message on stderr that names `--raise-only answer_via=form` and
  `concertino ask`, a non-zero exit, and nothing written. They are not silently treated as fields. Non-zero is what an
  old caller already handles as "not answered".
- Everything that only serves the two waits goes: the polling loops, `answer.json` resolution (`try_resolve*`), the
  kill handler, the timeout and `CONCERTINO_ESCALATION_TIMEOUT_MIN`, the malformed-answer marker, `max_wait_sec`.
  The executor lists each removed function and checks no remaining path calls it.
- **Stays, unchanged in behaviour:** `--raise-only` (with and without `answer_via=form`), a call with no flag, the
  move-aside of a stale `answer.json` on a raise with `escalation.answer_discarded` (the fleet snapshot reads
  `answer.json` for its "answered" flag, so a stale file would mark a new question answered), the
  `escalation.answered` write that `concertino rule` uses, and `lib/ui/reducer.js`'s handling of
  `escalation.timeout` and every other event old logs hold.
- `.concertino.env` no longer gets `CONCERTINO_ESCALATION_TIMEOUT_MIN` (`lib/cli/render.js`, `lib/cli/shared.js`).

### D4: `cleanup.sh`

The fast-forward block never asks. When local base is dirty, diverged or the fast-forward fails, it prints the
existing `note:` and emits the existing `gate.warning` with the same status and reason, without the "no TUI attached"
/ "escalation" wording. The retry branch, `TUI_ATTACHED` and `CONCERTINO_CLEANUP_NO_ASK` go (a set variable is
ignored); the orchestrator role stops setting it. Exit status and the `RESULT` line are unchanged.

### D5: CLI

- Bare `concertino` (no subcommand) runs what `concertino fleet` runs, with the same flags (`--out`, `--config`,
  `--json`, `--tickets`, `--all`). `concertino --help`/`-h` still prints general help.
- `concertino watch` and `concertino answer` exit 1 with a removal message naming the replacement (`fleet`; `ask`,
  `verify`, `rule`). They leave help, completion and README.
- `doctor` drops the tmux check. `completion`, `help`, `init` and `bin/concertino`'s header drop removed commands and
  flags. Every other command is unchanged.

### D6: Config keys

`dashboard.retentionDays` (read by `prune`) stays as it is. `dashboard.tmuxSession`, `launchCommand`,
`maxConcurrent`, `escalationTimeoutMinutes`, `reapDeliveredAfterMinutes` and `launchPad.*` **stay accepted and are
ignored**: an existing config (helio sets `launchPad.enabled`) must still pass `validate` and `sync`. Their schema
descriptions say "No longer used"; `validate` no longer checks or reports their values. `validate` drops the `teamKey`
warning and its test cases; `report` and `report --parked` already fail with their own message when `teamKey` is
missing.
`lib/removed.js`'s refusal of a `launchCommand` that starts a removed harness is unchanged. The `ui` and
`ticketProvider` blocks are unchanged.

### D7: Kept modules lose what only the removed code called

Remove an export, and the code only it needs, when no staying code calls it directly or through another kept
function that staying code calls:

- `linear.js`: ticket creation, team resolution and the launch pad status and state-type helpers. `fetchTickets`
  (report), `fetchTicketDetail` (fleet), `teamKeyFromConfig`, `API_URL`, `httpsTransport` stay.
- `ticket-provider.js`: the fetch/resolve/create/launch-pad dispatchers; `kindFor` stays.
- `tickets/local.js`: its fetch/resolve/create/launch-pad functions; `readTicket(s)` and `STATES` stay.
- `store.js`: the multi-part answer writers/readers (`writeSubAnswer`, `readSubAnswers`, `subAnswerValue`) unless a
  staying reader needs them, `createEventsCache`, `scrollbackPath`. `writeAnswer` stays (`concertino rule`).
- `format.js`: drawing helpers no staying code calls (bars, sparklines, hint lines, colour tables).
- `reducer.js`, `retention.js`, `run-terminal.js`, `escalations.js`: **unchanged**. The reducer must keep reading old
  logs (`run.spawn`, `run.override`, `escalation.timeout`).

The list is a starting point; the rule decides. A function a staying test uses to set up its world stays.

### D8: Specs

One new delta spec, `agent-only-cli`. Canonical specs are edited directly (as CON-330 did): a capability whose every
requirement is about removed behaviour is deleted; otherwise only those requirements and scenarios are removed or
reworded. Each spec directory touched is listed in `changed-files.md`.

- **Delete** (expected): `dashboard-*` (5), `docview`, `drilldown-*` (3), `cross-screen-escalation`,
  `browser-link-open`, `escalation-answer-cli`, `tui-liveness-detection`, `fleet-bulk-select`,
  `fleet-idle-tracking`, `fleet-metrics-*` (4), `fleet-queue-*` (2), `fleet-quick-start`, `fleet-row-mouse-select`,
  `fleet-search`, `fleet-section-jump`, `fleet-view-scroll`, `launchpad-*` (4), `launch-presets`, `run-archive`,
  `run-comparison`, `settings-screen`, `evidence-reader`, `ticket-detail-navigation`, `ticket-draft`,
  `ticket-priority`, `ticket-cache-bound`, `window-reaping`, `harness-sessions`, `watch-config-normalization`.
  Before deleting one, the executor reads it; a requirement that holds for a staying command moves or keeps the file.
- **Edit** (expected): `address-failure-skill`, `fleet-failed-remediation` (the `run.override` requirement stays),
  `spawn-visibility`, `post-completion-escalation-visibility`, `event-log-retention`, `main-fast-forward`,
  `cli-default-command`, `cli-subcommand-help`, `cli-shell-completions`, `escalation-bubble-up`,
  `escalation-resolution-telemetry`, `escalation-context`, `escalation-deadline-source`, `multi-part-escalation`,
  `subagent-escalation-raise`, `emit-write-status`, `run-cost-telemetry` (`submitTicket`), and any other spec that
  `git grep` finds naming something removed (84 spec files mention removed behaviour or the word "dashboard").

### D9: Fleet pane

`hooks/fleet-pane` still shows an open question: title, role, context, each sub-question and its options as plain
text, and the "answered, waiting" line. The option buttons, free-text and note inputs, "Draft answer" button, the
`drafts` atom, `draftMessage`/`draftFor`/`answeredCount` and `AnswerDraft` in `types/` go. A line says the answer is
given in the driver session. Everything else in the pane is unchanged. It is tested with `claude plugin test`; nobody
will have seen it in a live session, and the PR says so.

### D10: `/concertino-address-failure`

The command and the orchestrator's entry point stop describing a dashboard launch. The driver runs
`/concertino-address-failure <TICKET_ID>`. Since no window supervision now marks a dead run FAILED, the command does
not require that status: it is for a run that stopped before delivery (failed, died or left). The entry point's steps
are unchanged; their text no longer says the run ended in FAILED. A test asserts the rendered command names no dashboard and keeps `ADDRESS_FAILURE=true`.

### D11: Tests

- A test of removed behaviour is deleted. A test file that also checks staying behaviour keeps those cases; the
  executor classifies every file that requires a removed module (the list: `answer*`, `ask-record*`,
  `verified-flow*`, `rule`, `reducer`, `token-metrics`, `verdict-repeats`, `ticket-provider`, `cli-help-flags`,
  `scripts/escalation-*`, `scripts/cleanup`, `scripts/setup-worktree-args`, `scripts/emit-event`, and every
  `test/scripts/*.sh` naming `--await`/`--wait-only`/`tui-attached`). A staying behaviour that was only tested through
  a removed path (for example through `--await`) is re-tested through a staying path, not dropped.
- New cases: bare `concertino`; the two removal messages; `--await`/`--wait-only` refused and nothing written;
  cleanup warns on a dirty, diverged and failed fast-forward without asking; old dashboard config keys still validate;
  the pane shows a question and has no drafting control.
- `test/run.js` `HINTS`/`ALONE`, `.github/workflows/pr-ci.yml` and `test:selftest` references follow.
- **Removed-test list:** generated, never hand-written. Export the merge base and the head with `git archive` into
  empty scratch folders, run `node test/run.js` in each (one at a time) and `claude plugin test` on the hooks, take
  the case names from the output, and subtract (CON-330's method). Written to `removed-tests.md` in this change
  folder, grouped by file with the removed feature; names that moved or were rewritten are said so.

### D12: Text

Role text, adapter commands, the fleet-driver skill, README, CONTRIBUTING, ROADMAP, config reference, quickstart,
adapting guide, form-answers and driver-rulings docs, core scripts README, schema descriptions and
`config/examples/concertino.json` (its `dashboard.launchPad` block would do nothing) stop describing the removed
things; `docs/dashboard.md` is deleted and links to it removed (anything in it that documents a staying
feature moves to the fitting doc). Dated audits, `docs/verification-vacuity-2026-09.md`, `docs/superpowers/` and
`openspec/changes/archive/` are history and stay.

Checkable: outside those history paths, this change folder, the removal messages with their tests, and
`test/scripts/fixtures/old-emit-event/`, `git grep -nE "concertino watch|concertino answer|--await|--wait-only|tui-attached"`
finds only places that say the thing is removed or refused.

Role files are rendered into the tracked `scripts/concertino/` and gitignored `.claude/`: render this worktree with
`concertino sync --config=<main checkout>/concertino.config.json --out=<worktree>` using the **worktree's** `bin/concertino`,
and delete the tracked rendered `tui-attached.sh` by hand (sync removes no orphans; an unsynced or synced project
keeps a harmless stale copy, said in the PR).

## Readers of what is removed (files naming each, at 05b67540, archive and superpowers excluded)

| Removed | code, scripts, config | role/command/skill | help/completion | docs | specs | tests | rendered | inside lib/ui |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `concertino watch` / cli/watch | 5 | 2 | 1 | 2 | 7 | 6 | 1 | 4 |
| "dashboard" | 20 | 4 | 2 | 8 | 58 | 46 | 7 | 40 |
| "TUI" | 8 | 1 | 1 | 7 | 8 | 6 | 2 | 9 |
| launch pad | 3 | 1 | 0 | 3 | 18 | 23 | 0 | 35 |
| queue runner (ui/queue) | 2 | 1 | 0 | 0 | 2 | 7 | 0 | 7 |
| presets | 0 | 0 | 0 | 2 | 0 | 5 | 0 | 4 |
| sessions view | 0 | 0 | 0 | 0 | 1 | 5 | 0 | 7 |
| tmux | 6 | 1 | 1 | 4 | 10 | 23 | 2 | 24 |
| watch lock | 1 | 0 | 0 | 0 | 1 | 4 | 1 | 2 |
| `concertino answer` | 6 | 0 | 1 | 6 | 5 | 13 | 3 | 1 |
| `--await` | 8 | 0 | 0 | 2 | 10 | 12 | 6 | 3 |
| `--wait-only` | 3 | 0 | 0 | 0 | 4 | 9 | 3 | 2 |
| `tui-attached` | 2 | 0 | 0 | 0 | 2 | 6 | 2 | 0 |
| escalation timeout setting | 6 | 0 | 0 | 1 | 2 | 11 | 2 | 0 |
| `CONCERTINO_CLEANUP_NO_ASK` | 1 | 1 | 0 | 0 | 2 | 2 | 1 | 0 |
| pane drafting | 4 (hooks, types) | 0 | 0 | 0 | 0 | 3 | 0 | 0 |
| `docs/dashboard.md` | 1 | 0 | 0 | 3 | 3 | 0 | 0 | 0 |

The executor re-runs these searches at the end; every remaining hit is explained by D12 or by a kept historical read.

## Risks / Trade-offs

- [Unsynced project loses `concertino answer`] → D2: merge held until helio has synced; named message.
- [A staying behaviour was only covered by a dashboard test] → D11; the evaluator checks the removed list.
- [Nothing prunes old run logs at `watch` startup any more] → `concertino prune` still does it; listed in the PR as a
  follow-up idea, not built.
- [Conflicts with CON-238 (role files, squash-branch) and CON-365 (lib/ask, pane)] → merge `origin/main` before
  delivery and re-render; `lib/ask` and `escalations.js` are left alone.
- [`emit-event.sh` edit breaks every run] → it is copied per worktree; its own tests and the gate cover raise, rule
  and form paths.

## Migration Plan

Each project: finish or park open runs, `concertino sync`, `concertino doctor`. Nothing to migrate in data or config.
Rollback is a revert of one squash commit plus a sync.

## Planner Notes

Self-approved: D6 (keep old keys accepted), D7 (trim dead exports), D10's wording (no FAILED requirement), the named
removal messages. None adds behaviour beyond the ticket.
