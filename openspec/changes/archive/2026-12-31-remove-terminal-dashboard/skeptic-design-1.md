## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- Spawn guard: `assert-cwd.sh` answered `READY`, branch `task/remove-terminal-dashboard/CON-345`. `prior-reports.sh` answered `READY count=0`.
- HEAD is `05b675401e49ddabe07ea35500fd0f506551cdf9`; the only untracked path is this change folder, so the design is measured against the unchanged tree.
- D1 reachability, with my own require walk from tracked `bin/`, `lib/`, `hooks/`, `core/scripts/`, `scripts/` with `lib/ui/`, `cli/watch.js` and `cli/answer.js` left out as roots: edges from staying code into `lib/ui` are only `lib/ask/*`, `cli/fleet`, `cli/prune`, `cli/report*`, `queue/state`. With the transitive `shquote` (from `escalations`), `ticket` (from `tickets/local`) and `run-terminal` this is the 13 modules D1 lists. `bin/concertino` to `cli/watch` and `cli/answer` are the only staying edges into removed CLI files.
- D7: the exports that staying code under `lib/cli`, `lib/ask`, `lib/queue` calls on the kept modules include none of those D7 removes (`scrollbackPath`, `createEventsCache`, `writeSubAnswer`, `readSubAnswers`). `retention.js` uses `readEvents`, `eventsPath`, `listTickets`, `runDir` only.
- D3: `lib/ask/rule.js` calls `store.writeAnswer` and then a plain `emit-event.sh escalation.answered`, with no wait flag. `lib/ask/record.js` also calls the script without one. `core/roles/` has no `--await` or `--wait-only`. Refusing the two flags does not break a staying caller that I found; the one caller in scripts is `cleanup.sh`'s fast-forward block, which D4 covers.
- D4: the block at `core/scripts/cleanup.sh` around lines 1120-1197 matches the description; the no-ask branch already prints the `note:` and emits `gate.warning`.
- D10: `address-failure-command.md`, the orchestrator's `ADDRESS_FAILURE` input and its entry point are the dashboard-launch texts. The entry point works from the run log and `setup-worktree.sh`, and I found no dashboard state it reads.
- Ticket coverage: each `Done when` line maps to a decision and a task (dashboard D1/D8/D11; answer paths D3/D4; pane D9; bare command D5; cleanup D4; address-failure D10; helio check task 6.4; removed-test list D11). `Must not` is covered by D1.

### Stated selection criterion
design.md D1, "What stays, by reachability", with the method "follow every `require`/`import`/`require.resolve` from all tracked code in `bin/`, `lib/` (without `lib/ui/`, `lib/cli/watch.js`, `lib/cli/answer.js`), `hooks/`, `core/scripts/` and `scripts/`"; D7: "Remove an export, and the code only it needs, when no staying code calls it directly or through another kept function that staying code calls".

### Verdict: CONFIRM

No placeholder that blocks implementation, no contradiction between ticket, proposal, design, tasks and the delta spec that would ship wrong behaviour.

### Fix before merge
- `openspec/changes/remove-terminal-dashboard/design.md` D6: the condition for the `teamKey` warning is left open ("only where a remaining reader needs `teamKey`"). Its only trigger today is `dashboard.launchPad.enabled === true` (`lib/config.js:573`), which D6 and the delta spec say has no effect. Replace the sentence with: "`validate` drops the `teamKey` warning and its test cases; `report` and `report --parked` already fail with their own message when `teamKey` is missing."
- Same file, D5: "with the same flags (`--out`, `--config`, `--json`, `--tickets`)" omits `--all`, which `cmdFleet` reads (`lib/cli/fleet.js:366`). Add `--all` to the list.
- Same file, D12: add `config/examples/concertino.json` to the places that stop describing removed things; it sets `dashboard.launchPad.enabled` (lines 66-70), which would do nothing, and `init --example` would copy it into a new project.
- Same file, D10: after "The entry point's steps are unchanged" add "their text no longer says the run ended in FAILED" (step 1 and the command's prompt both say so today).

### Non-blocking notes
- The umbrella design orders this step after ten verified answers; design.md records that only one exists and says the PR says so. The ticket has `Decide: none`, so I treat this as a merge-timing matter held by the driver, not a decision for this gate. The PR body should state it next to the helio-sync hold.
- D2's claims about what helio's older rendered files do were not all traced; only the count of 11 `concertino answer` mentions in helio's rendered orchestrator was checked (it matches). Nothing in an acceptance criterion rests on the rest.
