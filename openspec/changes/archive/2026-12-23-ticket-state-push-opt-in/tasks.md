## Implementation notes (from the design gate)

- The recovery command in the skip note needs `git add -- <path>` first when the reason is "ticket file not tracked".
- `cleanup.sh` must re-read the local tip and the local-only range after taking the lock, before moving any ref.
- Docs: state the skipped-write residual (a later `dirty` escalation and how to clear it; the plain fast-forward path keeps its own dirty check), and that a new untracked ticket file is no longer committed by a state write.

## 1. Script behaviour

- [x] 1.1 Shared lock helper in `core/scripts/lib/`, installed by `concertino sync` alongside the scripts (design Decision 3)
- [x] 1.2 `set-ticket-state.sh`: commit gate, lock, opt-in push, updated header comment (Decisions 1-4)
- [x] 1.3 `cleanup.sh`: reconcile ticket-state-only divergence (Decision 5)
- [x] 1.4 Keep the rendered copies under `scripts/concertino/` in step with `core/scripts/`

## 2. Config

- [x] 2.1 `ticketProvider.pushStateChanges`: schema, default, `validate` type check, `CONCERTINO_TICKET_STATE_PUSH` in the rendered env file

## 3. Tests (local bare repositories only; never a real remote)

- [x] 3.1 `set-ticket-state.test.sh`: default no-push, opt-in push and rejection (re-enable the CON-102 assertions with an explicit initial branch), dirty/off-base/untracked no-commit, lock contention and timeout
- [x] 3.2 `cleanup.test.sh`: strictly-ahead, both-moved, base-not-checked-out, untracked-file, mixed-commit and conflict cases
- [x] 3.4 `set-ticket-state.test.sh`: second write after a skipped one (same and other ticket)
- [x] 3.3 Config render and validate tests

## 4. Docs

- [x] 4.1 `docs/config-reference.md` (new key; rewrite the write-back section) and `core/scripts/README.md`
