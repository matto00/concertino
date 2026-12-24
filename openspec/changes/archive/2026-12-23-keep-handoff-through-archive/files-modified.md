- `lib/cli/render.js` — archive block no longer deletes the handoff and says it is archived with the change
- `core/roles/orchestrator.md` — archive step text; new handoff name in the squash failure note
- `core/roles/executor.md` — handoff renamed to changed-files.md
- `core/roles/evaluator.md` — reads changed-files.md, legacy name when absent
- `core/roles/skeptic.md` — reads changed-files.md, legacy name when absent
- `core/laws/systematic-debugging.md` — new handoff name
- `core/scripts/squash-branch.sh` — reads changed-files.md with legacy fallback; messages name the chosen file
- `scripts/concertino/squash-branch.sh` — rendered copy of the above
- `test/archive-step.test.js` — rendered archive step deletes nothing (red on the old render)
- `test/scripts/squash-branch.test.sh` — Scenario 20: new name, legacy only, both present, refusals, neither present; 20j tells the two declarations apart (run 2)

## Verification (task 3.1, scratch repo, openspec 1.10.0)

Scratch repo under the session scratchpad (`arch.XPPNLf`): committed a change
holding `changed-files.md`, proposal, design, tasks, a spec delta, one
evaluation and one skeptic report; ran the rendered
`openspec archive "demo-change" --yes`, filled the spec Purpose, committed.

`git show --name-status -M HEAD`:

    R100 changed-files.md      -> archive/2026-12-23-demo-change/
    R100 design.md             -> archive/2026-12-23-demo-change/
    R100 evaluation-1.md       -> archive/2026-12-23-demo-change/
    R100 proposal.md           -> archive/2026-12-23-demo-change/
    R100 skeptic-final-1.md    -> archive/2026-12-23-demo-change/
    R100 specs/demo-cap/spec.md -> archive/2026-12-23-demo-change/
    R100 tasks.md              -> archive/2026-12-23-demo-change/
    A    openspec/specs/demo-cap/spec.md

Files deleted by the archive commit: 0.

AC1 and AC2 (the harness warning) are UNVERIFIED: see ticket.md.

## Note

This run's own handoff uses the legacy name `files-modified.md`, as the
executor role it was spawned with says; the squash guard's fallback covers it.
