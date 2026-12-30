## Context

The first attempt at this ticket described its rules in prose and was refused four times. The owner ordered: rules as
running code, replayed on saved logs, before design review. The rules are therefore **in the code**, not here.

Read, in this order: `lib/next/decide.js` (the rules), `lib/next/facts.js` (the state), `lib/next/done.js`,
`lib/next/replay.js` with `lib/next/replay-explained.js`, and `docs/next-replay.md` (the results).

## Goals / Non-Goals

Goals and non-goals are `ticket.md`'s. Nothing drives a run.

## Decisions

- **One pure function.** `decide(state)` reads no file. `facts.gather` reads the log, git and the gate scripts and
  writes nothing. The replay builds the same state from a log, so both exercise one function.
- **Gate status is not copied.** Status comes from `gate-verdicts.cjs`'s `judge`. Whether a passing verdict still covers
  HEAD comes from `check-gate-verdicts.sh` (`STALE` lines), with a plain diff where that script does not look. Agents out
  and back come from `run-facts.cjs`; repeated verdicts from `verdict-repeats.cjs`; budgets from `resolve-speed.sh`.
- **No stored position.** Counters are counted from events on each call. An action's id carries the log position and
  commit it was named for; `done` accepts only evidence after that position.
- **Two small layers** for facts that are changing: `verdicts.js` (CON-328 adds rounds and finding classes) and
  `answers.js` (CON-339 verifies owner answers). Gate overrides are decided only by the gate module, so CON-339's
  verification arrives through `judge` without a change here. Neither ticket's rules are copied.
- **`finished`** is a run that ended, a `halt` answer, or both reviews passing on the code with no pull request yet.
  With a pull request, `next` says delivery is not covered.
- **An answer chooses only what its own question offered.** A sub-agent's question goes back to that sub-agent. The
  tokens (`extend-evaluator-gate`, `extend-final-gate`, `proceed-to-delivery`, `rework-after-split`, `halt`, and
  `next`'s own `retry-executor`, `retry-review`, `retry-problem`) are read only from the orchestrator's questions. An
  orchestrator question answered after an executor came back, other than follow-up triage, goes to the executor with
  the answer; the replay lists where runs did otherwise.
- **No recorded return.** A return is written by the usage hook, or by the orchestrator for `error` and `empty`. A hook
  that is off or did not fire leaves `wait`, whose inputs name the `agent.return` line to record when the call has
  returned. Nothing else is taken on that line: the next step still reads the commit, the tree and the verdict.
- **`done` judges the id it is given.** The id holds the action, the log position and the commit, which must be behind
  HEAD. `done` does not prove `next` issued it: a made-up id is judged by the same evidence after its position, marks
  nothing and is read by no gate.
- **Unknown is not a guess.** A commit that cannot be read, a gate script that did not run or a missing worktree raises
  `retry-problem,halt`, again while it lasts.
- **A passing review is not repeated for ever.** A passing verdict whose commit cannot be read, or that is reported
  stale although it read HEAD, raises a problem; one that stays stale over three passes raises `retry-review,halt`.
- **Parts not covered are answered first.** With the design gate not passed, or a pull request open and both reviews
  covering, the answer is "not covered" even while an agent or a question is outstanding there.
- **Slow speed** asks for the second final review only after a first `CONFIRM`, as the orchestrator does today. A
  first `REFUTE` goes to the executor. Where two reviews of one code both refuse, both reports go together.
- **A named gap: notes on a passing review.** `next` has no step for sending the executor back with the notes of a
  review that passed, which is what CON-328's "Fix before merge" list on a passing review asks for. It is most of the
  "bug in next" rows of the replay. CON-341 needs this step before `next` drives a run.
- **Two other "bug in next" kinds stay** (a few steps each). A plan confirmed again is taken to add work, because a log
  cannot say whether it did, and that guess agrees with far more recorded runs than the opposite one. An answered
  question after an executor goes back to the executor, because an executor with nothing to do costs one run and an
  answer that needed work and was dropped costs the change.
- **`done` for an executor** asks for a new commit, except where the action only carried an answer and no refusal is
  waiting on a change.
- **The log is untrusted.** A value from it enters a command or git only through `lib/next/safe.js`: held to a strict
  shape, or refused by name as a `raise`. Commands also come as argument lists. A commit must be a hex id, and git
  reads it after `--end-of-options`. Sentences that quote a log value are stripped of shell syntax.
- **The worktree is proven before anything runs in it.** `run.start`'s path, links resolved, must be a worktree the
  project lists and its `.git` file must point into the project's git directory; git there runs with `fsmonitor` off.
- **The gate script reads `head_sha` itself.** `facts` refuses to run it when any evaluator or final verdict since the
  last `run.start` states a `head_sha` that is not a hex commit id: the script drops repeated verdicts before it takes
  the latest, so the log's last line is not the one it reads. `facts` takes the covering verdict through the same
  helper. The script has no shape check of its own; hardening it is not this ticket.
- **A spent budget holds.** While a refusal that used up its rounds stands on unchanged code, no executor is sent:
  not after an executor that changed nothing, not for a dirty tree, and not with an answer to the budget question, which
  is a grant or nothing. An executor's own question is still answered to it, and rework the owner chose after split
  reviews is still done. A design `CONFIRM` after the last step buys no round either. One exception: a plan confirmed
  again after an owner let delivery proceed is built, since that answer was about the old plan.
- **Only a report in the run's record is handed on.** The log can name any file. A refusal without such a report is no
  verdict: it asks the executor for no change.
- **The worktree is on the run's branch**, or it is a problem: any worktree of the project would pass the other check.
- **A crafted object** (one with its own `toString` or `valueOf`) is replaced before anything reads it, and the answer
  is `raise`; the gate script is not run on such a log.
- **An override does not skip the evaluator.** After `proceed-to-delivery` on code the evaluator has not passed, the
  evaluator runs.
- **The rules are swept.** `test/next-sweep.test.js` drives `decide` with a model of a run over every short sequence of
  records and every outcome of following `next`, and holds each state to the order, budget, finished, raise and
  progress invariants. The file says what it leaves out.
- **The evaluator first, also after an answer.** A final confirmation with no passed evaluator gate, and an answered
  question of the final reviewer on code the evaluator has not passed, lead to the evaluator. The answer goes along in
  the action's `inputs.answers` and is not repeated to the later skeptic.
- **`retry-problem`** repeats a review, passing or refusing, whose commit cannot be read. A problem in `run.start`,
  the worktree or a commit that is not an id stays until the record or the disk changes, and otherwise only `halt` ends it.
- **A change under `openspec` alone** counts as no code, so such a ticket ends in a question. Stated, not handled.
- **The replay states its guesses.** `INFERENCES` and `EXCLUSIONS` in `replay.js`; each sees only the log.

## The eight findings

Each gets a test on a made-up log, named `finding N`. Finding 7 (the mergeable check) is delivery, which `next` does not
cover: its line says so and a test shows `next` answering "not covered" after a pull request.

## Risks / Trade-offs

- [The replay agrees on about four steps in five] → every other step is grouped by kind in `docs/next-replay.md` with a
  category and a reason; an unmatched kind shows as unexplained. The reasons are judgements about old logs and several
  cannot be confirmed, which the list says.
- [`next` has no step for notes on a passing review] → listed in the replay as a gap; a later ticket that drives runs
  must close it.
- [CON-328, CON-339 and CON-330 land around this] → the two layers above; CON-330 removes other harnesses, and `next`
  takes the harness from `run.start`.

## Open Questions

None.
