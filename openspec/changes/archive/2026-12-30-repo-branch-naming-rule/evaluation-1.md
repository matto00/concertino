## Evaluation Report — EVAL_CYCLES=0 (evaluation-1.md)

Reviewed commit: a34378d23732cbe3a8b89652737991bf08d693e3, against base e525fc82aabba0f19818b60f75fbdbcf2ca174f6.

### Phase 1: Spec Review — PASS
Issues: none.

- Rule set: step 3 holds the rule and not the built-in format (`test/branch-naming.test.js`).
- No rule: step 3 is the old two lines. The template diff replaces exactly those lines with the block, which returns the same text; the test compares it byte for byte for all three harnesses.
- Four branch forms: `test/scripts/branch-naming.test.sh` (setup, squash, cleanup) and `test/reducer.test.js` (dashboard change name).
- Documented in `docs/config-reference.md` with helio's rule.
- Ticket checks: skipped jobs beside a green required check are covered by `test/ci-rollup.test.js`; the wrong-first-guess case is stated in the rendered step.
- Tasks are marked done and match the diff. No scope creep. `CONSTRAINTS` is empty.

### Phase 2: Code Review — PASS
Issues: none.

- Gate `test`: `run-gate.sh` answered REUSED. The stored log `test-1798625775340-2084340.log` shows `npm test` on commit a34378d, "199 of 199 files passed, 0 failed, 0 not run", exit status 0, and it ran both new test files.
- The rule is inserted after every other substitution, so its text is not expanded. The only role that holds it is the orchestrator, which is not embedded in the Codex TOML.
- The settings screen treats the `["string","array"]` type as read-only, as the design says.
- Invalid value: run in a scratch project with `"branchNaming": 7`, `concertino sync` runs `validate` first, exits 1 and writes nothing. The claim that `sync` renders the built-in format silently does not hold. No committed file makes that claim.
- No local paths in the committed files checked.

### Phase 3: UI Review — N/A
No UI review is configured.

### Overall: PASS

### Non-blocking Suggestions
- `lib/ui/reducer.js:476`: the chained `slice(0, -1).slice(1).pop()` expression is hard to read. `const p = run.branch.split('/'); run.changeName = (p.length > 2 ? p[p.length - 2] : p[1]) || null;` says the same thing.
