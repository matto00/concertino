## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- HEAD 09946cbd8dfd03f3cfa3e51899b905e00afb431c; only the change dir is untracked.
- AC1/2/4 are met on main: `.gitignore:16` ignores the manifest; `core/scripts/README.md:300` documents it. Scoping to AC3 is correct.
- `computeInstrumentationManifest` (lib/cli/emit.js:391) is not in `module.exports` (lines 482-491), so task 1.1 is needed. It hashes `.sh` files only, recursively.
- **The proposed check is red on the real tree today.** I recomputed the digest for this worktree and for the main checkout `/home/matt/Development/concertino`. Both manifests disagree with the scripts beside them on `cleanup.sh` and `prior-reports.sh`. The manifest mtime is 2026-12-22 13:47 -0800, older than the merges a7be188, b613176 and 09946cb that changed those files.
- The cause is structural. `scripts/concertino/` is tracked here (56 files) while the manifest is ignored and only `concertino sync` writes it. Git therefore updates the scripts without updating the manifest. setup-worktree.sh copies the main checkout's manifest into each new worktree, so the staleness is inherited by lanes that changed nothing.
- cleanup.sh (lines 950-980) skips its automatic sync when skipSync is set or another run is live, and hides sync failures behind a note. So staleness after a merge is routine, not exceptional.
- `/usr/bin/concertino` resolves to the main checkout's `bin/concertino`, and `resolve-core.js` renders from the `--out` worktree's `core/`. The design's worktree remedy therefore renders the right core.

### Verdict: REFUTE

The check itself is well shaped. The plan does not handle the state it will land in.

### Change Requests
1. design.md and tasks.md: account for the check failing on arrival. The capability spec already requires "Existing drift is cleared so the gate is green on arrival", and no task does that here. Add a task that refreshes this worktree's manifest before task 2.1, with the exact command (`--config=<main checkout>/concertino.config.json --out=<worktree>`), and a check that `git status` shows no unintended tracked changes afterwards (sync rewrites more than the manifest). State that the main checkout is also stale now and needs a sync after merge, and who does it (a follow-up note in the delivery report is enough; the lane should not do it itself if that is outside its bounds).
2. design.md Risks: state the recurring consequence accurately. "A checkout or worktree whose scripts changed without a sync" leaves out that a new worktree whose own scripts never changed fails because it inherits the main checkout's stale manifest, and that this follows every merge touching `core/scripts/**/*.sh` whenever the cleanup auto-sync is skipped or fails. Either record that this is accepted, with the reason, or change the design so inherited staleness does not fail unrelated lanes. Do not weaken the digest comparison silently; the spec delta must match whichever is chosen.
3. design.md decision 4: specify the remedy text the message prints. It has to work from a worktree with no config file (bare `concertino sync` is what the current spec delta names). For a worktree it should name the `--config=<main checkout>/... --out=<worktree>` form, and say that a stale manifest inherited from the main checkout is cleared by syncing the main checkout. Add a mutation-case assertion for that text.

### Non-blocking notes
- Task 1.3's "stops being ignored / tracked" mutations need a scratch git repository. Scrub inherited `GIT_*` variables there (lib/git-child-env.sh) so they cannot reach the real repository.
- `git check-ignore` also honours `.git/info/exclude` and the user's global excludes, which can hide a removed `.gitignore` line locally. CI still catches it.
- AC3 says "unexpected drift". If staleness from a plain `git pull` is judged expected, that bears on change request 2.
