## 1. Delete the dashboard (D1, D7)

- [x] 1.1 Delete every unreached file under `lib/ui/` and `lib/cli/watch.js`
- [x] 1.2 Trim the kept modules by D7; re-run the reachability check on the result and record it

## 2. Delete the old answer paths (D3, D4)

- [x] 2.1 `lib/cli/answer.js`; `emit-event.sh` waits removed and `--await`/`--wait-only` refused
- [x] 2.2 `tui-attached.sh` (core and tracked rendered); `cleanup.sh` warns and never asks
- [x] 2.3 Stop rendering the escalation timeout variable

## 3. CLI and config (D5, D6)

- [x] 3.1 Bare `concertino` prints the fleet snapshot; `watch`/`answer` removal messages
- [x] 3.2 Help, completion, doctor, init, header; old `dashboard.*` keys accepted and ignored

## 4. Fleet pane and address-failure (D9, D10)

- [x] 4.1 Pane shows the question with no drafting controls; `types/` follows
- [x] 4.2 Address-failure command and orchestrator entry point are driver-run

## 5. Text and specs (D8, D12)

- [x] 5.1 Role, command, skill, docs, schema text; delete `docs/dashboard.md`
- [x] 5.2 Specs deleted or edited by D8
- [x] 5.3 Render the worktree

## 6. Tests and proof (D11)

- [x] 6.1 Delete or rewrite tests; add the new cases
- [x] 6.2 Gates pass, `claude plugin test` on the pane passes
- [x] 6.3 `removed-tests.md` generated from the two trees' run output
- [x] 6.4 helio check: `fleet`, `report`, `prune --dry-run`, `validate` from this tree against helio, read-only, and
      the reader table re-run
