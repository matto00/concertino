## Skeptic Report — design gate (round 2, skeptic-design-2.md)

### What I verified (with evidence)
- Read skeptic-design-1.md, ticket.md, proposal.md, design.md, tasks.md and the spec delta. HEAD is 09946cbd8dfd03f3cfa3e51899b905e00afb431c; only the change dir is untracked.
- I ran the proposed content rules against this worktree's manifest. `digest` equals the aggregate of `files`. `cleanup.sh` differs from the recorded hash, but the hash matches the committed blob at a2d9452. `prior-reports.sh` is on disk, committed and unrecorded. No untracked core render is missing from `rendered`, no `rendered` path is absent, and the file lists itself. So the design is green on arrival, with notes (task 2.1 is achievable).
- `pr-ci.yml` uses `fetch-depth: 0`, and CI has no manifest, so the content half is skipped there.
- `computeInstrumentationManifest` is at lib/cli/emit.js:391 and is not exported, so task 1.1 is needed.
- setup-worktree.sh (lines 313-340 of the core file) refuses a `rendered` path that is absent, as design decision 3 says.
- Round-1 requests: 1 and 3 are resolved by decisions 3 and 5. Request 2 is resolved in design.md and the spec delta, but not in proposal.md (request 1 below).

### Verdict: REFUTE

The approach is sound. The artifacts still contradict each other in three places. All three are text fixes.

### Change Requests
1. proposal.md, "Impact": "A checkout whose manifest is stale (pulled or edited without `concertino sync`) now fails `npm test`". This is the round-1 behaviour. Design decision 3 and the spec say staleness from a pull is a NOTE with exit status unaffected. Rewrite it to say that only unexplained drift fails. "that it matches the rendered tree" under "What Changes" should be qualified the same way.
2. design.md decision 3 and spec delta: a deleted or renamed rendered script is classed both ways. "Expected staleness" includes a "missing script whose recorded hash is a committed version" (NOTE), and "Unexpected drift" includes "a `rendered` path does not exist" (fail). Sync puts every script it writes into both `files` and `rendered`, so a script that git deletes after a sync hits both rules, and the NOTE for a missing script can never be the outcome. Choose one. Either (a) keep the failure, because setup-worktree.sh really does refuse such a manifest: then remove "missing" from the NOTE class, say in Risks that a merge which deletes or renames a tracked rendered file fails the gate until a sync, and narrow the spec's "staleness that git alone explains" wording to match. Or (b) make a `rendered` path that git deleted a NOTE. Task 1.3 needs a mutation case for the chosen outcome.
3. Spec delta: the existing requirement "The failure message states the remedy and does not invite a hand-edit" says that when the check fails "for any reason" it must tell the reader to commit the render. The new requirement puts the manifest inside "the rendered-script drift check" and says a failure SHALL NOT tell the reader to commit the manifest. Add a `## MODIFIED Requirements` entry that limits the existing remedy to script drift (or words it so both hold). Note that today's message text is printed by `run_drift_check`; the manifest function needs its own.

### Non-blocking notes
- `git log --all` does not reach commits that only the reflog holds. A hash synced from a commit later squashed away would fail rather than note. The remedy clears it.
- `git check-ignore` also honours `.git/info/exclude` and global excludes, which can hide a removed `.gitignore` line locally. CI still catches it.
