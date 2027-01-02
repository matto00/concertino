## Evaluation Report — EVAL_CYCLES=0 (evaluation-2.md)

This is the report of record for this review. `evaluation-1.md` is the same review: its persisted copy is an earlier
draft that classed change request 3 as `record`, which the emitter refused, and no verdict was recorded against it.

Reviewed head `5367a2873733a8f307750144abf5bfc5ec17bd01` against base `05b675401e49ddabe07ea35500fd0f506551cdf9`.

### Phase 1: Spec Review — FAIL

The ticket's acceptance criteria are met. The gaps are against the design: three shipped texts still describe removed
things (D12, task 5.1; change requests 1 and 2), and one recorded check is missing (D3, task 2.1; change request 3).

Checked:

- `watch`, `answer`, `--await`, `--wait-only` and `tui-attached.sh` are removed or refused. Cleanup warns and never
  asks (dirty, diverged and failed cases are in `test/scripts/cleanup.test.sh`).
- Bare `concertino` prints the fleet snapshot (`test/agent-only-cli.test.js`).
- The pane shows a question and its options as text, with no option button, input or draft button.
- The address-failure command and entry point are driver-run and do not require FAILED.
- helio, read-only, from this tree: `validate` passes, `prune --dry-run` and `fleet` run, `report rounds` runs.
  `changed-files.md` and `reachability.md` record no result for task 6.4's helio check, so this rests on my run.
- No removed module is still required. A script over every relative `require` of a `lib/` module in `bin`, `lib`,
  `hooks`, `core`, `scripts` and `test` found no unresolved path and no missing export in non-test code (its one hit,
  `test/queue-file.test.js` reading `.js`, is a false match on a filename).
- Departures reported by the executor: `readTickets`, the config schema helpers and `ticket-text.resolve` have no
  staying caller. The `lib/ask` changes are two message strings. The four specs cut down instead of deleted
  (`drilldown-ticket-context`, `launchpad-local-parity`, `ticket-cache-bound`, `ticket-priority`) describe behaviour
  the code still has.
- Removed-test list: the blocks I read in surviving files are each for a removed feature. The staying behaviour I
  looked for (stale `answer.json` move-aside, context truncation, the `sub_questions` size guard, `.concertino.env`
  sourcing, the hook record without a transcript) still has a test.
- `CONSTRAINTS` is empty.

### Phase 2: Code Review — PASS

- Gate `npm test`: `run-gate.sh` answered `REUSED` for this code (commit `452ae5fd`; `5367a287` adds only the
  removed-test list). The stored log ends `159 of 159 files passed, 0 failed, 0 not run` and `exit status: 0`:
  `.concertino/runs/CON-345/gate-logs/test-1798736327154-3256213.log`.
- `claude plugin test`: 284 pass, 0 fail.
- `emit-event.sh`: the refusal of the wait modes happens before any write, the raise path keeps the move-aside,
  restore and size guards, and no reference to the removed poll-loop functions remains.

### Phase 3: UI Review — N/A

No UI review is configured. The Claude Code pane is covered by `claude plugin test` above.

### Overall: FAIL

### Change Requests

1. [contract] `config/concertino.schema.json:34`: the `ticketProvider.teamKey` description says "Linear team key the
   launch pad fetches tickets for". There is no launch pad; `concertino report` and the fleet snapshot use it.
   Replace "the launch pad fetches tickets for" with what reads it now, for example "Linear team key `concertino report`
   fetches tickets for".
2. [contract] Role text names the removed drill-down:
   - `core/roles/orchestrator.md:646`: "so the audit shows up in the drill-down's EVIDENCE panel like any other
     artifact". An orchestrator is told of a panel that does not exist. Say instead that the copy survives the worktree
     like any other evidence.
   - `core/roles/auditor.md:516`: "`verdict.ref` already carries the reference the drill-down needs". Say "the
     reference a reader needs".
3. [proof] `openspec/changes/remove-terminal-dashboard/reachability.md`: design D3 says the executor lists each
   removed `emit-event.sh` function and checks no remaining path calls it. Neither `reachability.md` nor
   `changed-files.md` holds that list or that check, though task 2.1 is ticked. Add the list and the search result. My
   own search of `core`, `lib`, `scripts` and `bin` for the removed names found no caller. It is classed `proof`
   because the emitter does not take a `record` finding on this file.

### Non-blocking Suggestions

- `core/scripts/next-ticket-id.sh:44` cites `readTickets()`, which this change removed, and
  `core/scripts/gather-escalation-context.sh:31` cites "the escalation screen". If either is edited, re-render
  `scripts/concertino/`.
