# CON-137: Document the render-vs-edit contract for rendered scripts, and stop recommending a blanket gitignore

## Description

`concertino sync` renders `scripts/concertino/` (and role, command and law files) into a consuming project. A rendered file must never be edited in place: a local fix is erased by the next render, and nothing in the rendered output says so. This has cost real work in helio more than once. The second half of the ticket (tracking versus gitignoring the rendered directory) was written before `setup-worktree.sh` had a copy step.

## Acceptance Criteria

As filed, with the restatement the owner recorded in CON-253 (2026-10-13; see premise validation):

1. Every rendered artifact carries a machine- and human-readable do-not-edit marker naming its source template.
2. The docs describe both supported setups (track the rendered output, or gitignore it and rely on the copy step), and explain that a worktree holds only tracked files. (As filed: "consuming projects should track the directory". Already satisfied on the base branch by CON-253.)
3. No shipped example, doc or default suggests gitignoring the rendered script directory without the copy step. (Already satisfied by CON-253.)
4. The tracked-directory plus auto-sync interaction is documented, with the `CONCERTINO_CLEANUP_SKIP_SYNC` / `cleanup.skipSync` recommendation attached. (Already satisfied by CON-148 and CON-253.)
5. No rendered script assumes it can be modified in place downstream; anything that does is fixed or documented as an exception.

## Out of scope

- The "consider" item `sync --check` (a non-writing drift mode): not an acceptance criterion; note as a possible follow-up.
- CON-233 (`concertino init` writing a `.gitignore`).
