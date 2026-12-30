## Skeptic Report — design gate (round 2, skeptic-design-2.md)

Reviewed at HEAD 58fd92bae85211d816d5e8f1660d068e0966099a; the planning artifacts are untracked in the worktree.

### What I verified (with evidence)

- `prior-reports.sh` printed `READY count=1` (skeptic-design-1.md), read in full.
- Re-read `ticket.md`, `proposal.md`, `design.md`, `tasks.md` and the three spec deltas.
- GitHub signal in D6: `gh issue view 999999` printed `GraphQL: Could not resolve to an issue or pull request with the number of 999999. (repository.issue)`, exit 1. This matches D6 and the Context paragraph.
- Linear signal in D6 matches what round 1 observed live (`errors[0].message` "Entity not found: Issue").
- `lib/cli/help.js:215` is the `queue next` line that task 3.2 names.
- Part-ending lines (D3): the definition (`core/commands/ticket.md`, Format and Filing step 4; `lib/cli/ticket-command.js:114`) puts origin lines after the parts and before the Agent notes, which D3 now covers.
- AC coverage is unchanged from round 1: every Done-when and Must-not line still maps to a task.

### Stated selection criterion   (design gate only, every round)

"a small check of what a script can know; a reason the driver can act on; never a claim of an unchecked ticket on a supported provider." (design.md, Goals)

### Prior change requests

- skeptic-design-1.md #1, argument "say how a per-ticket `unread` is told from a global one": "**D6/D7: say how a per-ticket `unread` is told from a global one, for each provider.**" — RESOLVED (D6: "Each `unread` is either **the ticket's own** or **global**", with a closed list of per-ticket causes).
- skeptic-design-1.md #1: "Name the Linear signal for per-ticket, and make everything else global (auth, rate limit, network, timeout)." — RESOLVED (D6: message starting `Entity not found`, or `issue: null`, or another identifier; "Everything else is global: no key, rejected key, rate limit, any other HTTP or GraphQL error, network, timeout").
- skeptic-design-1.md #1: "Name the GitHub signal too (`gh issue view` on a missing number fails like any other `gh` failure)." — RESOLVED (D6 and Context name `Could not resolve to an issue or pull request`; reproduced above).
- skeptic-design-1.md #1: "Require the task 1.2 / 2.1 stubs to use the real response shape above." — RESOLVED (task 1.2: stubs "answer in the real shapes (design, Context)", including unknown id. The classification is made in `read.js`, which 1.2 tests; 2.1 does not repeat the words, see the note below).
- skeptic-design-1.md #1: "Add a `ticket-queue` scenario: the first ready entry's id is unknown and the second passes, so the second is claimed and the first is named." — RESOLVED (specs/ticket-queue, scenario "Unknown id first"; task 2.1 lists the test).
- skeptic-design-1.md #2: "Add section 1 to task 3.2, with both cases." — RESOLVED (task 3.2 names fleet-driver section 1, with the exit 3 case and the could-not-check case).
- skeptic-design-1.md #2: "Also check the `queue next` line in `lib/cli/help.js:215`." — RESOLVED (task 3.2, last clause).

### Criterion drift

Unchanged: the Goals sentence is word for word the one round 1 recorded.

### Verdict: CONFIRM

### Non-blocking notes

- D3 ends a part at origin lines "with or without list or bold marks" but does not name code marks. The form `lib/cli/report.js:24` records from real tickets is ``* `origin_kind`: followup``. Strip backticks too (or match as `ORIGIN_NEEDLE` in `follow-up-rules.cjs` does) and test that form; otherwise an empty `Surfaces` or `Check` just before such lines would count as having text.
- Task 2.1's unknown-id stub should use the same real response shape as task 1.2.
- `test/queue-fixture.js` still needs a `local` provider config, or the existing `next` tests will claim nothing under D7 (round-1 note, not yet in tasks).
