## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- Spawn-cwd guard: `assert-cwd.sh` printed `READY ambient=/home/matt/Development/concertino branch=bug/archive-step-security-warning/CON-226`. HEAD is 1f28b1735035983ce2e068f944d08afab0376322; the only untracked path is the change dir.
- `prior-reports.sh ... skeptic-design` printed `READY count=0`.
- Read ticket.md, proposal.md, design.md, tasks.md, both spec deltas and workflow-state.md.
- The deletion the ticket describes is real: `lib/cli/render.js:113` renders `rm -f <changeDir>/files-modified.md` in the `specArchive` block, and `core/roles/orchestrator.md:1477` describes it.
- Rename coverage: `git grep -i 'files-modified'` outside `openspec/changes` and `test/` finds `core/laws/systematic-debugging.md`, `core/roles/{executor,evaluator,skeptic,orchestrator}.md`, `core/scripts/squash-branch.sh` and its copy, `lib/cli/render.js`, one historical comment in `lib/ui/watch.js:1086`, and the main spec `delivery-squash-guard`. Every live consumer is named in tasks 1.1, 2.1, 2.2 or in a spec delta.
- Legacy fallback against the script's code (`squash-branch.sh`, the D2 to D4a block): the on-disk and staged-blob tests are keyed on one path, so choosing that path first leaves each refusal intact.
- The MODIFIED delta keeps the requirement header and all eight existing scenarios of the main spec requirement, and adds two. `openspec validate keep-handoff-through-archive --type change --strict` printed "Change ... is valid" (openspec 1.10.0).
- `openspec archive` carrying extra files: the tracked archive holds 552 `skeptic-*` paths and one `files-modified.md`. This supports the design's claim; task 3.1 still has to show it for the new commands.
- AC coverage: AC3 is covered by tasks 1.1, 1.2 and 3.1. AC2's real archive is task 3.1. The warning half of AC1 and AC2 is declared UNVERIFIED in ticket.md under the owner's constraint, and the artifacts claim no more than that. I did not try to reproduce or probe the warning.

### Stated selection criterion
"**Goals:** nothing is deleted at archive time; the handoff has a name that says what it is; no audit record is lost."

### Verdict: CONFIRM

### Non-blocking notes
- The delta keeps two scenario titles that name `files-modified.md` ("A workflow artifact is staged but not individually named in files-modified.md" and "files-modified.md yields no parseable paths ..."), while their bodies say "the declaration". The titles will read as stale in the main spec.
- In-flight mix: if a sync lands between executor cycles, a cycle 2 `changed-files.md` takes precedence over a cycle 1 `files-modified.md`. `executor.md` says "Overwrite on re-runs to reflect the current state", so the new file should be complete. An incomplete one is refused by the guard and does not widen the allowlist.
- After this change, a fold-in that restores the archived change dir also restores the earlier `changed-files.md`. The executor's overwrite instruction covers this.
- AC1 says "on a repo configured like helio". Whether a consumer hygiene check rejects the extra file is not checked (design Risks). The final report should carry this with the unverified warning status.
