## Context

See proposal.md. `stale_check` takes the paths the branch touched at review time (merge-base..reviewed) and now (merge-base..head), then diffs reviewed..head over them with `:(exclude)<root>/*`. The planning root `<root>` is the third argument, derived from config by `lib/merge-settings.cjs`.

Order of events in a normal run: final review with the delta committed at `<root>/changes/<name>/specs/`, then squash, then `openspec archive` (moves the change to `changes/archive/<date>-<name>/` and rewrites `<root>/specs/`), then a hand edit of new specs' placeholder `## Purpose` (the orchestrator role requires it), then PR, possibly base merges, then merge.

## Goals / Non-Goals

**Goals:** the four acceptance criteria; base merges do not read as this run's edits; stack runs covered.

**Non-Goals:** comparing the design verdict; submodule moves (CON-359); role-file changes.

## Decisions

### 1. Compare spec structure in our own code; do not run `openspec`

The check never runs the `openspec` binary. A new `lib/spec-review.cjs` (Node 16, no dependencies) applies a delta's ADDED, MODIFIED, REMOVED and RENAMED operations to a spec and compares the result with head structurally.

Why: the check runs on the merge path, in consuming repos, possibly days after the archive. Re-running the archive would need the binary, the same version (1.x releases have changed whitespace and Purpose handling) and a scratch checkout. Comparing structure needs none of these. A version whose output differs in meaning reads as STALE, which fails closed. A run with no spec delta and no spec edit never parses anything, so ordinary runs cannot be made stale by the parser.

Alternative rejected: run `openspec archive` in a scratch copy and compare bytes.

### 2. What is spec material

Relative to `<root>` (never a literal `openspec`):
- binding: `<root>/specs/**`
- delta: `<root>/[changes/][archive/]<dir>/specs/**`

Every other path under `<root>` stays ignored, as today. This does not depend on the spec provider kind, so a `none` project gets plain equality on the same layout. Paths outside `<root>` are compared as before, by the existing code.

### 3. Candidates

The spec paths in the existing branch-touched list (both ranges), plus the binding target of every reviewed delta that was archived after review (so an archive that did not update the spec, for example `--skip-specs`, is seen). Paths only the base changed are in neither range and are not compared.

### 4. Delta files

A delta file is unchanged when head has the identical blob and mode at the same path. It is **moved** when the reviewed commit had it at `<root>/changes/<name>/specs/<rel>`, head no longer has that path, and head has the identical blob and mode at a non-binding path under `<root>` that ends in `/<name>/specs/<rel>` or `/<YYYY-MM-DD>-<name>/specs/<rel>`, with any date and any parent folders. That covers openspec's `changes/archive/<date>-<name>/` (which adds no second date to a name that already has one) and the undated `<root>/archive/<name>/` a project without OpenSpec uses. Any other added, edited or deleted delta file is stale, including an extra file inside an archive folder. An archive location outside `<root>` is compared as ordinary paths, as it is today.

A delta is "archived after review" exactly in the moved case. The move target must not already hold that file at the reviewed commit, so an older identical archive cannot stand in for a deleted delta.

### 5. Binding specs

A spec is read as parts: the text before `## Requirements` (title and Purpose), the section preamble, the text after the section, and one block per requirement name. All comparisons are **structural**: line endings and trailing space are normalised, runs of blank lines count as one, each part is compared trimmed, and requirements are compared as a set of name to block (order ignored). A duplicate name is stale. Headers inside code fences are not headers. No textual merge is used.

For a binding path P, with `b0` = P at merge-base(base, reviewed), `r` = P at reviewed, `b1` = P at merge-base(base, head), `h` = P at head:

1. Expected before archive, `E`: a three-way merge of `b0`, `r`, `b1`, **part by part**, each requirement name being its own part and absence being a value. For each part: take `b1` if `r == b0`; else `r` if `b1 == b0` or `b1 == r`; else the two sides changed the same part differently and P is stale. So two changes that each append a different requirement merge cleanly.
2. If no delta for P's capability was archived after review: `h` must equal `E`.
3. Else: `h` must equal `E` with those deltas applied (several changes in folder-name order). Deltas already archived at review time are already in `r` and are not applied again, which covers stacks and re-reviews. A delta file with no ADDED, MODIFIED, REMOVED or RENAMED operation contributes nothing. Only a delta named `spec.md` is applied, because `openspec archive` applies no other.

**A base change under a delta is stale.** Step 1 cannot see this, because a MODIFIED block replaces the requirement whatever it held. So for every requirement that a delta applied in step 3 names in MODIFIED, REMOVED or the FROM side of RENAMED: if its block in `b1` differs from its block in `b0` (structurally, absence included), P is stale, unless the `b1` block equals the block that requirement has in `r` or in the result of applying the deltas to `r` (the base already holds what was reviewed). The same holds for both states of `h` that a non-openspec provider allows when the deltas are applied. This is the answer code gets when both sides change one file: nobody reviewed the combination.

For a spec the archive creates, `E` with the deltas applied has the title line openspec writes, `# <capability> Specification`.

Applying is idempotent like openspec's (an identical ADDED, a missing REMOVED and an already done RENAMED are no-ops). MODIFIED or RENAMED of a missing requirement, or ADDED colliding with different content, is stale. openspec's refusal of a MODIFIED block that drops a scenario is **not** copied: it guards authoring, and copying it would misread history. A capability left with no requirements by REMOVED may be absent.

**Which providers must apply.** The helper reads `specProvider.kind` from the main checkout's `concertino.config.json`. For `openspec`, and when the config cannot be read, step 3 is required: an archive that did not update the spec is stale. For any other provider the archive step only moves the change directory (`specArchive` in `render.js`), so `h` may equal either `E` or `E` with the deltas applied; both are reviewed content.

### 6. The Purpose allowance

For a spec that the archive creates from a delta without a `## Purpose`, openspec writes `TBD - created by archiving change <name>. ...`, and the orchestrator role then replaces it. That one replacement is allowed: the placeholder itself, or one paragraph with no blank line, heading, code fence or HTML comment. Where the delta has a Purpose, head must carry it, or the placeholder. Every other Purpose edit after review is stale. Accepted: an openspec old enough to ignore a delta Purpose writes the placeholder, the orchestrator replaces it, and that new capability reads STALE once; re-running the gate clears it. The installed 1.10.0 carries the Purpose (checked on the whole archive history).

Residual, stated: the one-paragraph Purpose of a newly created spec is not reviewed by anyone. It holds no requirement. Closing it needs a role change (the delta authors the Purpose), which is out of this change.

### 7. Wiring

`stale_check` passes the branch-touched list file, the root, the two SHAs and the two merge-bases to `spec-review.cjs`, which prints one stale path per line. Those are added to the same `STALE <role> ... changed=` line. A non-zero exit of the helper is STALE with its own message. It applies to the evaluator and the final verdict alike, as the code comparison does. When there is no base (`-`), behaviour is unchanged.

## Risks / Trade-offs

- [Our apply rules differ from openspec's] → replay every archive commit in this repository's history: parent specs plus delta must equal the commit's specs. A mismatch that is not explained by a hand edit is a bug in the helper.
- [A legitimate hand edit of a binding spec after review now reads STALE] → intended; re-running the gate is the resumable outcome.
- [A change with deltas archived with `--skip-specs` reads STALE] → intended: the base would not get the reviewed spec.
- [The evaluator goes stale when a delta changed after its PASS] → same rule as code. Past runs show this in few cases; replay them and report.
- [A fold-in that rewrites a delta after the final review reads STALE once] → it follows from "a delta edited after review is stale", and running the gate again resumes the run.

## Migration Plan

Ships with the next `concertino sync`. No data or config change.
