## Skeptic Report — design gate (round 2, skeptic-design-2.md)

### What I verified (with evidence)
- Read ticket.md, proposal.md, design.md, tasks.md, the spec delta and skeptic-design-1.md (through `prior-reports.sh`, `READY count=1`). HEAD is 53434824706270cc9697c7861a38ac5c7a997ba3.
- `git diff e7b5af4a 97d69997` over the change documents: design.md gained Decision 2 "Where it is read", the STACK sentence in Decision 5 and the leading-zero risk; spec.md gained one scenario (worktree without the env file) and nothing else; tasks.md gained task 5.3 and the fallback wording in 2.1.
- Fallback read: `core/scripts/emit-event.sh:249-254` and `core/scripts/fixtures.sh` read the script directory's env file first, then the main checkout's. `.concertino.env` is gitignored. `emit-event.sh` finds the main checkout from the current directory rather than the script directory; both give the main checkout in the case at issue.
- STACK: `core/scripts/stack.sh` `check_members` requires each member to have an offer, a `run.start` and passing gates, so "each was set up as its own ticket" holds on the `build` path. `core/scripts/setup-worktree.sh:264` runs `dispatch` for each member when a policy is rendered. `setup-worktree.sh` itself takes any id-shaped member.
- No tests were run: no code exists yet.

### Stated selection criterion
none stated

### Prior change requests
- skeptic-design-1.md #1: "[behaviour] design.md Decisions 1-3: `kindOf(scriptsDir)` reads the kind line only from the running script's own directory. [...] Required: state in design.md where the kind is read when the script's directory has no `.concertino.env` (the main checkout's `scripts/concertino/.concertino.env`, resolved from the git common dir, as the sibling scripts do; reading one line, never sourcing). Say how `CONCERTINO_NO_PROJECT_ENV=1` (the form hook's switch) applies to that read, and for the CLI readers which directory they pass. Add a task and a test: GitHub project, tracked scripts, a plain `git worktree add`, `#12` files under `runs/GH-12`."
  - Where the kind is read: RESOLVED (design.md Decision 2, "Where it is read").
  - The `CONCERTINO_NO_PROJECT_ENV=1` switch: RESOLVED (same paragraph: the read is a regular expression and sources nothing, so the switch does not apply).
  - Which directory CLI readers pass: RESOLVED (same paragraph, `<main checkout>/scripts/concertino`).
  - Task and test: RESOLVED (tasks.md 2.1 and 5.3; spec scenario "A worktree without the project's env file").

### Criterion drift
Unchanged: none stated in either round.

### Verdict: REFUTE

### Change Requests
1. [contract] specs/github-ticket-ids/spec.md, requirement "Another tracker's id is not an issue number", disagrees with design.md Decision 5. The spec says setup "SHALL refuse an id that is not `#<n>`, `<n>` or `GH-<n>`". Decision 5 has setup accept two kinds of such id: `STACK-<n>` itself, and a foreign-shaped STACK member when no policy is rendered. How it fails: on a GitHub project with no follow-up policy, `setup-worktree.sh STACK-1 stack/STACK-1/work slow GH-3,HEL-12` must fail under the spec and succeeds under the design (so does the same call with `GH-3,GH-4`, on the literal text, because of `STACK-1`). The round 1 report left this as a note ("Say which"); design.md now says which, the spec does not.
   Exact edit, after the first sentence of that requirement: "A `STACK-<n>` id is not a ticket id and setup keeps accepting it. Setup does not itself refuse a stack member; with a follow-up policy its dispatch check does." (If the design is meant to refuse foreign members instead, change Decision 5 and add a task.)

### Non-blocking notes
- Decision 2: `git -C scriptsDir rev-parse --git-common-dir` can print a path relative to `scriptsDir`; resolve it against that directory, as `core/scripts/lib/verdict-findings.cjs:46` does, and drop inherited `GIT_*` variables as the sibling scripts' `git_child` does.
- `core/scripts/set-ticket-state.sh` takes a ticket id and is not in the design table; it is the local provider's write-back, where mapping does nothing. Task 1.1 ("add any reader found") covers it.
