## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- Read ticket.md, proposal.md, design.md, tasks.md, specs/ticket-queue/spec.md and the source design
  `docs/superpowers/specs/2026-12-28-queue-design.md`. `prior-reports.sh` printed `READY count=0`. HEAD is 183a72e;
  only the change dir is untracked.
- Read `lib/ui/run-terminal.js` (`computeRunEnd`), `lib/ui/reducer.js` (`deriveStatus`, the `run.override` fold),
  `lib/ui/store.js` (`readAll`), `lib/cli/fleet.js`, `lib/cli/gitignore.js`, `bin/concertino`,
  `core/scripts/follow-up-policy.cjs`, `lib/ui/session.js` (`writeOverrideEvent`), and sections 1, 8, 10 and 11 of the
  fleet-driver skill.
- Folded this repo's real run logs, read only, with the worktree's `store.readAll` and `reduce` with no windows.
  Of 128 run dirs, 11 have no logged end. Among them: CON-134 (silent 3071 h) and CON-87 (3494 h) read `unknown`;
  CON-141, con-79, CON-191 and TICKET-6 have no `run.start` at all; CON-157 reads `needs-you` 134 h old although
  `c31bb70 CON-157 ...` is on main.

### Stated selection criterion
Source design, "Approaches considered", picked row: "Simple to read, cannot drift. Changes must go through the CLI".
design.md names its authority as: "The ticket's Done when and Must not are binding."

### Verdict: REFUTE

The overall shape (intent-only file, states derived on read, separate core and CLI) is sound. Four points in D2-D4
would give wrong states or a stuck queue and need settling in the artifacts before execution.

### Change Requests

1. **D4/D5: "live run" is undefined, and stale runs are only half handled.**
   - `computeRunEnd` reports "not complete" for any log without a terminal `run.end`, including logs with no
     `run.start` (CON-141, con-79, CON-191, TICKET-6 here). As written, `add` refuses those as "running" permanently.
     Define live: which events make a run live, and how case-differing dirs merge.
   - A queued ticket whose last attempt crashed or was abandoned (no `run.end`) reads `running` for ever. It is never
     `ready`, `next` never claims it, and `add` refuses it. The 12 h rule only frees the lane, not the ticket.
     Decide what such an entry reads and how it gets unstuck (the existing `run.end status:"abandoned-stale"` marker,
     skill section 8, is one route; if so the reason line and the skill must say it). Cover `add` on such a ticket too.
   - "`needs-you` always counts" never expires. The reducer returns `needs-you` for an unanswered escalation, and also
     for a last verdict of `BLOCKER` (which has no "open question" to show). Two abandoned runs of either kind stop
     `next` permanently at the default 2 lanes, which is exactly what the silent-run rule says it prevents. Give the
     rule an age bound or a named escape, and give the reason text for the BLOCKER case.
   - State that `landed` is applied before busy counting and listing for runs that are not in the queue too (CON-157
     here). D4 currently says only that "live tickets" include them.
   - Add spec scenarios for the silent running and stale needs-you cases; the delta has none.

2. **D3(c): `run.override` must not mean merged.** It is the dashboard's "mark done" (`d`), offered on FAILED rows, so
   it dismisses a run whose work did not merge. The reducer also never clears `run.override` on a later `run.start`,
   and D3's re-run exception covers only commits. So a dismissed failed ticket reads `landed`, its `after` dependents
   become `ready`, and it cannot be queued again. The ticket and the source design give two merge signals (delivered
   end, commit title). Drop (c), or show a justification that survives the failed-run case (for example a state that
   only hides the run from the listing and does not satisfy `after`).

3. **D3(b): matching anywhere in the subject produces false `landed`.**
   - "Known limit, accepted from the source design" is not true: the source design has no such sentence. It says "a
     commit title on the base branch names it" and must accept several tickets. This is the planner's choice.
   - This repo's history already has mention-only subjects, for example
     `CON-45: sync scripts/concertino/ to match core/scripts/ (CON-22 drift)`. A false `landed` releases an `after`
     wait (two colliding tickets get dispatched), drops a running ticket from the lane count, and makes `add` refuse
     the ticket with no override.
   - Either narrow the rule to the positions that name a PR's tickets (for example a leading id list, plus whatever
     batch title form you can show is used) and test the mention case, or give a recorded way to overrule a false match.
   - A `#N` id, which the accepted id shape allows, matches GitHub's `(#N)` PR suffix. Exclude that suffix or `#` ids
     from title matching.
   - Say what happens when neither `refs/remotes/origin/<base>` nor `refs/heads/<base>` exists. "Whichever exist" then
     reads everything as unmerged, which the same paragraph rules out. It should be `merge_check_error`.

4. **D2: the lock can wedge every later write.**
   - A process killed between the `O_EXCL` create of `queue.lock` and writing pid/time leaves an empty lock. It has no
     dead pid, and "a lock is never taken from a live process", so no rule ever breaks it.
   - A process killed while holding `queue.lock.break` leaves that file, and nothing removes it.
   - Specify both (for example create the lock atomically by `link()` of an already written file, and a rule for an
     orphaned break file), and have task 3.1's kill test assert that a later write succeeds, not only that
     `queue.json` still parses.

### Non-blocking notes
- D6 `refused` is a stored outcome that decides the state. I read it as a dated record allowed by the source design
  ("The entry stays, with the reason"), but the spec should say so next to "SHALL NOT store any ticket state", since
  after the owner unparks, plain reads keep showing `held` until `next` reaches the entry again.
- D4/D5: say outright that an unlapsed claim counts as a busy lane, and add it to the claim scenarios.
- D6: give the `spawnSync` call a timeout.
- Multi-part escalations carry only `sub_questions`; reuse `fleet.escalationOf` for the reason text.
