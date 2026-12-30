## Skeptic Report — design gate (round 1, skeptic-design-1.md)

Reviewed at HEAD 58fd92bae85211d816d5e8f1660d068e0966099a; the planning artifacts are untracked in the worktree.

### What I verified (with evidence)

- `prior-reports.sh` printed `READY count=0`.
- `ticket.md` matches the live Linear CON-336 description in content (RetrieveEntities and a direct API query). Its blocker CON-332 is `completed`.
- Raw shape claim: a direct GraphQL query returned CON-336's description with `+++ Agent notes (...)` ... `+++`, `*` bullets and the bold part names as D3 assumes. Blocker shape: `inverseRelations.nodes[].type = "blocks"` with `issue.state.type`.
- Unknown id: the same query for `CON-999999` returned HTTP 200, `data: null`, `errors: [{message: "Entity not found: Issue", extensions.code: "INPUT_ERROR"}]`. The query for CON-336 in the same invocation succeeded (positive control).
- `core/scripts/lib/ticket-lookup.cjs:181-184` reports any GraphQL `errors` entry before it looks for a missing `issue`.
- `lib/cli/queue.js:507-590`: the existing check runs outside the lock, `refused` is re-asked on each `next`, and a full lane returns before any check. D7 fits this loop.
- `skills/concertino-fleet-driver/SKILL.md:34-49` gives the driver's handling of `queue next` exit codes.
- `LINEAR_API_KEY` is present in this session (tested by name), and both concertino and helio are `ticketProvider.kind: linear`.
- AC coverage: pass rule (D3, D5, spec), each failure reason (D3-D5), `--json` and exit status (D6), no MCP (D1), driver and `queue next` (D7, D8, tasks 2 and 3), no editing and no goal judgment (Non-Goals). All are covered by a task.

### Stated selection criterion   (design gate only, every round)

"a small check of what a script can know; a reason the driver can act on; never a claim of an unchecked ticket on a supported provider." (design.md, Goals)

### Verdict: REFUTE

The design is otherwise sound. The two revisions below are small.

### Change Requests

1. **D6/D7: say how a per-ticket `unread` is told from a global one, for each provider.** D7 skips a ticket whose cause is its own (unknown id, cut-off list) and stops at once for any other cause, including "GraphQL error". D6 lists "GraphQL error" and "unknown id" side by side and gives no rule that separates them. In the live API an unknown id is a GraphQL error (`errors[0].extensions.code = "INPUT_ERROR"`, "Entity not found: Issue", `data: null`), not `issue: null`. An implementer who follows the existing order in `ticket-lookup.cjs` would treat it as global, so one mistyped queue entry would stop `queue next` for the whole project. A test with a stub that answers `{data:{issue:null}}` would still pass.
   - Name the Linear signal for per-ticket, and make everything else global (auth, rate limit, network, timeout).
   - Name the GitHub signal too (`gh issue view` on a missing number fails like any other `gh` failure).
   - Require the task 1.2 / 2.1 stubs to use the real response shape above.
   - Add a `ticket-queue` scenario: the first ready entry's id is unknown and the second passes, so the second is claimed and the first is named.
2. **Tasks/D8: update fleet-driver section 1, not only section 11.** Section 1 (SKILL.md:34-44) is where the driver is told what `queue next` results mean: "Exit 3 means there is nothing to start: it says why, so do not fill the lane by hand." After this change exit 3 can mean "bring these tickets up to date and call `next` again" (D7, D8), and exit 1 can mean "a ticket could not be checked". Task 3.2 names section 11 only, so section 1 would contradict D8 and say nothing about the new exit 1. Add section 1 to task 3.2, with both cases. Also check the `queue next` line in `lib/cli/help.js:215`.

### Non-blocking notes

- Body lines that the definition itself puts after the parts (`origin_kind:`, `origin_ticket:`, `Related:`, and on GitHub `Blocked by: #<n>`) are not covered by D3. As written they become part of the preceding part's text: a `Blocked by:` line added right after `**Decide:** none` would read as an open decision, and origin lines after an empty `Surfaces` would satisfy "with text". Consider ending a part at these lines.
- Linear is known to turn bare names such as `server.py` or `lib.sh` into markdown links, which would hide `server.py:42` from the D4 pattern. I did not verify this here. Reducing `[text](url)` to `text` before matching is cheap.
- Risks: "N requests on the first `next`" understates it. `refused` entries are re-asked on every `next` with a free lane (D7), so the cost recurs until the tickets are fixed.
- `test/queue-fixture.js` creates projects with no config. Under D7 every existing `next` test would claim nothing, so the fixture needs a `local` config.
