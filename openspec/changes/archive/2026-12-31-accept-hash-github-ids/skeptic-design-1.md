## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- Read ticket.md, proposal.md, design.md, tasks.md and specs/github-ticket-ids/spec.md. `prior-reports.sh` printed `READY count=0`. HEAD is 53434824706270cc9697c7861a38ac5c7a997ba3.
- `renderEnv` (lib/cli/render.js:420-472) writes no provider kind today, as design.md says.
- `git grep` for the ticket shape pattern over core/ and lib/: the readers found match those in design.md's table and its "read from code" list.
- `follow-up-policy.cjs` check (lines 105-115) already takes `#12`/`12`. `ticket-lookup.cjs` `lookupGithub` and `ticket/read.js` `readGithub` (line 103) both take the trailing number of a prefixed id, so Decision 5 addresses the right places.
- `derivePorts` (lib/ui/screens/launchplan.js) is not affected: `lib/ui/ticket-provider.js` has no GitHub module, so no GitHub id reaches it.
- `setup-worktree.sh` copies untracked rendered files, `.concertino.env` included, into the worktrees it creates. `emit-event.sh:249-254` also falls back to the main checkout's `.concertino.env` when its own directory has none. `fixtures.sh:42-47`, `lib/stack-common.sh:42-45` and `report-cost.sh:43-48` do the same.
- No tests were run: this is a design gate and no code exists yet.

### Stated selection criterion
none stated

### Verdict: REFUTE

### Change Requests
1. [behaviour] design.md Decisions 1-3: `kindOf(scriptsDir)` reads the kind line only from the running script's own directory. `.concertino.env` is gitignored, so a project that tracks `scripts/concertino/` has worktrees with the scripts and no env file whenever `setup-worktree.sh` did not make the worktree (a hand-run `git worktree add`; the detached worktree of core/roles/evaluator.md Phase 2 is another such tree). The existing scripts handle this by reading the main checkout's copy (`emit-event.sh:233-254` states the case). Under the design, on a GitHub project, `scripts/concertino/emit-event.sh ... ticket='#12'` or `persist-evidence.sh '#12' <file>` run from such a worktree gets no kind, maps nothing and writes `runs/#12`, while setup filed the run under `runs/GH-12`. Nothing errors. That is the split the change is meant to remove, and it breaks the spec's "every script and command ... one run folder".
   Required: state in design.md where the kind is read when the script's directory has no `.concertino.env` (the main checkout's `scripts/concertino/.concertino.env`, resolved from the git common dir, as the sibling scripts do; reading one line, never sourcing). Say how `CONCERTINO_NO_PROJECT_ENV=1` (the form hook's switch) applies to that read, and for the CLI readers which directory they pass. Add a task and a test: GitHub project, tracked scripts, a plain `git worktree add`, `#12` files under `runs/GH-12`. If the narrower behaviour is meant instead, the spec requirement has to say so and design.md has to show why no script can run from such a tree.

### Non-blocking notes
- spec.md says setup SHALL refuse an id that is not a GitHub form. Decision 5 words the refusal for the ticket argument with `STACK-<n>` apart, and does not say whether a `HEL-12` stack member is refused when there is no follow-up policy. Say which.
- `issueNumber` requires `[1-9]`, so `GH-012`, which setup accepts today, would now be refused. No existing run is likely to be spelled that way; a line in Risks is enough.
- The table is a claim I did not re-run row by row; task 1.1 and the pinned tests in 5.2 cover it.
