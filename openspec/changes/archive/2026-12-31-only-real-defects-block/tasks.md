## 1. Emitter

- [x] 1.1 Add `core/scripts/lib/verdict-findings.cjs` (design D2-D5) with tests, including: record with no path, two paths one bad, `..` and symlink escapes, another ticket's change, `specs/`, `ticket.md`, a role Markdown file, code, a missing file, evidence under runs, and persisted copies of a spec delta, `ticket.md` and a source file
- [x] 1.1b Its `round`, `snapshot` and `check-since` modes (D2a, D7) with tests: round unmoved by `BLOCKER`, a refusal with no `ref` or a missing report, `CONFIRM` and a second skeptic (first refuses, `workflow-state.md` and `tasks.md` are written, then the second asks: at round one and after a committed fix); two design refusals on one commit still count as two; the sibling case is red with the same-commit grouping removed (show it); `check-since` fails on an uncommitted spec delta, a committed `ticket.md`, a deletion and code, and passes on design and report edits
- [x] 1.1c Leave `round` and `tree` out of the repeat identity in `verdict-repeats.cjs`; test a `REFUTE` retried through the real emitter: one counted refusal, next review round 2
- [x] 1.2 Wire it into `emit-event.sh` in one place, after the lease release; reviews no longer require `category`, auditor does
- [x] 1.3 Update existing emit tests and fixtures; test that an old log without `round`/`findings` still passes the gate-verdict and merge-readiness readers
- [x] 1.4 Prove each refusal can fail (mutation)

## 2. Roles

- [x] 2.1 Record rendered word counts of all five roles before any role edit
- [x] 2.2 Skeptic and evaluator: D6 rules (the late-finding rule in the skeptic only), new emit line, report format with `Fix before merge`
- [x] 2.3 Orchestrator and executor: D7; budget text
- [x] 2.4 Record word counts after; no rendered prompt is longer (all harnesses)
- [x] 2.5 Update the rendered tracked copies the way the drift tests expect, from the worktree only

- [x] 2.6 The two rules of design D6 (false evidence; unconfirmed security or behaviour) in the shared finding rules, the late-finding exception and the executor's settling step; no prompt longer

## 3. Rounds

- [x] 3.1 Design default 2; remove the presets' skeptic round overrides; schema, init, examples, docs, tests
- [x] 3.2 Docs name the config line a consuming repo must change

## 4. Report and baseline

- [x] 4.1 `concertino report rounds` with tests, help and completion
- [x] 4.2 `docs/blocking-rule-baseline.md` from the saved logs, totals only; defect figure from
  `.concertino/replay/helio-defects-2026-12-29.txt` in the main checkout (read only; the driver compiles it); write `pending` meanwhile, and the orchestrator does not start the final review while it says `pending`

## 5. Replay (orchestrator)

- [x] 5.1 Replay HEL-547, HEL-1840, HEL-1936, HEL-2221 (design D10); record refused or not
