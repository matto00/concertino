## 1. Implementation

- [x] 1.1 In `core/scripts/cleanup.sh`, replace the glob on the worktree-absent path with the run-log resolution (design decisions 1-4)
- [x] 1.2 Use `refs/heads/<branch>` in the content-equality diff and the remote delete (decision 5)
- [x] 1.3 Update the script comments that describe the naming-convention fallback
- [x] 1.4 Make `scripts/concertino/cleanup.sh` match the core script plus its `concertino:sync` marker line, which stays (`diff` shows only that line)

## 2. Tests

- [x] 2.1 Update `test/scripts/cleanup.test.sh` cases that relied on the naming-convention fallback
- [x] 2.2 Absent worktree, recorded branch plus a similarly named branch: only the recorded one is deleted, locally and on the remote
- [x] 2.3 Absent worktree, recorded branch already gone plus one look-alike with identical content: nothing is deleted and the reason is printed (fails against the old script)
- [x] 2.4 Absent worktree with no record, with a `run.start` only for a different worktree path, and with conflicting records: nothing is deleted and the reason is printed
- [x] 2.5 Recorded branch with unmerged content is left alone
- [x] 2.6 Run the other shell suites that exercise cleanup.sh and the lint gates
