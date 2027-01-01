## Skeptic Report — design gate (round 3, skeptic-design-3.md)

### What I verified (with evidence)
- Read ticket.md, proposal.md, design.md, tasks.md, the spec delta, and both earlier reports (`prior-reports.sh`, `READY count=2`). HEAD is 53434824706270cc9697c7861a38ac5c7a997ba3.
- `verdict-findings.cjs round` gave ROUND 3, SINCE c9f89b63, NOW b9ef6ac3. `git diff` between them: design.md Decision 2 gained the path resolution and `GIT_*` wording, spec.md gained two sentences on STACK ids, workflow-state.md changed. proposal.md and tasks.md are unchanged.
- Decision 2's resolution wording matches `core/scripts/lib/verdict-findings.cjs` `git()` / `mainCheckout` (drops `GIT_*` names, resolves the common dir against the root).
- The new spec sentences match `core/scripts/setup-worktree.sh`: the member shape loop near line 92, and the follow-up dispatch loop over the members near line 264.
- No tests were run: no code exists yet.

### Stated selection criterion
none stated

### Prior change requests
- skeptic-design-1.md #1: "[behaviour] design.md Decisions 1-3: `kindOf(scriptsDir)` reads the kind line only from the running script's own directory. [...] Required: state in design.md where the kind is read when the script's directory has no `.concertino.env` (the main checkout's `scripts/concertino/.concertino.env`, resolved from the git common dir, as the sibling scripts do; reading one line, never sourcing). Say how `CONCERTINO_NO_PROJECT_ENV=1` (the form hook's switch) applies to that read, and for the CLI readers which directory they pass. Add a task and a test: GitHub project, tracked scripts, a plain `git worktree add`, `#12` files under `runs/GH-12`."
  - Where the kind is read: RESOLVED (design.md Decision 2, "Where it is read").
  - The switch: RESOLVED (same paragraph).
  - Which directory the CLI readers pass: RESOLVED (same paragraph).
  - Task and test: RESOLVED (tasks.md 2.1 and 5.3; spec scenario "A worktree without the project's env file").
- skeptic-design-2.md #1: "[contract] specs/github-ticket-ids/spec.md, requirement "Another tracker's id is not an issue number", disagrees with design.md Decision 5. [...] Exact edit, after the first sentence of that requirement: "A `STACK-<n>` id is not a ticket id and setup keeps accepting it. Setup does not itself refuse a stack member; with a follow-up policy its dispatch check does."" — RESOLVED (spec.md line 23 now carries both sentences).

### Criterion drift
Unchanged: none stated in all three rounds.

### Verdict: REFUTE

One finding. Both earlier requests are resolved and the design itself is sound; the fix is a few characters in the spec.

### Change Requests
1. [contract] specs/github-ticket-ids/spec.md: the two requirements disagree about `gh-<n>`. Requirement "One spelling for a GitHub ticket" (line 8) says every script and command SHALL accept `gh-12` as the ticket `GH-12`, and lists `GH-12` and `gh-12` as separate spellings. Requirement "Another tracker's id is not an issue number" says setup, `dispatch` and `ticket check` SHALL refuse an id that is not `#<n>`, `<n>` or `GH-<n>`, which leaves `gh-<n>` out. How it fails: `setup-worktree.sh gh-12` on a GitHub project succeeds under design.md Decision 1 (`issueNumber` is case-insensitive) and Decision 5, and must fail under the second requirement. The same holds for `dispatch gh-12` and `concertino ticket check gh-12`. `check` is not affected: it refuses `gh-12` in both. No earlier report raised this; spec.md changed this round, and spec.md is not a file a `record` finding may name.
   Exact edit, in that requirement's first sentence: replace "`#<n>`, `<n>` or `GH-<n>`" with "`#<n>`, `<n>`, `GH-<n>` or `gh-<n>`". Nothing in design.md or tasks.md needs to change.

### Non-blocking notes
- Decision 3 starts `node` only for an id starting with `#`, a digit or `gh-`. `issueNumber` ignores case, so `ticket_id_canonical` should match the prefix the same way (`[Gg][Hh]-`), or `Gh-12` would map in the CLI and not in the shell.
