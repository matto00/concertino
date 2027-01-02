## Evaluation Report — EVAL_CYCLES=3 (evaluation-7.md)

Reviewed `0a731057fbea20ec19115bfc108dc6826493a977` against `521e732f15e44e5200ffb49bac525b6774e406b5`.

This round follows a driver ruling, not the owner's answer: escalation CON-289-1798834528982-aca617, `extend-final-gate` (`concertino verify` exit 10).

The ticket was read again from Linear, with its newest comment. It records the owner's decision to accept the limit ("Accept, state the limit"). The run log holds no escalation for that answer, so I could not check it with `concertino verify`; I judge against the ticket text as it now stands.

### Phase 1: Spec Review — PASS
Issues: none.
- Non-executable `.cjs` runs: met.
- Not executable, missing interpreter, wrong format: each fails by name. The exceptions are those the ticket's "Accepted limit" describes.
- The spec names the start failures that can still pass: done. The pull request must name them too; no PR exists yet, so that is a delivery step.
- `.sh`, `.js`, `.mjs` behave as before; the isolation environment and the launch are unchanged.
- `ticket.md` matches the Linear description.
- The change request of `skeptic-final-2.md` is done: any word with `=` after `env -S` is skipped as an assignment, and a word starting with `-` is not. The design and spec sentences it named are now true.
- Plan fixes (CON-370): F1 yes, F2 yes. Their cases are in `test/scripts/test-gate-in-isolation.test.sh` and passed.

### Phase 2: Code Review — PASS
Gate: `npm test` through `run-gate.sh`, reused (no code or test change since `7c799533`). Log `test-1798835378648-1349714.log`: 228 of 228 files passed, exit status 0, `test-gate-in-isolation.sh` 131 passed, 0 failed.

Mutation check: with the core-script change since `97c27dc8` reversed (`git apply -R`), the test file reports 129 passed, 2 failed (the `9X=1` case). Restored. The rendered copy differs by its banner only.

Probes on the real helper: a missing name after `9X=1`, with and without `-i`, fails by name; `-i A-B=1 bash` and `-i -u FOO bash` run; a Mach-O header fails as not run.

Issues: none.

### Phase 3: UI Review — N/A
Issues: none.

### Overall: PASS

### Non-blocking Suggestions
- PR description: name the limit as the ticket does, plus "a file bash does not take for binary", as the spec does.

### Side effect of this review (not a finding on the change)
One of my probes was a file starting with the `MZ` magic. This machine's `binfmt_misc` hands such a file to Wine, which updated the existing `~/.wine` prefix, wrote `wine-extension-*.desktop` files in `~/.local/share/applications` and updated `~/.local/share/mime`. I stopped the processes it started. Nothing was removed or reverted; that is for the owner to decide.
