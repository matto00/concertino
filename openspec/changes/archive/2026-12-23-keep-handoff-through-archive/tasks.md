## 1. Archive step

- [x] 1.1 Remove the handoff deletion from the `specArchive` block in `lib/cli/render.js`, stating that the handoff is archived with the change; update the matching step text in `core/roles/orchestrator.md`
- [x] 1.2 Add a test that fails on the current render (red first) and passes after: the rendered archive step deletes nothing in the change directory

## 2. Rename

- [x] 2.1 Rename the handoff to `changed-files.md` in `core/roles/{executor,evaluator,skeptic,orchestrator}.md` and `core/laws/systematic-debugging.md`; evaluator and skeptic also accept the legacy `files-modified.md`
- [x] 2.2 `core/scripts/squash-branch.sh`: read `changed-files.md`, legacy fallback per design decision 3; update the rendered copy `scripts/concertino/squash-branch.sh` to match
- [x] 2.3 Squash-guard tests: new name, legacy-only, both present, and the existing refusals under the new name

## 3. Verification

- [x] 3.1 Run a real `openspec archive` in a scratch repo under a temporary directory with the new commands; record file list and `git show --stat -M` showing no deletion
- [x] 3.2 Run the gates (chunked, `nice -n 19`, at most 2 workers)
