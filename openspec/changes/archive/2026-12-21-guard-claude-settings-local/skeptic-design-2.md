## Skeptic Report — design gate (round 2, skeptic-design-2.md)

### What I verified (with evidence)
- Read ticket.md, proposal.md, design.md, tasks.md, the spec delta and skeptic-design-1.md. HEAD is 16aa531; the change dir is the only untracked content. No TODO or TBD.
- Read guard-paths.cjs, agent-guard.cjs, guard-shell.cjs, docs/agent-guard.md and the secretsRule block in lib/cli/render.js. I ran no probes this round and read no protected file.
- Round 1 CR1 (unresolved parent): closed by design decision 8 and the "Home directory and unresolved paths" scenario.
- Round 1 CR2 (globs under an unknown cwd): closed. `~` and `$HOME` are resolved in `cd`, and the last segment of an unresolved target is kept.
- Round 1 CR3 (home walks): closed. Walk and `rg` operands are expanded, with scenarios.
- Round 1 CR4 (`~/.claude/settings.json`): closed. Decision 9 gives reasoning specific to the home file and states the residual risk, which is enough for the AC6 ticket comment.
- Round 1 notes (Edit tool, symlinked directory, combined excludes) are in Risks. The `config/settings.local*` over-refusal was removed by decision 3.
- AC1-AC6 each map to a decision and a task. The impact list matches the code that has to change: `walkFindsProtected` tests only the entry name, `copyExempt` allows any directory destination, and `cd ~` currently sets cwdUnknown (guard-shell.cjs:661).

### Verdict: CONFIRM

The design is specific enough to implement and test. The items below do not change the approach.

### Non-blocking notes
1. Directory changes other than `cd` are not tracked: `state.cwd` is set only at guard-shell.cjs:661, and the `-C` of `env` is skipped as a wrapper flag. Env files are refused by name, so `pushd .claude && cat .env` is refused, but under this design `pushd ~/.claude && cat settings.local.json` and `env -C .claude cat settings.local.json` would be allowed (from reading the code). Preferably treat `pushd <dir>` like `cd` (and `env -C`/`--chdir` for that command), with tests. Otherwise list these forms as limits in docs/agent-guard.md (task 3.2) and in design.md Risks.
2. Decision 1 still gives `cd ~/.claude` as an example of an unknown cwd. Decision 8 resolves it. Decision 8 is the intended behaviour, so drop the example.
3. Decision 2 asks for a `.claude` mention in the code. Add a test for `cd .claude && python3 -c "open('settings.local.json')"`, where the mention is only in the `cd`. Decision 1's resolved-cwd rule should refuse it, as the env analogue is refused.
4. tasks.md lists 2.5 before 2.4. This is cosmetic.
