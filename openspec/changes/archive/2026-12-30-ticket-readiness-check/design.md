## Context

The format is `core/commands/ticket.md`. `core/scripts/lib/ticket-lookup.cjs` already reads Linear (GraphQL, `LINEAR_API_KEY`) and GitHub (`gh`). `queue next` already runs one check outside the queue lock (the follow-up policy) and records a refusal on the entry as `refused`, which `queue` shows as `held` and `next` asks again every time.

Verified on 2026-12-30 against the live Linear API: the raw `description` marks a collapsible block `+++ Title` ... `+++` (the MCP tools show `>>>`), bullets are `*`, and issue mentions are ordinary markdown links, and a bare filename becomes a link too (`[x.sh](<http://x.sh>)`). A blocker is an `inverseRelations` node of type `blocks`. An unknown id is not `issue: null`: it is HTTP 200 with `data: null` and `errors: [{message: "Entity not found: Issue", extensions: {code: "INPUT_ERROR"}}]`. `gh issue view` on a missing number exits 1 with `Could not resolve to an issue or pull request with the number of N`.

## Goals / Non-Goals

**Goals:** a small check of what a script can know; a reason the driver can act on; never a claim of an unchecked ticket on a supported provider.

**Non-Goals:** editing tickets; judging the goal or prose quality ("one outcome", "a result a reader can observe", "a bug line that fails today"); local ticket files; caching; a bypass flag.

## Decisions

**D1. Layout.** `lib/ticket/parts.js` (part names, `none`, mechanical label), `lib/ticket/check.js` (pure: description, labels, blockers -> reasons and warnings), `lib/ticket/read.js` (provider read), `lib/cli/ticket.js`. `read.js` reuses `linearRequest` and the key scrubbing exported from `ticket-lookup.cjs`, so there is one HTTP client and one fixed URL.

**D2. One source for the names.** The definition is prose with a table, so `parts.js` holds the list and a test compares it with the table rows of `core/commands/ticket.md` (names, order, which are optional or mechanical-only) and runs the definition's three examples, as rendered, through the check. Either side changing alone fails the test.

**D3. Reading the body.**
- Agent notes are a block whose title starts `Agent notes`: `+++` or `>>>` to the matching marker (Linear), `<details>` to `</details>` (GitHub), or a `#` heading to the next heading of the same or higher level. An unclosed block runs to the end. Other collapsible blocks are ordinary body.
- Fenced code is ignored when looking for parts, but not when looking for line numbers.
- A part starts at a line that begins with the bold name (`**Why:**`, `**Done when**`, colon inside or outside the bold) or a heading with exactly that name. It ends at the next part or heading, or at a line the definition puts after the parts (`origin_kind:`, `origin_ticket:`, `Related:`, `Blocked by:`), with or without list or bold marks. It also ends at a paragraph that follows a blank line and opens with a bold label (`**Ruled (date):**`), so that later text is not read as `Decide` or `Check`; `Why` and `Done when` do not end there while they hold nothing yet, because their own text may stand under such labels.
- Required: a first line that is not a heading or a part label; `Why`, `Surfaces` with text; `Done when` with at least one list item; `Decide` whose whole text is `none` (case, backticks and a final period ignored).
- Mechanical work: the ticket has the label `mechanical` (case ignored) or a `Check` part. Either way the `Check` text must be non-empty and not `none`. It need not be a shell command: the definition's own example is a sentence.

**D4. Line and migration numbers, outside the notes.** A markdown link is read as its text first, so Linear's auto-linked filenames (`[server.py](<http://server.py>):42`) still match; `#L<n>` is looked for in the unreduced text. Failures: `<file>.<known source extension>:<n>` or `#L<n>`; `line <n>` / `lines <n>` not followed by a unit (`%`, characters, chars, columns, px, ms, bytes); a `V<two or more digits>` word or a `V<n>__name` migration file; `migration <n>`. Warnings only: a single-digit `V<n>` (it may be a product name, such as V8). Not matched: dotted versions (`v1.2.3`), ports, counts, issue ids, `#185`.

**D5. Blockers.** Linear: settled when the blocker's state type is `completed`, `canceled` or `duplicate`; any other type is open; a list cut off at the page size means the ticket could not be checked. GitHub has no relation in the definition, only `Blocked by: #<n>` body lines: a closed issue is settled; `Blocked by: none` (case ignored, a final period allowed) means no blocker; any other `Blocked by:` line that does not name issues this way is a reason, not a pass.

**D6. Three outcomes.** `ready` exit 0, `not-ready` exit 3, `unread` exit 2; usage errors exit 1. `--json` prints `{ticket, result, reasons, warnings, error}`. `unread` covers no key, no network, HTTP or GraphQL error, unknown id, local or unknown provider, no configured provider. Each `unread` is either **the ticket's own** or **global**. The ticket's own, and only these: a Linear GraphQL error whose message starts `Entity not found` (or `issue: null`, or an answer for another identifier), a `gh` failure that says `Could not resolve to an issue or pull request`, a label or blocker list that is cut off, and a queue id that is not a ticket id. Everything else is global: no key, rejected key, rate limit, any other HTTP or GraphQL error, network, timeout, missing `gh`, any other `gh` failure, provider and config causes. Reasons name the exact part to add, and the output of a not-ready ticket ends with where the format is (`.concertino/ticket.md`). Ticket text in output has control characters removed; the key is scrubbed from errors.

**D7. `queue next`.** The check runs only for the ticket about to be claimed, outside the lock. The readiness read comes first: if it is `unread`, it is handled as below and the follow-up dispatch check is not run, because that check refuses what it cannot read and would record an unreachable tracker as a refusal. Otherwise the dispatch check runs, and its refusal (parked) takes priority over a not-ready one. `queue`, `fleet --json` and the pane make no tracker request, so there is nothing to cache.
- `not-ready`: recorded as the entry's `refused` (existing field), so `queue` shows `held: refused at <time>: not ready: ...`. Missing parts come first and are never cut by the length limit. `next` asks again every time, so a fixed ticket is picked up with no extra command.
- `unread`, the ticket's own (D6): skipped, nothing recorded, the following entry is considered. `unread`, global: `next` stops at once. In both cases, when nothing is claimed, exit 1 with a "could not check" reason and an `unread` list, never exit 3. When a later ticket is claimed, the skipped ones are named on stderr.
- Exit 3 says how many entries did not pass and what to do.
- Provider by config: `linear` or `github` -> check. `local` (and `manual`) -> claim as before and say on stderr that readiness was not checked, because local tickets are not supported and refusing would end the queue for those projects. No config file, unreadable config or no kind -> could not check.

**D8. The day of the merge.** `concertino` runs from the main checkout, so every project's `queue next` checks from then on. Old-format tickets are all `held` with the parts to add named; the driver brings each up to date (keeping its meaning, an open question goes in `Decide`) and calls `next` again. The fleet-driver skill says so. No bypass is added; `queue next` is not the only way to dispatch, and the owner can still name a ticket by hand.

## Risks / Trade-offs

- A queue of N old-format tickets costs N requests on every `next` with a free lane, until they are fixed (refused entries are asked again by design). Measured during execution; lanes full costs none.
- The line-number patterns can be wrong either way. Failures are limited to the shapes above; tests cover both directions.
- A project synced before this change has no line in its definition about the `mechanical` label until it syncs; the check does not depend on it.

## Planner Notes

Self-approved: the `mechanical` label as the mechanical marker (no other marker exists; the scaled-delivery design uses that name for the profile); exit codes; local provider handling.
