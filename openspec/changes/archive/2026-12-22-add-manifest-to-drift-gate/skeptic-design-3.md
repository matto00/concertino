## Skeptic Report — design gate (round 3, skeptic-design-3.md)

### What I verified (with evidence)
- Read skeptic-design-1.md and skeptic-design-2.md, then ticket.md, proposal.md, design.md, tasks.md and the spec delta. HEAD is 09946cbd8dfd03f3cfa3e51899b905e00afb431c; `git status --short` shows only the change dir.
- Round-2 request 1 (proposal contradicted decision 3): resolved. "Impact" now says only unexplained drift fails and older committed hashes are a note.
- Round-2 request 2 (deleted script classed both ways): resolved. Decision 3 keeps the failure through the missing-`rendered`-path rule, "missing" is gone from the NOTE class, Risks records the merge delete/rename case, the spec note is limited to a script present on disk, and task 1.3 has the mutation case.
- Round-2 request 3 (remedy requirement contradicted the manifest message): resolved. The delta has a `## MODIFIED Requirements` entry whose heading matches the existing spec requirement and limits it to rendered-script drift.
- `openspec validate add-manifest-to-drift-gate --strict`: "Change 'add-manifest-to-drift-gate' is valid".
- `git check-ignore -v` matches `.gitignore:16`; `git ls-files` on the manifest returns nothing.
- Green on arrival, recomputed against this worktree with a read-only script: `digest` equals the aggregate of `files`; `cleanup.sh` differs from its recorded hash, which is a committed version (note); `prior-reports.sh` is unrecorded and committed with its current content (note); no recorded file is gone; `rendered` lists itself; no listed path is absent; no untracked core render is unlisted. No rule fails, so task 2.1 is achievable without a sync.
- `computeInstrumentationManifest` (lib/cli/emit.js) is not in `module.exports`, so task 1.1 is needed. The existing gate's `run_drift_check` prints its own remedy, so a second function with its own message is workable.
- Scope: AC3 is covered by tasks 1.1 to 1.3; AC1, AC2 and AC4 are stated as already met. No schema, API or role change beyond the one export and the spec delta.

### Verdict: CONFIRM

### Non-blocking notes
- The existing requirement "The repo's own test suite fails on rendered-script drift" says a file under `scripts/concertino/` with no core counterpart "SHALL therefore be out of scope by construction". Its context is the byte comparison, and the new ADDED requirement covers the manifest by name, so the intent is clear. A few words limiting that sentence to the comparison would remove the apparent conflict; the test script's header comment (lines 5-7) says the same and could be qualified when the function is added.
- proposal.md "What Changes" says "no drift that git history cannot explain". A rendered path deleted by a merge is explained by git and still fails; "Impact" and design Risks state this correctly.
