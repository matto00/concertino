## Skeptic Report — design gate (round 2, skeptic-design-2.md)

### What I verified (with evidence)
- Spawn guard: `assert-cwd.sh` answered READY on the run's branch. `prior-reports.sh` answered `READY count=1`; `verdict-findings.cjs round` answered `ROUND 2`, `SINCE cac2e2c4`, `NOW af69739d`.
- `git diff <SINCE> <NOW>`: `design.md`, `proposal.md`, `tasks.md`, `verdict-worktree-state/spec.md` and `workflow-state.md` changed; `specs/emit-write-status/spec.md` is new.
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md` and the three spec deltas.
- Read `lib/gate-verdicts.cjs`, `lib/verdict-repeats.cjs`, `lib/verdict-findings.cjs`, `lib/next/verdicts.js`, and the relevant parts of `lib/stack.cjs`, `stack.sh`, `check-gate-verdicts.sh`, `emit-event.sh`, `lib/gate-records.cjs`, `lib/next/facts.js`, `lib/next/decide.js`, `cleanup.sh`, `test-gate-in-isolation.sh`.
- The new `emit-write-status` delta keeps all five existing scenarios of the requirement in `openspec/specs/emit-write-status/spec.md` and widens only the ignored fields.
- D5: `git grep` over `core/scripts/*.sh` for git calls in substitutions, pipes, tests and process substitutions. It finds the D5 rows themselves (positive control). One row does not match the code (request 1).

### Stated selection criterion
For what "clean" means (D1): "Why exactly this: reviewers write their reports and evidence in the change folder, and `workflow-state.md` and other planning files sit there untracked, so a plain `git status` is never empty. The rest of the change folder is what the stale check already ignores as not reviewed source."

For silent git failures (D5): "Rule: where a gate script's decision rests on a `git` command's output, a non-zero exit fails the check."

### Prior change requests
- skeptic-design-1.md #1: "D3 says the new rule covers "stack members, stacks" because they all ask `gate-verdicts.cjs`, but two readers in that module's orbit do not go through `judge`. [...] Required: D3 decides what `lastFinal` answers for a CONFIRM that does not count (as it already does with `CONFIRM_without_a_valid_report`), what `refusedIn` in `lib/stack.cjs` prints for it (today "without a valid report"), and tasks get a red-first test for the `stack.md` line."
  - `lastFinal` answer — RESOLVED (D3: `CONFIRM_that_does_not_count`; `write_attempt` prints the line for anything that is not `CONFIRM`).
  - `refusedIn` wording — RESOLVED as a decision (D3 names it); the sentence itself is muddled, request 2.
  - red-first test — RESOLVED (tasks 2.2a).
  - `untoldRefusal`, "a rebuild still does not tell it" — RESOLVED (`write_attempt` reads `lastFinal` over the whole delivery, so the rebuilt `stack.md` now carries the line).
- skeptic-design-1.md #2: "D5's two lists are not complete [...] Required: add both to the table with a test each (or state why a failure there already refuses), and redo the search for process substitutions and `$(git ...)` inside `[ ]`."
  - `base_checkout` — RESOLVED (new D5 row; task 3.1 gives each row a test).
  - "changes nothing" `rev-parse` — RESOLVED (new D5 row).
  - redo the search — RESOLVED for the two forms named (paragraph under the table). Request 1 below is a different site.
- skeptic-design-1.md #3: "D2 adds `clean` and `dirty` to the fields `verdict-repeats.cjs` leaves out of identity. [...] Required: add a MODIFIED delta for `emit-write-status`, and list it under Modified Capabilities." — RESOLVED (`specs/emit-write-status/spec.md`; proposal.md lists it).
- skeptic-design-1.md #4: "The delta [...] says `emit-event.sh` SHALL record on every `verdict` event [...]. D2 says that for an auditor a failed measurement omits the field. [...]" — RESOLVED (D2 and the requirement now both say: recorded as not clean for every role, never refuses the event).
- skeptic-design-1.md #5: "D3 says "The one message in `check-gate-verdicts.sh`" [...] There are two [...] Required: reword both, and say so in D3." — RESOLVED (D3 says "Both messages"; the two are at lines 175 and 386).

### Criterion drift
Unchanged. Both quoted criteria are word for word those of round 1.

### Verdict: REFUTE

### Change Requests
1. [behaviour] The D5 row for `test-gate-in-isolation.sh` points at the wrong reads, so the real silent-failure sites would stay. The row says "before/after `status`: two silent failures compare equal". `FIX_BEFORE_STATUS` and `FIX_AFTER_STATUS` are never compared; they are only printed into the transcript (lines 131, 171, 227, 239). What the script compares is:
   - `real_snapshot` (lines 92-99 and 186-188): `rev-parse --is-bare-repository`, `rev-parse HEAD` and `worktree list`, taken before and after. It decides `REAL_TRIPWIRE`, and `FAIL` exits 1.
   - `fixture_bare` (lines 126, 130, 170, 176): `rev-parse --is-bare-repository`, which decides `VERDICT`.

   How it fails: a `git` that exits non-zero and prints nothing gives the same empty text both times. The file runs under `set -uo pipefail` without `-e`, so nothing stops it; the tripwire and the bareness check both pass. Neither D5 list names these reads, and an implementer following the row would guard an unused value. Required: rewrite the row to name `real_snapshot` (each of its three commands, since a brace group returns only the last status) and `fixture_bare`, with a red-first test for each that fails the script.
2. [record] D3 on `refusedIn` can be read two ways: it says `refusedIn` says "CONFIRM that does not count" where it says "without a valid report" today, then "(both cases, one wording: the existing "without a valid report" text stays for a report problem)", which is two wordings. Required: state in one sentence which text each case prints (report problem; not clean or no record). `test/scripts/stack-review-reservations.test.sh:344` pins the current report-problem text.

### Non-blocking notes
- `stack.sh` `lock_of` (line 279) turns a failed `git hash-object` into `none`. Two failures then compare equal and `refresh_modules` could keep stale modules in the stack's worktree. It is an explicit fallback rather than a gate decision, and `stack.sh` is unchanged; adding it to D5, or to the "also left" sentence with the reason, would close it. Read from code, not probed.
