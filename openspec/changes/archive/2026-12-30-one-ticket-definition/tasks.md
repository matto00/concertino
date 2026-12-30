## 1. Definition and rendering

- [x] 1.1 Write `core/commands/ticket.md` (design decision 2)
- [x] 1.2 Add `lib/cli/ticket-command.js` with the per-provider and per-policy text, and the `docsTicket` block
- [x] 1.3 Write `.concertino/ticket.md` and the command from `emit.js`; leave a hand-written command and report it; compare both in `diff.js`; list both in `doctor.js`
- [x] 1.4 Add `SEARCH_TOOL` to `core/scripts/lib/linear-tools.cjs`
- [x] 1.5 Accept `ticket` in `canonicalDocs.bindTo` (`lib/config.js`, schema), with the no-Claude-Code warning

## 2. Pointing to it

- [x] 2.1 Make the Claude Code `standaloneTicket` text point to the command; keep the Codex/OpenCode text
- [x] 2.2 `core/roles/orchestrator.md`: move the Placement paragraph, add the binding paragraph; word count not above 22588
- [x] 2.3 Rewrite section 17 of the fleet-driver skill to point to the command

## 3. Tests, docs, render

- [x] 3.1 Tests for every scenario in the spec deltas; move assertions on moved filing text to the command
- [x] 3.1a Test: sync over a hand-written command with a follow-up policy; `.concertino/ticket.md` still carries the origin lines, `labels` and `check`, and the orchestrator points there
- [x] 3.2 Update `docs/config-reference.md` and the other docs that list commands or `bindTo` values
- [x] 3.3 Re-render the tracked `scripts/concertino/` files from the worktree and commit them
- [x] 3.4 Run the full test suite
