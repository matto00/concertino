## Skeptic Report — design gate (round 2, skeptic-design-2.md)

### What I verified (with evidence)
- Read ticket.md, proposal.md, design.md, tasks.md, specs/init-gitignore/spec.md and workflow-state.md. `prior-reports.sh ... skeptic-design` returned `READY count=1`; I read `skeptic-design-1.md` in full.
- Read `lib/cli/init.js`, this repo's `.gitignore`, the manifest code in `lib/cli/emit.js`, the artifact checks in `lib/cli/doctor.js`, the setup-(b) block in `docs/config-reference.md` and `test/scripts/rendered-copy.test.sh` (its check 0.1 compares that doc block with its own `IGNORE_BLOCK`).
- This repo's `.gitignore` already has `.concertino/`, `concertino.config.json` and the four `scripts/concertino/` entries, so D1's list matches it and task 2.1's "gains nothing" assertion is reachable.
- `git check-ignore --no-index` probes in a scratch repo under the session scratchpad (0 = ignored; both outcomes were observed):
  - `.concertino/roles/` + `/.concertino/*`: role files stay ignored (0, 0).
  - `.concertino/roles/*.md` + `/.concertino/*` + `!/.concertino/roles/`: role files stay ignored (0, 0).
  - `/scripts/*` + `!/scripts/concertino/` + `/scripts/concertino/speeds.json`: `speeds.json` ignored (0), `a.sh` not (1).
  - `.concertino/roles/*` + `!.concertino/roles/executor.md`: `executor.md` not ignored (1); after appending `/.concertino/*` alone it is ignored (0). See note 1.

### Stated selection criterion
design.md, Goals: "ignore working state and config-derived files by default; warn when working state is exposed." D1: "`/.concertino/*` plus the negation, not `.concertino/`: `.concertino/roles/<role>.md` is a hand-written role override a project may want to version, and git cannot re-include a child of an excluded directory." D3: "(works before `git init`, no subprocess)" and "the negation would un-ignore something the project chose to ignore."

### Prior change requests
- skeptic-design-1.md #1: "**D1/D3: the appended negation can override a project's own ignore.** D3 omits `!/.concertino/roles/` only when `.concertino` as a whole is already ignored. A project whose `.gitignore` has `.concertino/roles/` (or `/.concertino/roles`) and no parent ignore gets `/.concertino/*` + `!/.concertino/roles/` appended, and its role overrides become visible to `git add -A` (probe above). This un-ignores something the project chose to ignore, against AC2's intent and D3's own "would override the choice" principle. Specify that the negation is not added when the existing file already ignores `.concertino/roles` (or its contents), add it to the spec's "already covered" scenarios, and test it with `git check-ignore`." — RESOLVED (design.md D3, second paragraph, omits the negation for `roles`, `roles/`, `roles/*`, `roles/**`; spec scenario "roles already ignored"; task 2.1 asserts it with `git check-ignore`; my probe confirms the role files stay ignored).
- skeptic-design-1.md #2: "**D3: the "parent negation" skip leaves config-derived files exposed.** "A `!` line naming a pattern (or its parent) means the project chose to track it: that pattern is skipped." With the common `/scripts/*` + `!/scripts/concertino/` idiom, which a project tracking the render (setup (a)) could well use, `init` would skip all four `scripts/concertino/` patterns, leaving `.concertino.env` and the others unignored (probe above). Re-including the directory is a choice to track the scripts, not the env file. That fails AC1 and the spec requirement that `init` ignore the config-derived files. Appending the file pattern is safe: it ignores the file and leaves the `.sh` files tracked. Limit the skip to a `!` line naming the pattern itself (or state, for each parent case that is kept, why it names the file), and add the `!scripts/concertino/` case to task 2.1." — RESOLVED (D3 limits the skip to a `!` line naming the pattern itself and says parent re-includes still get the patterns; spec scenario "parent directory re-included"; task 2.1 includes the case).

### Criterion drift
Refinement. The Goals and D1 wording are unchanged. D3's "would override the choice" now justifies the narrower roles-negation rule instead of the old parent-negation skip.

### Verdict: CONFIRM

All six acceptance criteria map to a decision and a task: AC1 (D1, D4, task 1.1), AC2 (D2, D3, task 2.1), AC3 (D1, tasks 2.1 and 2.2), AC4 (D5, task 1.2), AC5 (task 1.3), AC6 (tasks section 2, constraint C3). No placeholders or blocking contradictions found.

### Non-blocking notes
1. D3 omits the negation for more forms than it needs to. For the contents-only forms (`roles/*`, `roles/**`), appending `!/.concertino/roles/` re-includes only the directory, so the files stay ignored by the project's own line. Omitting it there re-ignores a file the project re-included (`!.concertino/roles/executor.md`, probe above). Omitting only for the directory forms (`.concertino/roles`, `.concertino/roles/`, with or without the leading `/`) is simpler and avoids that. The case is narrow and already-tracked files stay tracked, so it does not block.
2. D3's "covered by a parent ignore" rule and its "parent re-include" sentence should be implemented together: `/scripts/*` followed by `!/scripts/concertino/` must not count as covering the files under `scripts/concertino/`. The spec scenario and task 2.1 already pin this.
3. Task 1.3's change to the setup-(b) doc block also needs `IGNORE_BLOCK` in `test/scripts/rendered-copy.test.sh` changed (check 0.1).
4. D5's suggested "two lines to add" includes the negation; for a project that ignores `.concertino/roles/` the warning text could say the negation is optional.
