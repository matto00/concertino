## Skeptic Report — design gate (round 3, skeptic-design-3.md)

### What I verified (with evidence)
- Spawn guard: `assert-cwd.sh` READY on `bug/spec-edit-after-review/CON-329`. `prior-reports.sh`: `READY count=2`, both read in full. HEAD 09e5ee74964de43e82cda4df0bd8309b8ecc07b6 (same as origin/main); only the change dir is untracked.
- Read ticket.md, proposal.md, design.md, tasks.md, the spec delta, `core/scripts/check-gate-verdicts.sh`, the fold-in and Phase 3 delivery text in `core/roles/orchestrator.md`, the `specArchive` block in `lib/cli/render.js`, and the apply code of the installed openspec `specs-apply.js`.
- `openspec validate stale-check-covers-specs --type change`: valid, rc=0.
- Scenario headers of the three MODIFIED requirements compared with the binding spec: every binding scenario is kept; the additions are new.
- The title line in design 5 matches `buildSpecSkeleton` (`# <capability> Specification`).
- The new rule in design 5 walked through by hand: base changes a MODIFIED or REMOVED requirement with `r == b0` (STALE); base already holds the result (not stale); base removed or renamed the FROM side (either STALE on apply, or head keeps the base's content so nothing of the base is lost); re-review after an archive with a later base change (no delta is applied, the part-by-part merge decides); a gate run again after such a STALE passes only because a reviewer has then seen the combination.

### Stated selection criterion
"the check runs on the merge path, in consuming repos, possibly days after the archive. Re-running the archive would need the binary, the same version (1.x releases have changed whitespace and Purpose handling) and a scratch checkout. Comparing structure needs none of these. A version whose output differs in meaning reads as STALE, which fails closed." (design.md, decision 1)

### Prior change requests
- skeptic-design-1.md #1 (a): "It says (a) \"compare only paths this branch itself modified\", but design decision 3 adds the binding target of an archived delta even when the branch never touched it (`--skip-specs`)" — RESOLVED (delta, MODIFIED "The comparison is scoped to the branch's own contribution": "One addition: the binding spec targeted by a delta that this branch archived after review SHALL also be compared").
- skeptic-design-1.md #1 (b): "(b) \"A base merge changes a path the branch also modified -> the check refuses\", but the new scenario \"Base moved the same spec\" passes" — RESOLVED (that scenario now reads "and that path is not a binding spec"; binding specs have their own two scenarios).
- skeptic-design-1.md #1 (c): "(c) \"The branch contributed no paths outside the archive prefix -> passes\", which is no longer true for a branch whose only contribution is spec material under the root. Add a MODIFIED block for that requirement covering all three." — RESOLVED (scenario narrowed to "planning artifacts that are not spec material"; the MODIFIED block exists).
- skeptic-design-1.md #2 (a): "Decision 5.1 (textual three-way merge) breaks the design's own \"Base moved the same spec\" scenario whenever `r != b0`." — RESOLVED (design 5.1 merges part by part; "No textual merge is used").
- skeptic-design-1.md #2 (b): "Either compute E on the structure the helper already parses (three-way per requirement name, plus the other sections), or state that this case is intentionally STALE and narrow the spec scenario to match." — RESOLVED (design 5.1 takes the first option).
- skeptic-design-1.md #2 (c): "Task 1.3 must include a case with `r != b0`; as written it can pass with only `r == b0`." — RESOLVED (task 1.3 names the `r != b0` case).
- skeptic-design-1.md #3 (a): "The move rule only knows the openspec archive layout." — RESOLVED (design 4 accepts `/<name>/specs/<rel>` or the dated form under any parent folder below the root).
- skeptic-design-1.md #3 (b): "Also say what such a project gets when its delta has no `## ADDED/...` sections" — RESOLVED (design 5.3 "contributes nothing"; "Which providers must apply").
- skeptic-design-1.md #3 (c): "Define both behaviours and test a `none`-kind archive." — RESOLVED (task 1.4).
- skeptic-design-2.md #1 (a): "in decision 5, make P stale when a delta archived after review MODIFIES, REMOVES or renames-from a requirement whose block in `b1` differs from its block in `b0` (compared structurally; a `b1` block that already equals the delta's result, or the reviewed `r`, may pass)." — RESOLVED (design 5, paragraph "A base change under a delta is stale", states exactly this, with both exceptions).
- skeptic-design-2.md #1 (b): "Remove the \"and no delta of this run replaces it\" qualifier and state the rule in the scenario." — RESOLVED (the qualifier is gone; new scenario "The base changed a requirement this run's delta replaces or removes").
- skeptic-design-2.md #1 (c): "Add the case to task 1.3, both merge-before-archive and merge-after-archive." — RESOLVED (task 1.3: MODIFIES and REMOVES, "merged before the archive and after it (all STALE)", plus "base already holds the delta's result (PASS)").

Round 2's non-blocking title-line note is also addressed (design 5, "For a spec the archive creates").

### Criterion drift
Unchanged: decision 1 carries the same text as recorded in rounds 1 and 2.

### Verdict: CONFIRM

The four acceptance criteria and the "must not" each have a decision and a test task (AC1: 1.1; AC2: 1.2 to 1.4; AC3: 1.2; AC4: 1.2; must-not: decisions 4 and 6, replay 3.1 and 3.2). No placeholder or contradiction that blocks implementation.

### Non-blocking notes
- Design 5, "The same holds for both states of `h` that a non-openspec provider allows when the deltas are applied" can be read two ways: whether the base-change rule also fires when `h` equals `E` with nothing applied (where nothing of the base is overwritten). State which in the code comment and cover it with a unit test. Firing fails closed and a gate run again clears it.
- Task 1.3 tests base changes under MODIFIED and REMOVED only. The rule also names the FROM side of RENAMED; add that case to the unit tests of 2.1.
- Fold-in with a new requirement (orchestrator role, step 6 of that procedure) rewrites the delta after the final review and then archives again. The new check will read STALE there and the gate runs once more. This follows from "a delta edited after review is stale" and is resumable, but design.md's Risks could say so, and 3.2 should not report it as a surprise.
