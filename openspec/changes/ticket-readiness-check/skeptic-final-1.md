## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed commit `c8b2df42bb9ba6c4cd987f74cec34caf362b756a` against the live-resolved base `58fd92bae85211d816d5e8f1660d068e0966099a`.

### What I verified (with evidence)

- Spawn-cwd guard: `READY`.
- Gate: `run-gate.sh CON-336 test` answered `REUSED`. The spot check ran the gate again: `test runner: 203 of 203 files passed, 0 failed, 0 not run`, `SPOT-CHECK PASS test`. The stored log shows `ticket-check`, `ticket-check-cli` and `queue-ready` passing.
- Read the diff of all source, docs and skill files, `lib/ticket/*`, `lib/cli/ticket.js`, `lib/cli/queue.js`, `lib/queue/state.js`.
- AC 1, a passing ticket: live read-only `ticket check CON-336` printed `CON-336 is ready`, exit 0.
- AC 2, failing with reasons: pure probe with invented bodies (open decision, empty checkbox, auto-linked file line, `line 40`, empty body) gave the named reasons; a live sweep of CON-325 to CON-375 gave reasons for missing parts, open blockers, an open `Decide` and a `file:line`. Mechanical label and `Check` handling read in `partReasons`.
- AC 3, `--json`, exit status, no MCP: `read.js` uses HTTPS with the key, or `gh`. Unknown id gave exit 2 live.
- AC 4, the queue: end to end in a scratch repo against live Linear. With an unknown id, an old-format ticket and a ready ticket queued, `next` claimed the ready one and named the unknown one. With an invalid key it stopped with `could not check ... rejected the key (HTTP 401)`, exit 1. With no key it did the same with `LINEAR_API_KEY is not set`, exit 1. The old-format entry reads `held` with the four parts to add. The driver skill states the check for a named dispatch.
- Never claims an unchecked ticket (linear, github): traced `claimStep` and `cmdNext`. A claim needs `checked.ticket` to equal the entry, an unread ticket is added to `seen`, and a global cause breaks the loop before another claim step.
- Key: the query goes to the one fixed URL; errors and reasons are scrubbed in `read.js` and again in `checkOne`. The invalid-key and no-key runs printed no key.
- Must not: the only Linear operation is a `query`; `gh` is only `issue view`. No rule judges the goal.
- Merge effect: of the local projects with a root `concertino.config.json` (helio, concertino), both are `linear`.

### Verdict: CONFIRM

### Non-blocking notes

- The `LINK` pattern in `lib/ticket/check.js` is quadratic on a long run of `[`: 100,000 of them took 12 s in a probe. No real ticket has that shape and it only delays one check.
- A `Decide` that reads `none.` followed by explanation on the same line is reported as open (seen live on one ticket). This follows the rule that the whole text is `none`, and the reason quotes the text, so a driver can move the sentence.
- `**Decide:** none` followed by a separate `## Open questions` section or a `**Open question:**` paragraph is `ready`. The design chose this (D3); the check reads only `Decide`.
- From the merge on, a `linear` or `github` project whose driver session has no key or no working `gh` gets exit 1 from `queue next`. This is intended, and the output names the cause.
