## Skeptic Report — design gate (round 3, skeptic-design-3.md)

### What I verified (with evidence)
- Spawn guard: `assert-cwd.sh` answered READY on the run's branch. `prior-reports.sh` answered `READY count=2`; `verdict-findings.cjs round` answered `ROUND 3`, `SINCE d01b9587`, `NOW 47a218e0`.
- `git diff <SINCE> <NOW>`: only `design.md` (D3's `refusedIn` sentence, three D5 rows) and `workflow-state.md` changed. `proposal.md`, `tasks.md` and the three spec deltas are unchanged.
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md` and the three spec deltas.
- Checked the new D5 rows against the code: `test-gate-in-isolation.sh` `real_snapshot` (lines 92-99, three `git` commands in a brace group), `fixture_bare` (line 126, used for the verdict at line 176) and `stack.sh` `lock_of` (line 279). All three match.
- Read `lib/gate-verdicts.cjs`, `refusedIn` in `lib/stack.cjs` (lines 133-157), `lib/verdict-repeats.cjs`, `dirtyReason` in `lib/gate-records.cjs`, the ticket-heading match in `lib/verdict-findings.cjs`, and the message sites in `check-gate-verdicts.sh`.
- The stack's review folder is under the main checkout's runs folder (`stack.sh` line 226), so stack reports do not dirty the stack's worktree.
- D5: `git grep` over `core/scripts` for git calls in substitutions, pipes and process substitutions; it finds the D5 rows themselves (positive control). One extra candidate, `config_hash` in `start-servers.sh`, already fails closed because that script runs under `set -euo pipefail`.

### Stated selection criterion
For what "clean" means (D1): "Why exactly this: reviewers write their reports and evidence in the change folder, and `workflow-state.md` and other planning files sit there untracked, so a plain `git status` is never empty. The rest of the change folder is what the stale check already ignores as not reviewed source."

For silent git failures (D5): "Rule: where a gate script's decision rests on a `git` command's output, a non-zero exit fails the check."

### Prior change requests
- skeptic-design-1.md #1: "D3 says the new rule covers "stack members, stacks" because they all ask `gate-verdicts.cjs`, but two readers in that module's orbit do not go through `judge`. [...] Required: D3 decides what `lastFinal` answers for a CONFIRM that does not count (as it already does with `CONFIRM_without_a_valid_report`), what `refusedIn` in `lib/stack.cjs` prints for it (today "without a valid report"), and tasks get a red-first test for the `stack.md` line."
  - `lastFinal` answer — RESOLVED (D3: `CONFIRM_that_does_not_count`).
  - `refusedIn` wording for that CONFIRM — RESOLVED (D3 states both sentences). The evaluator's `PASS` on the same line is a different case, request 1 below.
  - red-first test — RESOLVED (task 2.2a).
  - `untoldRefusal`, "a rebuild still does not tell it" — RESOLVED (the member's line now comes from `lastFinal`).
- skeptic-design-1.md #2: "D5's two lists are not complete [...] Required: add both to the table with a test each (or state why a failure there already refuses), and redo the search for process substitutions and `$(git ...)` inside `[ ]`."
  - `base_checkout` — RESOLVED (D5 row; task 3.1).
  - "changes nothing" `rev-parse` — RESOLVED (D5 row).
  - redo the search — RESOLVED (paragraph under the table).
- skeptic-design-1.md #3: "D2 adds `clean` and `dirty` to the fields `verdict-repeats.cjs` leaves out of identity. [...] Required: add a MODIFIED delta for `emit-write-status`, and list it under Modified Capabilities." — RESOLVED (`specs/emit-write-status/spec.md`; `proposal.md` lists it).
- skeptic-design-1.md #4: "The delta [...] says `emit-event.sh` SHALL record on every `verdict` event [...]. D2 says that for an auditor a failed measurement omits the field. [...]" — RESOLVED (D2 and the requirement both say not clean for every role, never refuses the event).
- skeptic-design-1.md #5: "D3 says "The one message in `check-gate-verdicts.sh`" [...] There are two [...] Required: reword both, and say so in D3." — RESOLVED (D3 says "Both messages").
- skeptic-design-2.md #1: "The D5 row for `test-gate-in-isolation.sh` points at the wrong reads [...] Required: rewrite the row to name `real_snapshot` (each of its three commands, since a brace group returns only the last status) and `fixture_bare`, with a red-first test for each that fails the script." — RESOLVED (two rows name both reads and all three commands; task 3.1 gives each row a red-first test).
- skeptic-design-2.md #2: "D3 on `refusedIn` can be read two ways [...] Required: state in one sentence which text each case prints (report problem; not clean or no record)." — RESOLVED (D3: report problem prints "CONFIRM without a valid report", good report without `clean: true` prints "CONFIRM that does not count").

### Criterion drift
Unchanged. Both quoted criteria are word for word those of rounds 1 and 2.

### Verdict: REFUTE

One narrow request. Everything else is sound enough to implement.

### Change Requests
1. [behaviour] D3 words `refusedIn` for a `CONFIRM` only, but that line is also printed for the evaluator gate. `refusedIn` runs `GATES.filter((g) => g.id !== 'design')` and appends `(verdict === g.ok ? ' without a valid report' : '')`, where `g.ok` is `PASS` for the evaluator. Input: an earlier stack of this delivery whose evaluator `PASS` has a good report and no `clean: true` (every `PASS` recorded before this change, or one given over untracked leftovers). `judge` now fails it, and the next stack's `stack.md` says "STACK-<n> evaluator gate: PASS without a valid report", which is false; the stack's skeptic is told to answer a report problem that does not exist. `lastFinal` cannot tell the two cases apart here, and no task covers it (2.2a is about the final gate's line). Required: D3 says the two sentences apply to `PASS` as well ("PASS that does not count" when the report is good), decided from the report check of that gate's own report, and task 2.2a adds the evaluator line to its red-first test.

### Non-blocking notes
- `workflow-state.md` in the change folder holds an absolute local path. Earlier archived changes track that file too, so this is not specific to this design, but the run's rule about published paths applies to it at delivery.
