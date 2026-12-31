## Skeptic Report — design gate (round 1, skeptic-design-1.md)

Reviewed at HEAD 54a4990f9574cc29419d4f4b391c1341ab853c69 (the change dir is untracked).

### What I verified (with evidence)
- `prior-reports.sh ... skeptic-design` printed `READY count=0`; there are no earlier change requests.
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md`, the spec delta and `docs/superpowers/specs/2026-12-28-queue-design.md`.
- `lib/cli/fleet.js`: `queueOf` requires `../queue/state` outside its `try`, as decision 7 says; `buildSnapshot` puts `queue: queueOf(...)` in the snapshot.
- `lib/queue/state.js` `view()`: rows are copies (`Object.assign({}, entry, ...)`), so filling a title there does not reach the queue file. Order is live, planned, landed; only planned rows get a position; unqueued live runs are appended to live rows. Decision 3's partition matches this.
- `lib/cli/queue.js` `renderText`: falls back to `readTicketDoc(...).title`, shows `the queue is empty`, `warning: <merge_check_error>`, and `needs you`. Decisions 5 and 6 match.
- `hooks/fleet-pane/register.tsx`, `lanes.ts`, `render.tsx`, `snapshot.ts`: a failed poll spreads the old state (so keeps the queue), the fingerprint gates redraw, `openGroups` only matches `done`/`failed`, so a `queue` key there affects no lane group.
- Ran `concertino queue` on this project: live rows, then numbered planned rows with multi-sentence reasons, which supports the design's concern about list length.
- AC coverage: list/order/state (tasks 2.2, 2.4), self-update (2.3, 3.2), older/empty/unreadable lines (2.2, 2.4), readability (2.4). "Must not": no queue-changing control, draft-answer buttons untouched. Night constraint: parser never throws, require moved inside `try`.

### Stated selection criterion
No single criterion for the whole design. Per decision, verbatim:
- Decision 1: "so the list never silently differs from the CLI."
- Decision 3: "on this project's queue it would push the selected lane's detail some 60 rows down." and "the list would be out of sight behind a long detail."

### Verdict: CONFIRM

### Non-blocking notes
- `.claude-plugin/marketplace.json` line 9 also carries `"version": "0.1.3"`. CON-335 (54d4eb2) and CON-340 (ff73a4e) bumped it together with `plugin.json`, which decision 8 cites as the precedent, but decision 8, task 3.1 and the Impact list name only `plugin.json`. Bump both.
- The spec says an "unexpected shape" reads as unreadable, but decision 1 checks only `entries` and each row's `ticket` and `state`. Decide what a missing or non-numeric `busy`/`lanes` does (the header must not read `undefined of undefined`), and coerce non-string `title`/`state_why` before cleaning so the parser cannot throw.
- Landed rows are hidden behind `N more` even with five or fewer planned rows (decision 3). The spec's "Long list" scenario only covers the more-than-five case; test the landed-only case too.
- Readability: at a narrow dock, fixed position, state and ticket columns (about 25 cells) leave little for the title. Test at a normal width such as 40 columns and do not let the title column collapse.
- All live rows are drawn with whole reasons; a `needs-you` question plus the dead-run hint can be many lines, so the detail block can still be pushed down. Worth listing for the owner.
- For the owner's morning list (not settled by the ticket or the queue design): the 5-row cut with `N more`, placement above the detail block, the header and older/unreadable wording, leaving out the plan note.
- Task 1.2 has no test, and task 3.3 does not name the type-check command; the executor should report the command it ran.
