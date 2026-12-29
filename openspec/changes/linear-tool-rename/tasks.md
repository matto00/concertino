## 1. Names and tool lists
- [x] 1.1 Add `core/scripts/lib/linear-tools.cjs` (names, role access, filing recogniser, matcher source) and register it wherever rendered scripts and guard libs are listed (including `checkGuardWiring` and the test fixtures that copy libs, so a missing require cannot make the hook exit 1)
- [x] 1.2 Remove the `linear` arrays from `adapters/claude-code/agents.json`; compose tool lists through one helper in `emit.js`, `diff.js`, `eject.js`

## 2. Rendered role text
- [x] 2.1 `render.js`: ticketProvider block (start-of-run check, read selection, UUID, status and comment shapes), `ticketRead` block, filing and policy-label wording for `CreateIssue`
- [x] 2.2 `core/roles`: remove literal names in `orchestrator.md` (step 1 and the sibling check), add `{{block:ticketRead}}` to evaluator, skeptic, auditor with small local edits
- [x] 2.3 GitHub and local renders name no Linear tool and differ from before only as in design decision 9; update the two render tests' github assertions
- [x] 2.5 State the harness-dependent presence rule (design decision 4) in the Setup, resume and sub-agent texts; test it on the rendered Claude Code, `.opencode` and `.codex` files
- [x] 2.4 Tool check on resume (`ticketToolCheckResume`), independent of the follow-up policy, with a test

## 3. Guard
- [x] 3.1 `agent-guard.cjs`: recognise the new filing calls and judge their shapes per design decision 6
- [x] 3.2 `lib/cli/agent-guard.js`: matcher from the module; sync, diff and doctor agree; doctor checks sample names (server `linear`, `claude_ai_Linear`, a UUID)

## 4. Tests, docs, copies
- [x] 4.1 Tests: module and rendered tool lists, no literal names outside the module, start-of-run text, guard shapes and prefixes, matcher matches them and is anchored; update existing tests
- [x] 4.2 Docs (`agent-guard.md`, `config-reference.md`, scripts README) and the fleet-driver skill line
- [x] 4.3 Update the checked-in `scripts/concertino/` copies for touched scripts only

## Standing Constraints

- [C1] Do not edit core or rendered stack.sh, lib/stack.cjs or check-merge-readiness.sh while CON-323 is unmerged; keep edits to files CON-323 touches small and local, no reflow
- [C2] Run tests once at a time under nice -n 19 with at most 2 workers
