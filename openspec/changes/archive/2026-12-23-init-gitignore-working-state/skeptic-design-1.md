## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- Read ticket.md, proposal.md, design.md, tasks.md, specs/init-gitignore/spec.md and workflow-state.md. `prior-reports.sh ... skeptic-design` returned `READY count=0`.
- Read `lib/cli/init.js`, `lib/cli/sync.js`, the render-copy step of `core/scripts/setup-worktree.sh`, this repo's `.gitignore`, and "Rendered output" in `docs/config-reference.md`.
- The config-derived files sync writes under `scripts/concertino/` are `.concertino.env`, `speeds.json`, `follow-up-policy.json` and the manifest (`sync.js`, `emit.js`). D1 lists all four.
- `setup-worktree.sh` copies an untracked rendered path only if `check-ignore --no-index` accepts it in the lane, so ignoring `.concertino/laws/` keeps lanes working when the `.gitignore` is committed.
- Probes in a scratch repo under the session scratchpad (exit 0 = ignored, so each probe has both outcomes):
  - `.gitignore` = `.concertino/roles/`: `.concertino/roles/x.md` is ignored (0). After appending `/.concertino/*` and `!/.concertino/roles/` it is not (1); `.concertino/cache/x` is (0).
  - `.gitignore` = `/scripts/*` + `!/scripts/concertino/`: `scripts/concertino/.concertino.env` is not ignored (1). After appending `/scripts/concertino/.concertino.env` it is (0), and `scripts/concertino/a.sh` stays unignored (1).

### Stated selection criterion
From design.md. Goals: "ignore working state and config-derived files by default; warn when working state is exposed." D1: "`/.concertino/*` plus the negation, not `.concertino/`: `.concertino/roles/<role>.md` is a hand-written role override a project may want to version, and git cannot re-include a child of an excluded directory." D3: "(works before `git init`, no subprocess)" and "appending after it would override the choice."

### Verdict: REFUTE

### Change Requests
1. **D1/D3: the appended negation can override a project's own ignore.** D3 omits `!/.concertino/roles/` only when `.concertino` as a whole is already ignored. A project whose `.gitignore` has `.concertino/roles/` (or `/.concertino/roles`) and no parent ignore gets `/.concertino/*` + `!/.concertino/roles/` appended, and its role overrides become visible to `git add -A` (probe above). This un-ignores something the project chose to ignore, against AC2's intent and D3's own "would override the choice" principle. Specify that the negation is not added when the existing file already ignores `.concertino/roles` (or its contents), add it to the spec's "already covered" scenarios, and test it with `git check-ignore`.
2. **D3: the "parent negation" skip leaves config-derived files exposed.** "A `!` line naming a pattern (or its parent) means the project chose to track it: that pattern is skipped." With the common `/scripts/*` + `!/scripts/concertino/` idiom, which a project tracking the render (setup (a)) could well use, `init` would skip all four `scripts/concertino/` patterns, leaving `.concertino.env` and the others unignored (probe above). Re-including the directory is a choice to track the scripts, not the env file. That fails AC1 and the spec requirement that `init` ignore the config-derived files. Appending the file pattern is safe: it ignores the file and leaves the `.sh` files tracked. Limit the skip to a `!` line naming the pattern itself (or state, for each parent case that is kept, why it names the file), and add the `!scripts/concertino/` case to task 2.1.

### Non-blocking notes
- The setup (b) block in `docs/config-reference.md` uses `/.concertino/`. A project that adds it after `init` re-excludes `roles/`, so the negation has no effect. Task 1.3 should reconcile this (AC5), for example with the same `/.concertino/*` + negation form.
- D2: once the marker is present, patterns introduced by a later Concertino version are never added to that project. List this under Risks / Trade-offs.
- D5 probes `.concertino/worktrees/` only. A configured `worktree.base` outside `.concertino/` is neither ignored nor warned about; fine for this ticket if stated as a non-goal.
