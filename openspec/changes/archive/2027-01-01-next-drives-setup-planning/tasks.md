## 1. Rules

- [x] 1.1 `facts.js`: premise record, design-triage record, ticket change folder, design round limit; read records
      before the early return for a log with no `run.start`.
- [x] 1.2 `lib/next/plan.js`: setup and planning rules (design decisions 3 and 4); `decide.js` calls it; `safe.js`
      allows `write` ids.
- [x] 1.3 `done.js`: checks of design decision 5.
- [x] 1.4 `replay.js`: an answer with `part` is labelled by it; `docs/next-replay.md` unchanged.

## 2. Procedures and prompt

- [x] 2.1 `lib/next/procedures/<step>.md` for the seven steps, each 200 words or fewer, carrying the rules the
      deleted sections held (no change to what a plan contains); a test measures them and that each exists.
- [x] 2.2 `core/roles/orchestrator.md`: design decision 6, keeping edits outside those sections minimal; update the
      tests that pin prompt text; CLI help and README text for `next` where it says what is covered.

- [x] 2.3 Design decision 7: state file fields in the procedures, "This project" holds every rendered value, and
      the fold-in steps record `step-replan` and ask `next`.

## 3. Tests

- [x] 3.1 Unit tests for each rule, including that no answer gives an executor while the design gate is not passed.
- [x] 3.2 Stop and restart: for each setup and planning action (each write step, raise, wait answer, wait agent,
      each run, spawn skeptic design, finished), a fresh `next` process on the same record and worktree, also after
      partial work with no record, gives the same action; `done` refuses it until the evidence is there.
- [x] 3.3 A run from an empty log to the first executor, following `next` and `done`, with real scripts for
      records and verdicts; one for a design ticket with each outcome; one for a carried refusal.
- [x] 3.4 Extend the sweep to planning: never an executor before the design gate passed; following `next` ends in a
      question, `finished` or building in bounded steps.
- [x] 3.6 A replan, for `CONFIRM`, carried and override, each with and without a pull request: the next build action
      is the executor; after it returns with a result and no change it is not named again, the evaluator and then the
      final review are, and delivery only after both; an error return leaves it owed.
- [x] 3.5 Regressions named by the design review: placeholders still rendered; replan with the gate passed and a pull
      request open gets a design review; design questions in two batches, stopped between; `retry-step` after a
      failed setup check runs it again; 3 unaccepted records raise; a code edit during record-list raises.

## 4. Fixes from the design review

- [x] 4.1 (F1) The `premise` procedure says: after the fetch, and after the follow-up dispatch check where "This
      project" has one, set the ticket to *In Progress*. Test: the premise procedure holds the instruction.
- [x] 4.2 (F2) Keep the `persist-evidence.sh` and `evidence`-event commands in "The loop": all planning artifacts
      before each design skeptic spawn and after `fix-tasks` or `record-list`; `ticket.md` and `design-triage.md` on a
      `no-code` finish; repoint every reference to the old Phase 1 step 6. Test: the rendered prompt holds both
      commands and no reference to a deleted step.
