## Evaluation Report — EVAL_CYCLES=2 (evaluation-4.md)

Reviewed `9fb3f306d58fafd20d2a720020c431ea4733a0f2` against `521e732f15e44e5200ffb49bac525b6774e406b5`.

The code passes. The one blocking finding is a sentence in the spec delta, fixed by a one-line edit. This report replaces an unrecorded PASS draft numbered 3, which no verdict event refers to.

### Phase 1: Spec Review — FAIL
Issues:
- The spec scenario "Wrong-format binary" promises more than the code does (finding 1).
- Otherwise met: a non-executable `.cjs` runs; `.sh`, `.js` and `.mjs` behave as before; the isolation environment and the launch are unchanged. Both change requests from evaluation-2 are done.
- The remaining limit (other `env` options, a name behind a quoted word or a `PATH=` assignment, an interpreter or wrapper that starts and then fails, a file bash does not take for binary) is stated in design, proposal and spec. As in evaluation-2, I judge it acceptable. It is short of a literal "never a pass", so the PR description should say so.
- The macOS behaviour of the failed-exec rule is reasoned, not tested, and the design says that.
- Plan fixes (CON-370): F1 yes, F2 yes. Their cases are in `test/scripts/test-gate-in-isolation.test.sh` and passed.

### Phase 2: Code Review — PASS
Gate: `npm test` through `run-gate.sh`, reused for this commit. Log `test-1798810539884-913700.log`: 228 of 228 files passed, exit status 0, `test-gate-in-isolation.sh` 127 passed, 0 failed.

Mutation check: with this commit's core-script change reversed (`git apply -R`), the test file reports 119 passed, 8 failed (the wrong-format binary and `-i` cases). Restored. The rendered copy differs by its banner only.

False-failure probes of the new rule, on the real helper with bash 5.3: scripts with no `#!` that fail to start something from a function, a subshell, a command substitution, a sourced file, `eval`, an `EXIT` trap, `exec` in a function and a background job all report under their own paths and still PASS. The rule also matches when the helper is invoked by a relative path.

Issues: none in the code.

### Phase 3: UI Review — N/A
Issues: none.

### Overall: FAIL

### Change Requests
1. [contract] `openspec/changes/isolation-test-always-runs-target/specs/gate-chain-live-infra-classification/spec.md`, scenario "Wrong-format binary": "**WHEN** the target is an executable file the system cannot execute" disagrees with the code. Input: an executable file holding `XYZ\001\002\n\000\000\003\n` (no `#!`, no NUL before the first newline). The system cannot execute it as a binary, bash runs it as a script, and the helper records PASS with exit 127. The design already says such a file "counts as started". Replace the line with:
   `- **WHEN** the target is an executable binary that the shell refuses to execute`
   No code or test change is needed.

### Critical Path
- Make the one-line spec edit above. It is the only thing between this change and a PASS.
- Recommendation for the human: allow that edit and one more evaluation. Nothing in the code, the tests or the ticket's scope needs a decision. I first meant to record this as a `record` note under a PASS; the emitter refuses that class on a spec file, and my rules make a refused `record` finding blocking.

### Non-blocking Suggestions
- none
