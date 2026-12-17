## Standing Constraints

- [C1] Every refusal of `concertino answer` says "nothing was recorded", leaves the log and the answer files unchanged, and has a mutation that turns its test red

## 1. Red first

- [x] 1.1 Write the new tests of the coverage map and save their raw failing output on the unfixed code in `evidence/red.txt`; commit before any fix
- [x] 1.2 Add the frozen older script as a fixture (`git show a82d670:core/scripts/emit-event.sh`), with every file it sources, and a README naming the commit

## 2. CLI and store

- [x] 2.1 `lib/ui/escalations.js` with unit tests (Decision 1)
- [x] 2.2 `store.js`: optional `escalationId`, per-escalation file, `superseded` (Decisions 5, 6)
- [x] 2.3 `answer.js`: one log (root and ticket spelling), targeting, list, unknown options, "nothing was recorded" on every refusal (Decisions 2, 3, 4)
- [x] 2.4 Help text, README command line, `lib/cli/completion.js`, the header comment in `bin/concertino`

## 3. Readers

- [x] 3.1 `reducer.js`, the escalation controller and the reply boxes in `watch.js`/`app-state.js` (Decision 6)
- [x] 3.2 `emit-event.sh` `--await` (Decision 7)
- [x] 3.3 `lib/gate-verdicts.cjs` (Decision 8)
- [x] 3.4 Copy the changed `core/scripts` files to `scripts/concertino/` (byte-identical)

## 4. Text

- [x] 4.1 `core/roles/orchestrator.md`: the refusal with several open escalations and `--escalation-id`, at each place that shows `concertino answer`; `adapters/claude-code/command.md`; `docs/dashboard.md`; `core/scripts/README.md`; the fleet-driver skill where it shows `concertino answer`. Separate "already answered" (the dashboard won) from "several are open" (record again with the id), and say that an answer to an older escalation must be passed on by whoever records it

## 5. Proof

- [x] 5.1 One mutation per new refusal and per new check, each with its red output, in `evidence/mutations.txt`
- [x] 5.2 The whole `npm test` chain green, output in `evidence/full-suite.txt`
