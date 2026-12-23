## Context

`core/roles/skeptic.md` GATE=design reads the ticket and planning artifacts only. Earlier reports already sit in the change directory as `skeptic-design-<M>.md` (numbered by `next-report-number.sh`). The orchestrator re-runs the gate with a fresh spawn and passes no report.

## Decisions

### D1. The skeptic fetches the reports itself; the orchestrator does not paste them

The first acceptance criterion says the round-2 skeptic's task input contains the round-1 report's full text. "Task input" is read as what the skeptic is given to work from, not the literal text of the spawn prompt. Pasting through the orchestrator was rejected: a model copying a report into a prompt can shorten or reword it, which is the failure this ticket is about, and nothing could check the copy. A script the skeptic runs as a required step reads the bytes from disk, so the refuted party is not in the path.

### D2. `prior-reports.sh <change-dir> <kind>`

- `<kind>` is `skeptic-design` only. Any other value fails.
- Matches `^<kind>-([0-9]+)\.md$` in `<change-dir>`, non-recursive, sorted numerically (so 10 follows 9). The match rule is the same as `next-report-number.sh`'s.
- Output on stdout: a first line `READY count=<n>`, then per report a line `===== BEGIN <path> =====`, the file's bytes unchanged, and `===== END <path> =====`. `count=0` is a success (round 1).
- Fails (`FAIL <reason>` on stderr, non-zero, nothing on stdout) on a missing or unreadable directory, an unknown kind, or a matching file that is unreadable or empty. All files are checked before anything is printed, so a failure never yields a partial list.
- A large output may be truncated by the harness's tool display. The role text tells the skeptic to then read every listed path in full with its file reader before going on.

### D3. Role text for GATE=design

Before looking for new problems, run the script. A `FAIL` is a `BLOCKER`. When count is above 0 the report must contain:

- `### Prior change requests`: one entry per change request in every prior report, quoted verbatim, marked `RESOLVED` (with the artifact line or evidence) or `UNRESOLVED`. A request holding several distinct arguments gets one disposition per argument. "No longer applies" is `RESOLVED` with the reason stated. A rebuttal in the artifacts is a claim to check, not a resolution.
- Any `UNRESOLVED` entry means `REFUTE`.
- `### Criterion drift`: compare the criterion now stated with the one recorded in the prior reports; name any change and rule `refinement` or `substitution`. `substitution` means `REFUTE` unless the new criterion is justified on its own and every prior argument still holds or is answered under it.

Every design report, round 1 included, has `### Stated selection criterion`: the criterion or axis quoted verbatim from the artifacts, or `none stated`. This is what a later round compares against, since the artifacts are overwritten between rounds.

The report template and the role text must say an orchestrator-supplied summary never replaces the script's output.

### D4. Orchestrator text

In Phase 1 step 5: do not restate, summarize or answer prior objections as a substitute in a design-gate spawn input. Context about what changed is allowed, stated as the orchestrator's claim. The other design-gate call sites already say "same procedure as step 5".

### D5. Design gate only

The final gate is not changed. Its `slow`-speed second skeptic is required not to see the first one's report, and the ticket's scope names `skeptic-design-*.md`.

### D6. Design-gate notes (round 1)

- A prior request an owner settled between rounds is `RESOLVED` only when the skeptic has read the recorded `escalation.answered` itself in the run's `events.jsonl` (main checkout), never on the orchestrator's claim.
- The script writes a newline before the `END` marker when a report has no trailing newline, and the test covers that case.
- When a prior report has no `### Stated selection criterion` section, the later round says the earlier criterion was not recorded; it does not rule "no drift".

## Risks / Trade-offs

- The disposition mapping is enforced by role instruction, not by a script that parses reports. Parsing free-form change requests would be fragile. This change guarantees the reports are retrievable verbatim by a deterministic step; it does not guarantee a model obeys the instruction.
- Reports are only in the worktree's change directory. A recreated worktree that lost uncommitted reports yields `count=0`; this is unchanged from today.
