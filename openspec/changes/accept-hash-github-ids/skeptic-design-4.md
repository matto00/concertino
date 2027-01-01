## Skeptic Report — design gate (round 4, skeptic-design-4.md)

### What I verified (with evidence)
- Read ticket.md, proposal.md, design.md, tasks.md, the spec delta and all three earlier reports (`prior-reports.sh`, `READY count=3`). HEAD is 53434824706270cc9697c7861a38ac5c7a997ba3.
- `verdict-findings.cjs round` gave ROUND 4, SINCE 320f291d, NOW a4196f7f. `git diff` between them over the change folder shows design.md Decision 3 ("or `gh-` in any case"), the one spec.md sentence (`gh-<n>` added) and workflow-state.md. proposal.md and tasks.md are unchanged. The two text changes are as the orchestrator described.
- `core/scripts/follow-up-policy.cjs` `cmdCheck` takes `#<n>` or `<n>` only and passes `#<n>` to the lookup, which agrees with the spec's `check` exception.
- A Node run of the pattern in design.md Decision 1, with the `i` flag: `gh-12`, `Gh-12`, `gH-12` match; `HEL-12` (negative control) does not.
- `git grep -niE 'any case|case-insensitive'` over design.md and the spec: two hits, both in design.md (Decisions 1 and 3), none in the spec.
- No tests were run: no code exists yet.

### Stated selection criterion
none stated

### Prior change requests
- skeptic-design-1.md #1: "[behaviour] design.md Decisions 1-3: `kindOf(scriptsDir)` reads the kind line only from the running script's own directory. [...] Required: state in design.md where the kind is read when the script's directory has no `.concertino.env` (the main checkout's `scripts/concertino/.concertino.env`, resolved from the git common dir, as the sibling scripts do; reading one line, never sourcing). Say how `CONCERTINO_NO_PROJECT_ENV=1` (the form hook's switch) applies to that read, and for the CLI readers which directory they pass. Add a task and a test: GitHub project, tracked scripts, a plain `git worktree add`, `#12` files under `runs/GH-12`."
  - Where the kind is read: RESOLVED (design.md Decision 2, "Where it is read").
  - The switch: RESOLVED (same paragraph).
  - Which directory the CLI readers pass: RESOLVED (same paragraph).
  - Task and test: RESOLVED (tasks.md 2.1 and 5.3; spec scenario "A worktree without the project's env file").
- skeptic-design-2.md #1: "[contract] specs/github-ticket-ids/spec.md, requirement "Another tracker's id is not an issue number", disagrees with design.md Decision 5. [...] Exact edit, after the first sentence of that requirement: "A `STACK-<n>` id is not a ticket id and setup keeps accepting it. Setup does not itself refuse a stack member; with a follow-up policy its dispatch check does."" — RESOLVED (spec.md, that requirement, carries both sentences).
- skeptic-design-3.md #1: "[contract] specs/github-ticket-ids/spec.md: the two requirements disagree about `gh-<n>`. [...] Exact edit, in that requirement's first sentence: replace "`#<n>`, `<n>` or `GH-<n>`" with "`#<n>`, `<n>`, `GH-<n>` or `gh-<n>`". Nothing in design.md or tasks.md needs to change." — RESOLVED (spec.md line 23 now reads exactly that; the `gh-12` input no longer disagrees).

### Criterion drift
Unchanged: none stated in all four rounds.

### Verdict: REFUTE

One finding, fixed by one sentence in the spec. The earlier requests are all resolved, and I found nothing wrong with the design itself.

### Change Requests
1. [contract] specs/github-ticket-ids/spec.md, requirement "Another tracker's id is not an issue number", still disagrees with design.md about the prefix's case. The spec says setup, `dispatch` and `ticket check` SHALL refuse an id that is not `#<n>`, `<n>`, `GH-<n>` or `gh-<n>`. design.md Decision 1 reads the prefix case-insensitively, and Decision 3, edited this round, says "`gh-` in any case". How it fails: `setup-worktree.sh Gh-12` on a GitHub project succeeds under the design and must fail under the spec (the same for `gH-12`, and for `dispatch` and `ticket check`). The spec is what gets archived as binding, and a test written from it would fail against the planned code. The round 3 report prescribed the two-casing wording and, in a note, the any-case matching; together they leave this gap. spec.md changed this round, and it is not a file a `record` finding may name.
   Exact edit, in spec.md, add after the first sentence of that requirement: "The `gh-` prefix is read in any case." Nothing in design.md or tasks.md needs to change. (If only `GH-` and `gh-` are meant to be accepted, change Decisions 1 and 3 instead.)

### Non-blocking notes
- None.
