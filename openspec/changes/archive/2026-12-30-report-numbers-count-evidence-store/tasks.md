## 1. Script

- [x] 1.1 In `core/scripts/next-report-number.sh`, derive base and name, and count `<base>/<name>` and `<base>/archive/*-<name>` in the working tree
- [x] 1.2 Count the matching folders of every `runs/*/evidence/` in the main checkout, with the failure cases of design.md decision 3
- [x] 1.3 Update the script's header comment and its row in `core/scripts/README.md`

## 2. Tests

- [x] 2.1 In `test/scripts/next-report-number.test.sh`: empty worktree with evidence N=3 gives 4; persisted-then-removed report 1 gives 2 (using `persist-evidence.sh`); archived-only reports in the tree and in the store; archived directory as argument; deeper (doubled) evidence path; another kind or change does not count; unreadable evidence folder fails; unresolvable repository fails
- [x] 2.2 Check that the existing cases and `test/scripts/stack.test.sh` still pass

## 3. Rendered copies and gates

- [x] 3.1 Render with this branch's `bin/concertino sync --config=<main checkout>/concertino.config.json --out=<worktree>` and commit `scripts/concertino/`
- [x] 3.2 Run the full test suite
