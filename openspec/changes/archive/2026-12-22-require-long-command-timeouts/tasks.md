## 1. Rule

- [x] 1.1 Add the `longCommandRule` block to `lib/cli/render.js` (Claude Code wording, neutral wording for codex/opencode) per design decisions 2-5; verify every script name exists under `core/scripts/`.
- [x] 1.2 Place `{{block:longCommandRule}}` in all five `core/roles/*.md`; verify no unresolved placeholder in a synced consumer.
- [x] 1.3 Change the orchestrator's `await-sentinel.sh ... 900` example to 540 with the call timeout; verify with `git grep -n await-sentinel core/roles`.

- [x] 1.4 Reconcile `core/roles/auditor.md`'s tool-timeout text (merge-result section and no-retry guardrail) per design decision 8; verify by reading a synced auditor doc and by an assertion in 2.1.

## 2. Verification

- [x] 2.1 Add `test/long-command-timeouts.test.js` covering both spec requirements on synced consumers for claude-code, codex and opencode; verify it fails without the placeholders and passes with them.
- [x] 2.2 Demonstrate in a throwaway git repo under the scratchpad that `git commit` with a pre-commit hook sleeping longer than 120s returns in-turn when run with `timeout: 600000`; paste the output and exit code in the return.
- [x] 2.3 Run the full suite in chunks under `nice -n 19`, concurrency 2, checking load and memory between chunks; paste exit codes.
