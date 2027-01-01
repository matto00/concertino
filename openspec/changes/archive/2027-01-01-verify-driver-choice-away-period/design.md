## Context

`verify` judges a driver line in `withoutRecord` -> `delegated`: either the option set matches a policy rule, or `internalRefusal` finds nothing against a marked question. Away is judged only by `lib/ask/away.js` `state`, which looks at the newest opening and at the present moment. The rendered script in a consumer project cannot require `lib/`, so the shared rules must live under `core/scripts/lib/`.

## Goals / Non-Goals

**Goals:** `verify` accepts a marked choice only from inside a real away period; one copy of the away rules.

**Non-Goals:** stopping a forger who writes a time inside a real period, or who edits or deletes log lines; checking verdicts, topology or `away_since` in `verify`.

## Decisions

1. **Two shared pieces in `answer-verify.cjs`**, moved out of `away.js`, not copied:
   - *the opening*: an answer id opens away only when `verify` says `owner`, the option is `start-away` and there is no note; its start is the transcript's time.
   - *the ends* of the period started by `id` at `since`: `since + 12h`; the first `away.closed` line of the away log with `t >= since`; the first owner answer line, in the away log or any run log, of another id with `t > since`; the first `start-away` answer line of another id that stands after the opening's own line in the away log, at that line's `t`. The last one is today's newest-only rule seen from the past: such a line stops `state` from being away whether it verifies or not, so it is not verified.
   `away.js` `state` is rewritten on top of these and stays as it acts today: it takes the newest opening and counts any close or owner line, whatever its time. It keeps its own log readers (`lib/ui/store`), so `rule` and `away` act as before. `LIMIT_MS` stays exported from `away.js`.
2. **A period for a past time.** Every `start-away` answer line in the away log whose opening verifies gives one period; a later line ends an earlier period by the fourth end and does not take back the time before it. A choice at `t` is accepted when `since <= t < earliest end`: at the start it counts, at any end it does not.
3. **Which lines are checked.** Only rulings that pass through `internalRefusal`, that is, those whose options match no policy rule. Every driver line of the escalation must be inside a period, matching the existing `every`. A line whose `t` is not a finite number is refused. Policy rulings keep their path untouched.
4. **Reading, fail closed.** `verify` reads with strict readers: the runs folder must list, and each `events.jsonl` that exists must read; any other error makes the result a mismatch (`it could not be checked`). A missing away log means no period. The caller's `configDir` is passed on to the inner `verify` of an opening. The away log's name is defined once, in `answer-verify.cjs`, and `lib/ui/store.js` takes it from there. A damaged line is skipped, as everywhere else.
5. **No recursion.** Verifying an opening passes an internal option that leaves out the away check for that inner call. A driver result never opens away, so nothing is accepted by leaving it out.
6. **Transcripts.** An opening is verified against Claude Code's transcript, like every owner answer. Once the transcript is gone, the ruling reads as a mismatch. This follows "when the away periods cannot be read".

## Risks / Trade-offs

- A run log pruned after the period takes its owner answer with it, so the period reads longer (never past 12h). Only a line written by hand can use that; stated in the docs.
- The owner answers a form between `rule`'s check and its write: `verify` now refuses that ruling. Rare, and the question is then raised again.
- `register` refuses to open a form over an id that does not verify, so a refused driver line sends the raiser to raise the question again, as for any other mismatch.
- CON-345 edits `lib/ask/`; only `away.js` `state` and its imports change here.
