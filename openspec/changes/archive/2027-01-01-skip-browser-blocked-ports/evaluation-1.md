## Evaluation Report — EVAL_CYCLES=0 (evaluation-1.md)

Reviewed commit 641c63f295e9c85f16d911da330d52557d995489 against base 6b921362dd819663e391163ecdf2ede9e77a1987. The worktree was clean.

### Phase 1: Spec Review — PASS
Issues: none

- No blocked port, default or configured bases: a listed port is at most 10080 and moves by 20000 or 40000, so the result is never listed and is at most 50080.
- Same ports per ticket id: pure arithmetic on the id and the bases.
- Unlisted ports are unchanged: only the two `case` lines (and `usable()` in `derivePorts()`) change a port.
- Neighbours: checked by hand. With one base, a moved port needs a ticket number about a full step away. With two bases, a step of 20000 could only collide for a base gap of 19041..20959, which is inside the 19000..21000 band that uses 40000.
- Port-in-use handling: not touched by the diff.
- All three tasks groups are done and match the diff. No `CONSTRAINTS` entries. No plan fixes (`plan-fixes.cjs list` printed nothing, exit 0). No scope creep.

### Phase 2: Code Review — PASS
Issues: none

- Gate `test` (`npm test`): `run-gate.sh` answered `REUSED` for commit 641c63f2. I opened the log (`.concertino/runs/CON-230/gate-logs/test-1798796402826-3643210.log` in the main checkout): 228 of 228 files passed, 0 failed, 0 not run, exit status 0, and it includes `test/blocked-ports.test.js` and `test/launchplan.test.js`.
- Blocked list: downloaded Chromium `port_util.cc` and Firefox `nsIOService.cpp` (current main). Chromium 81 entries, Firefox 83, union 83. The bash list and the JS set each hold exactly those 83.
- The port block is identical in `core/scripts/setup-worktree.sh` and `scripts/concertino/setup-worktree.sh`.
- Mutation check on a scratch copy of the tracked files, running `blocked-ports.test.js` and `launchplan.test.js` (89 tests). Unmutated: 89 pass, before and after.

| Mutation | Failing tests |
| --- | --- |
| bash list without 6679 | 16 |
| bash step 20000 changed to 1 | 12 |
| bash 40000 band removed | 7 |
| bash backend port not moved | 10 |
| JS set without 4190 | 1 |
| JS upper band edge `<= 21000` changed to `< 21000` | 1 |

- The test keeps its own copy of the list and works out the old port separately, so it does not take its expectation from the code under test.
- No dead code, no new input surface.

One of my own calls was refused by the agent guard (rule `in-place-edit`: a `sed -i` mutation in a scratch copy). I did the mutations with `git apply` patches, which is the route the refusal names. Nothing in the worktree was changed by either.

### Phase 3: UI Review — N/A
This project has no UI review configured.

### Overall: PASS

### Non-blocking Suggestions
- `lib/cli/init.js:174`, `config/concertino.schema.json:73` and the comment above `derivePorts()` in `lib/ui/screens/launchplan.js` state a short port formula that already left out the team offset before this change. They could be tidied separately.
