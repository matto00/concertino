## 1. Tests first

- [x] 1.1 Add `test/scripts/submodule-ignore.test.sh` with the cases in design.md, run it against the unchanged scripts and record that each behavior case fails

## 2. Add the option

- [x] 2.1 Add `--ignore-submodules=none` to every call in design.md's "Gets the option" table, changing nothing else on those lines
- [x] 2.3 Add the option to every command in design.md's "Commands the roles are told to run" table, changing nothing else on those lines
- [x] 2.2 Run the new test file and the existing test files of the changed scripts

## 3. Follow-up fixes before evaluation

- [x] 3a.1 Restore the space in the "Its change" line of `stack.sh`, and add a test that runs the command taken from a written `stack.md` and sees the member's files; read the whole diff for the same kind of slip
- [x] 3a.2 Match a moved submodule under a protected pattern that points inside it (design.md), with tests for the match and the non-match
- [x] 3a.3 Render `scripts/concertino/` again and run `npm test`

## 4. Render and verify

- [x] 3.1 Render `scripts/concertino/` with this branch's `bin/concertino sync --config=<main checkout>/concertino.config.json --out=<this worktree>` and check the copies match core
- [x] 3.2 Run `npm test`
