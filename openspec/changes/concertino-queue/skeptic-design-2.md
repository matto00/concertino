## Skeptic Report — design gate (round 2, skeptic-design-2.md)

### What I verified (with evidence)
- Spawn-cwd guard: `assert-cwd.sh` printed READY on branch feature/queue-per-project/CON-333. HEAD is 183a72e; only the change dir is untracked.
- `prior-reports.sh` printed `READY count=1`; I read skeptic-design-1.md in full.
- Read ticket.md, proposal.md, design.md, tasks.md, specs/ticket-queue/spec.md and the source design `docs/superpowers/specs/2026-12-28-queue-design.md`.
- `lib/ui/run-terminal.js`: `computeRunEnd` treats any `run.end` other than `escalated` as terminal and a later `run.start` reopens, so the `abandoned-stale` route in D4 does end a dead run.
- `lib/ui/reducer.js` `deriveStatus` and `applyEvent` (run.override, escalation cases), `lib/ui/session.js` `writeOverrideEvent`, `lib/cli/fleet.js` `escalationOf`, `resolveRoot`, `lib/cli/gitignore.js` (`STATE = '/.concertino/*'`, `exposedWorkingState` probes three directories), and the fleet-driver skill sections 1, 8 and 11.
- Checked the D3 naming rule against 400 subjects of this repo's history: leading id lists, `Merge pull request #N from .../CON-100`, `Merge branch 'worktree-agent-...'` (names nothing). The spec's mention-only example is not a match under the rule.
- Walked the D2 lock through: kill before link (only a temp file), kill while holding (dead pid, taken over), stale listing after lower files were removed (re-list sees the higher number and restarts), empty or unreadable lock (dead). No killed-process state wedges a later write.

### Stated selection criterion
design.md: "The ticket's Done when and Must not are binding." Source design, picked row: "Simple to read, cannot drift. Changes must go through the CLI".

### Prior change requests
- skeptic-design-1.md #1, argument "Define live: which events make a run live, and how case-differing dirs merge" — RESOLVED (D3 "Run of a ticket": merged case-insensitively in time order; live needs run.start or an open escalation).
- #1 "A queued ticket whose last attempt crashed or was abandoned ... Decide what such an entry reads and how it gets unstuck ... Cover `add` on such a ticket too." — RESOLVED (D4 "Unsticking a dead run": stays running, reason names `abandoned-stale` and skill section 8, `add` refused with the same hint).
- #1 "`needs-you` always counts never expires ... Give the rule an age bound or a named escape, and give the reason text for the BLOCKER case." — RESOLVED (D4: over 12 h does not count for running or needs-you; BLOCKER reason text in D4.2).
- #1 "State that `landed` is applied before busy counting and listing for runs that are not in the queue too" — RESOLVED (D4.1).
- #1 "Add spec scenarios for the silent running and stale needs-you cases" — RESOLVED (spec scenario "Silent run").
- #2 "`run.override` must not mean merged ... Drop (c), or show a justification" — RESOLVED ((c) dropped; D3 "dismisses a run but never means merged"; spec scenario "Dismissed run").
- #3 "\"Known limit, accepted from the source design\" is not true" — RESOLVED (the claim is gone).
- #3 "mention-only subjects ... Either narrow the rule to the positions that name a PR's tickets ... and test the mention case, or give a recorded way to overrule" — RESOLVED (D3 "Naming is positional"; spec scenario "Mention only"; task 3.2).
- #3 "A `#N` id ... matches GitHub's `(#N)` PR suffix" — RESOLVED (D3: `#` ids never matched in titles).
- #3 "Say what happens when neither ref exists ... It should be `merge_check_error`." — RESOLVED (D3 last paragraph).
- #4 "A process killed between the `O_EXCL` create ... leaves an empty lock" — RESOLVED (D2: written to a temp file and linked; unreadable or empty counts as dead).
- #4 "A process killed while holding `queue.lock.break` leaves that file" — RESOLVED (no break file in the numbered-lock design).
- #4 "have task 3.1's kill test assert that a later write succeeds" — RESOLVED (task 3.1 and spec scenario "Write is interrupted").

### Criterion drift
Unchanged.

### Verdict: CONFIRM

### Non-blocking notes
1. Claimed entry with no run yet: D4 makes it `running` and says an unlapsed claim counts as busy, but D5 says "Busy = listed live tickets that count" and D4 does not say whether such an entry is listed with the live tickets (unnumbered) or in the planned numbering. Settle it in code and docs: AC 1 reads best with it listed among running tickets, and `busy` must include it (the spec requirement already says so). Test that `next` with lanes=1 and one unlapsed claim exits 3.
2. A ticket whose run ended `failed` reads `ready` and `next` can claim it again at once. The skill should tell the driver to set a hold on a ticket it does not want retried, or an unattended night can loop on it.
3. `landed` is applied first, so an escalation raised by a still-live lane after its delivered end or merge commit (post-merge teardown) shows as `landed`, not `needs-you`. Say so in docs/queue.md, or list such a run as needs-you.
4. A ticket reopened after its commit reached the base branch cannot be queued again (`add` refuses landed; there is no override). Document it as a limit.
