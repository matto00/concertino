# CON-354: doctor says the form hook is missing when Claude Code reads the plugin from a folder

## Description

`concertino doctor` checks the copy of the plugin that Claude Code really uses.

**Why:** On a machine whose concertino marketplace is a local folder, `doctor` exits 1 with "the form hook is missing" although the folder holds the hook. It also tells the owner to update a plugin that is already read live. A check that fails for no reason teaches people to ignore it.

**Seen:** 2026-12-29, Claude Code 2.1.358. `claude plugin list --json` gives `version` 0.1.1, `installPath` in the plugin cache, `readFromFolder` with the folder's path and `folderVersion` 0.1.2. `doctor` reads only `installPath`, where 0.1.1 has no such hook.

## Acceptance criteria

- With a plugin that Claude Code reads from a folder, `doctor` checks that folder and passes when the hook is there.
- With a plugin that is read from the installed copy, `doctor` still fails when that copy has no hook.
- When `doctor` cannot tell which copy is used, it says so and names both.
- `docs/form-answers.md` says when an update is needed and when a new session is enough.
- A test covers each case and needs no `claude` binary.

## Must not

- Report the hook as present because a folder on disk has it, when Claude Code does not read that folder.

## Metadata

Priority: Medium. Labels: Bug, Follow-up. origin_kind: followup, origin_ticket: CON-335. Decide: none. Surfaces: none.
