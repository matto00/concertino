## Skeptic Report — design gate (round 1, skeptic-design-2.md)

A second review of the plan, made on the built and merged tree at `47c14a12d299f80c85f9c639a7fce022cbed638c`. The round
number counts refusals; there has been none.

### What I verified (with evidence)
- Spawn guard: `assert-cwd.sh` answered `READY`. `prior-reports.sh` answered `READY count=1` (`skeptic-design-1.md`,
  a CONFIRM with four record edits and no change request). `git status --porcelain` was empty before this file.
- The four edits of the earlier report are in `design.md`: the `teamKey` warning is decided (D6), `--all` is listed
  (D5), `config/examples/concertino.json` is named (D12), and the entry point's text no longer says FAILED (D10).
- Ticket against plan (ticket read from Linear and from `ticket.md`): every `Done when` line has a decision and a
  task (dashboard D1/D8/D11; answer paths D3/D4; pane D9; bare command D5; cleanup D4; address-failure D10; helio
  check task 6.4; removed-test list D11). `Must not` is D1. The delta spec agrees with D2-D6, D9 and D10.
- D1 on the merged tree, with my own require walk over tracked code: `lib/ui/` holds exactly the 13 modules D1
  lists, and `lib/next/replay.js` is the only `lib/` file with no requirer outside tests. The unresolved imports it
  printed are all the `types` directory, which has `index.d.ts`.
- D7 against what main added since the plan (`concertino next` among it): a check of 1284 member uses of `lib/`
  modules found no call to a removed export. The 7 names it printed are file names and a host name matched in strings.
- D12's `git grep`: the hits outside history are the removal messages and their tests, text saying the flags or
  command are refused or not to be used, and `docs/cli-audit-2026-08.md`, a dated audit.
- D3 and D4: `emit-event.sh` refuses `--await`/`--wait-only` before any write; `cleanup.sh` warns, emits
  `gate.warning` and asks nothing. D5: the removal messages and the bare-command default in `bin/concertino` match.
- No tests were run: none is needed to judge the plan, and this gate was told not to run the suite.

### Stated selection criterion
design.md D1, "What stays, by reachability": "follow every `require`/`import`/`require.resolve` from all tracked code in
`bin/`, `lib/` (without `lib/ui/`, `lib/cli/watch.js`, `lib/cli/answer.js`), `hooks/`, `core/scripts/` and `scripts/`";
D7: "Remove an export, and the code only it needs, when no staying code calls it directly or through another kept
function that staying code calls".

### Prior change requests

### Criterion drift
Unchanged: D1 and D7 state the same criterion that `skeptic-design-1.md` quoted.

### Verdict: CONFIRM

The plan is sound for the ticket. No placeholder, contradiction, uncovered criterion or scope beyond the ticket was
found that would ship wrong behaviour.

### Non-blocking notes
- The merge precondition in D2 is still the owner's or driver's to check at merge time. The statement that helio has
  synced came from the spawning agent; I did not check it, nor graft, nor whether either has a run waiting on the
  older files.
