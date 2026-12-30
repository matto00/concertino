## 1. Tests first (`test/scripts/squash-branch.test.sh`, new scenario 21)

- [x] 1.1 Declared root `Dockerfile` commits; `Makefile`, `LICENSE`, `Justfile` in one comma chain commit; a declared deletion of a root `Makefile` commits; a declared rename to an extensionless root name commits and an undeclared one is refused
- [x] 1.2 A flag or type name that is not a changed file never counts: a declaration of only such spans is still "no usable declaration"; after a full path, `Option` does not declare `src/Option`
- [x] 1.3 An undeclared root file is refused (not mentioned; mentioned only in a reason behind a dirty connector; inside a longer span)
- [x] 1.4 Refusal text: `docker/Dockerfile` declared as bare `Dockerfile`, a brace form and a glob are each named, and none is expanded

## 2. Script

- [x] 2.1 D1 in `core/scripts/squash-branch.sh`; correct the comment above the parse loop and the header and refusal help text
- [x] 2.2 D4 reasons in both refusal paths
- [x] 2.3 Re-render `scripts/concertino/squash-branch.sh` with `concertino sync` into the worktree and commit it

## 3. Verify

- [x] 3.1 `node test/run.js test/scripts/squash-branch.test.sh` and the whole suite
- [x] 3.2 `openspec validate root-files-without-extension --type change`
