## Skeptic Report — final gate (round 2, skeptic-final-2.md)

Reviewed head `21827f1c5cd3ac728ef79b2394e0f533209dd491`, base `fcdc6b5b0c55dd11f03748cf7a40c49fe9e49b5e` (resolved live).

### What I verified (with evidence)

- Cwd guard: `assert-cwd.sh` answered `READY`.
- Ticket CON-359 read from Linear, with the owner's comment of 2026-12-29 allowing the merge scripts to be changed. Read ticket.md, skeptic-final-1.md, the whole `lib/protected-paths.sh` and the diff `c1700af..HEAD` (matcher, design.md sentence, new test cases).
- Round 1 change request 1 (`./`, `//`, `/./` spellings inside a submodule): RESOLVED. The matcher drops empty and `.` segments, and P1, P2 and Q1 cover the spellings.
- Independent probe against git's own matching, 4000 random patterns accepted by `isPlainRelativeGlob`: where git matches a file below a submodule path, either the matcher reaches that path or git matches the gitlink itself. At head 17 candidates checked, 0 uncovered. Positive control with the c1700af library: 41 checked, 8 uncovered (for example `./**/?`).
- The new test file at head: 107 passed, 0 failed. Against the base commit's scripts: 54 passed, 53 failed (including A2, B2, C2, C4, D2, E2, F3). Against the c1700af scripts: 99 passed, 8 failed (the new P1 spellings). AC2 and AC3 hold.
- Gate `test`: `run-gate.sh` answered `REUSED` for commit 21827f1; the log ends `200 of 200 files passed, 0 failed, 0 not run`, `exit status: 0`. Spot check: fresh run, 200 of 200 passed, `SPOT-CHECK PASS test`.
- AC1: my `git grep` over `core/scripts`, `core/roles`, `core/laws` and `lib` for git comparisons without the option found messages and comments, `squash-branch.sh` (excepted by the ticket), and calls that no merge decision rests on (the base-worktree status in `cleanup.sh`, the single-file ticket checks, the archive-directory listing in `stack.sh`, follow-up triage, the UI).
- AC4: the eight changed scripts differ from their `scripts/concertino/` copies only by the sync header line.
- No gate is loosened: the change adds the option and adds matches. Git's own pathspec result is kept as it was.
- UI review: none configured.

### Verdict: CONFIRM

### Non-blocking notes

- One edge stays unmatched: a submodule whose own path contains brackets (for example `v/[1]`) with a literal pattern pointing inside it (`v/[1]/k`). `protected_pattern_reaches` reads `[1]` only as a class, while git also compares literally. Nothing inside a submodule matched on main, so this is no regression. A literal-equality arm on the segment would close it.
- The PR description should say that the `squash-branch.sh` gap stays open and is handed to CON-352.
- The clean-tree checks in `stack.sh` and `check-stack-readiness.sh` and the diffs in `check-gate-chain-change.sh` are covered by the source check only, as design.md records.
