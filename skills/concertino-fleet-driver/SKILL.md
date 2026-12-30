---
name: concertino-fleet-driver
description: Drive multiple concertino orchestrator runs concurrently from directly within a Claude Code session, without the concertino watch TUI. Use when a user asks to work a batch of tickets, run an epic end-to-end, or otherwise wants several concertino deliveries coordinated in parallel by the current session rather than one at a time or via the dashboard.
license: MIT
metadata:
  author: concertino
  version: "1.6"
---

Coordinate several concertino ticket-delivery runs at once as their **driver** —
the layer above the orchestrator that `concertino watch`'s TUI (fleet view,
launch pad, `NEEDS YOU` queue) plays for a human operator, replayed here as
Claude Code session discipline instead: `Agent` calls instead of tmux panes,
`SendMessage` instead of approve/deny keys, `gh pr checks`/`gh pr merge`
yourself instead of a merge-confirmation screen.

Every rule below exists because skipping it caused a real, specific incident in
production driving (helio, 2026-08-16/17 — one session, seven tickets, three
near-misses; 2026-09-07/09 — two nights, five lanes, 19 merged PRs, which
added §§11-15; a 2026-09-19 board audit of helio v0.8, which added §17; and
helio's 2026-12 file-length cleanup waves, which added §18).
This is not theoretical hardening; it is what actually broke.

---

## 1. Concurrency: hold a target count, never force a slot

**The order of work lives in `concertino queue`, not in notes.** `queue` shows
what runs, what comes next and why each ticket waits. Record a new ticket with
`queue add`, a reason to wait (a migration-number claim, a file shared with a
still-open sibling PR) with `--after` or `--gate`, and the lane count with
`queue plan --lanes N` (2 unless the user says otherwise).

When a lane is free, fetch the base branch, run `queue next` from the main
checkout and dispatch the ticket it prints straight away (the claim lapses
after 15 minutes). Exit 3 means there is nothing to start: it says why, so do
not fill the lane by hand. Set a hold (`queue set <ID> --hold "why"`) on a
ticket that should not be retried after a failed run, or it reads `ready`
again. You may add waits, gates and holds, and pass over an entry that is not
ready. **Ask the owner before you drop or reorder anything the owner placed**
(`by: owner`). Lanes only read the queue.

When a user explicitly overrides a wait ("launch it anyway, in parallel"),
follow the instruction, but brief the new orchestrator on the specific
collision risk before it starts (see §4) rather than launching it blind.

## 2. Relay pattern: sub-agents without SendMessage need you as the wire

The executor, evaluator, and skeptic roles do not carry a `SendMessage` tool —
only the orchestrator does. When one of them reports a finding directly to you
(because it has no other way to reach its own orchestrator), your job is to
**relay it verbatim, with full technical detail, to that ticket's
orchestrator** via `SendMessage`, not to summarize-and-move-on. The
orchestrator cannot act on a report it never received. Preserve exact numbers,
file paths, and root-cause reasoning in the relay — the orchestrator will
often need to make a downstream decision (spawn the next phase, resume with
specific change requests) that depends on those details.

## 3. Verify PR mergeability yourself before merging — never trust "clean merge expected"

**This is the single highest-value rule in this document.** An orchestrator
that asserts a PR is conflict-free based on shallow signals (commit-list file
names, a belief that a sibling ticket doesn't touch the same files) can be
wrong, and the failure mode is worse than an ordinary merge conflict: GitHub
cannot materialize a `pull_request`-triggered CI run's merge ref when the PR
actually conflicts, so the real test-gate jobs (`backend`/`frontend` in a
typical setup) **never even queue** — only separately-managed checks that
don't need a merge ref (CodeQL, a security-analysis workflow) go green. `gh pr
checks` on such a PR looks mostly-passing unless you know to notice the
specific jobs that are missing entirely, not just pending.

Hit twice in one day (HEL-412, HEL-703) driving helio. Both times the
orchestrator's own claim was wrong; both times independently checking caught
it before a bad merge.

**Before merging any PR, always:**

```bash
gh pr view <N> --repo <owner>/<repo> --json mergeable,mergeStateStatus
gh pr checks <N> --repo <owner>/<repo>
```

- `mergeable != MERGEABLE` → do not merge. See §5 for how to hand the
  conflict back for resolution.
- `mergeable == MERGEABLE` but the checks list is missing jobs you expect
  (e.g. only `CodeQL`/`Analyze` show, no `backend`/`frontend`) → the merge
  ref may have failed to materialize moments ago; re-check, and if the real
  gates never queue at all even after the conflict clears, treat it as
  suspicious rather than assuming they'll show up eventually.
- Only once the *specific* jobs you know are the real gates show `pass` do
  you merge. `gh pr merge --squash` on this repo's convention — never
  `--auto` (a repo with no branch protection merges `--auto` instantly on
  green, which defeats the point of watching for it).

## 4. Shared numbered resources: you are the coordinator until CON-123 exists

Concertino has no atomic claim mechanism for shared numbered resources (e.g.
Flyway migration numbers) as of this writing (tracked: CON-123). A fresh
worktree's "highest number in my checkout" check cannot see a number an
unmerged sibling branch has already claimed — that branch's file doesn't
exist in a checkout of the base branch yet. Until CON-123 ships, **you are the
ledger**: track every number claimed by every in-flight run, and when
dispatching a new orchestrator whose ticket needs one, tell it explicitly
which number is free and which numbers are already spoken-for by unmerged
siblings, don't let it derive the number itself from a filesystem check. Also
tell it the merge order this implies (a branch holding a lower number
generally needs to merge before one holding a higher number, or the higher
one may need to renumber).

Also brief on real file-overlap risk the same way: if two tickets you're about
to run concurrently are both going to touch the same file (e.g. both modify a
shared route file, or both extend the same auth flow), say so explicitly
before dispatch, including which specific functions/call sites are likely
contended. An orchestrator briefed this way can shape its own diff to
minimize the eventual conflict (see the AuthService `finishLogin` pattern
below) — one briefed blind cannot.

## 5. A real conflict needs context-aware resolution, not a blind merge

When you find `mergeable: CONFLICTING` (§3), do not resolve business-logic
conflicts yourself by hand, and do not have the orchestrator squash through
them blindly. Do a **local merge-check only** to see the shape of the
conflict, then abort and hand it back with the specifics:

```bash
git fetch origin <branch>
git checkout -b tmp-mergecheck origin/<branch>
git merge origin/<base>   # do NOT resolve — just see what conflicts
# note the conflicting files, then:
git merge --abort
git checkout <base>
git branch -D tmp-mergecheck
```

Send the orchestrator the exact file list and, if you can tell from the diff,
what each side's intent was — this is what lets its executor make the kind of
judgment call that actually held up in practice (e.g. HEL-703's resolution:
a replayed idempotent send must not consume a beta-tier cap unit, because the
model is genuinely never called for a replay — a fact only visible by reading
both tickets' actual code, not by taking either side of a text conflict). An
orchestrator that pre-planned its own diff to be conflict-resistant (writing
out the exact merge recipe during Planning, once it knows a collision is
likely — see §4) will resolve real conflicts fast and correctly when they
land; one that didn't will need more of your context to do the same.

If a warm executor stalls or dies mid-resolution (a very large accumulated
transcript is a plausible cause), a fresh spawn with the worktree's actual
`git status`/`MERGE_HEAD` state as its starting context can usually finish
cleanly — the git-level merge state persists on disk independent of any
agent's own memory.

## 6. Deploy pipeline: the script that "obviously" deploys may not be what runs

A project's manual deploy script (e.g. `infra/deploy-backend.sh`) can look
authoritative but not actually be what an automatic CD workflow invokes. If
CD is a separate hardcoded flags string in a GitHub Actions workflow file
(e.g. `--update-env-vars=...` baked directly into a `deploy-cloudrun` step),
a new environment variable added only to the manual script's config example
will silently never reach production via the automatic path. This bit twice
in one day (a missing `ANTHROPIC_API_KEY`, then a missing
`HELIO_OWNER_EMAILS`) before the pattern was recognized. When a ticket's
acceptance criteria says "set X in prod" or "deploy with Y configured,"
**trace the actual CD trigger path yourself** before assuming the ticket's own
post-deploy checklist points at the right file — grep the CD workflow's own
flags/env list, not just the manual script.

## 7. Escalation calibration: two tracks, applied consistently

- **Decide directly** (narrow, precedented, low product/architecture stakes):
  migration-number picks, `fold-in`/`standalone`/`discard` triage on a
  suggested follow-up, whether a disclosed pre-commit bypass is acceptable,
  whether to trust a self-correcting orchestrator's own re-verification over
  your first read.
- **Escalate to the human** (genuine architectural/product fork with real
  tradeoffs, or a new external dependency/vendor): a scope-widening decision
  that changes what "done" means, a new third-party service the ticket didn't
  already assume, a security-mechanism choice (MFA method, abuse-prevention
  strategy) with real cost/complexity tradeoffs between options. Present
  options with a stated recommendation, not an open-ended question — the
  human's job at this point is to pick or redirect, not to design from
  scratch.

Getting this split wrong in either direction has a cost: escalating narrow
decisions burns the human's attention on things they don't need to weigh in
on; deciding genuine forks yourself removes a choice that was actually theirs
to make.

### What you may record as your own ruling (CON-340)

On a lane's recorded escalation you rule only these, and only with a reason:

- follow-up triage (`fold-in`, `standalone`, `discard`);
- one extra round per gate per run (`extend-design-gate`,
  `extend-evaluator-gate`, `extend-final-gate`).

```bash
concertino rule <escalation-id> <option> --reason "<why>"
```

It is recorded as yours (`answer_source=driver`). Read the question first: the
command judges the options offered, not the wording. Everything else is the
owner's: ask them. A refusal means the owner must decide; do not work around it.
**Never record your own decision with `concertino answer`** (that records it as
the owner's). See `docs/driver-rulings.md`.

## 8. Known concertino tooling gaps to route around until fixed

- **CON-121** — `cleanup.sh`'s `other_runs_live()` check has no staleness
  bound: a run that ends on an unanswered escalation timeout stays "live"
  forever and silently blocks `concertino sync` for every subsequent run.
  Confirmed recurring (twice in one week as of this writing). Before assuming
  a "run X is still live" message is real, check whether it actually is:
  ```bash
  tail -5 .concertino/runs/<TICKET>/events.jsonl   # stale if the last event is old and terminal-looking (escalation.timeout, not run.end)
  ps aux | grep <worktree-path>                     # confirm no live dev-server process is actually attached
  ```
  If genuinely stale, unstick it by hand (do **not** wait for the fix to
  land):
  ```bash
  echo "{\"t\":$(( $(date +%s) * 1000 )),\"kind\":\"run.end\",\"project\":\"<project>\",\"ticket\":\"<TICKET>\",\"role\":\"script\",\"status\":\"abandoned-stale\"}" >> .concertino/runs/<TICKET>/events.jsonl
  ```
  If a live process **is** attached (a real dev server, an in-progress
  worktree), leave it alone — that's a true positive, not the bug.

- **HEL-657** (or your project's equivalent) — an openspec-hygiene pre-commit
  check that fires "complete but not archived" on every executor
  implementation commit, before the orchestrator's own later archive commit
  resolves it — expected and disclosed, not a real problem, but expect to see
  a `git commit -n` with a documented reason on essentially every cycle-1+
  commit in this workflow until it's fixed at the source.

- **CON-125** (or your project's equivalent) — concurrent evaluator/skeptic
  Playwright sessions can share one browser context and hijack each other's
  tabs mid-verification, including session/cookie loss. If a live-verification
  report mentions losing its tab or needing to re-verify, this is very likely
  why — not a defect in the change under review.

## 9. What "genuinely complete" means for you as driver

A ticket is not done when its orchestrator reports the PR is up — it is done
when: (1) you have independently verified real CI green (§3), (2) you have
merged and fast-forwarded whatever release branch actually deploys, (3) any
deploy-side configuration the ticket's acceptance criteria implies has been
traced and applied (§6), and (4) you have sent the "merged" confirmation back
so the orchestrator can run its own Phase 4. Treating the PR-created moment as
the finish line is the single most common way to let a real problem (an
unresolved conflict, a missing env var) slip through unnoticed.

## 10. A "waiting" completion is a stall — nudge it, never wait for it

This is the single highest-frequency failure in headless driving: **seven
occurrences across one two-session batch** (helio, 2026-08-26/27), every one
recovered by a nudge, none self-recovering.

An orchestrator ends its turn with a line like:

- "Executor resumed for cycle 2. Waiting for it to complete."
- "Waiting for the executor's response to the fix request."
- "Waiting for CI checks to complete before squash-merging."
- "I'll continue driving Evaluation ... as soon as it reports back."

Ending a turn is not waiting. Nothing wakes a subagent when its own child
finishes, so the run is dead until a human intervenes. Upstream this is
CON-140 / CON-146.

### The rule

When a task-completion notification arrives whose result text describes
*waiting, monitoring, or intending to continue* rather than a finished
outcome, **treat it as a stall and nudge immediately.** Do not wait to see
whether it resumes. It will not.

Terminal results read like outcomes — "merged as `abc1234`", "verdict PASS",
"escalating: need a decision on X". Non-terminal results read like intentions.

### Why you cannot automate this away

An external watchdog can *detect* a stall from `events.jsonl` (an
`agent.spawn` with no terminal record past a timeout) but cannot *act* on
one. A stalled orchestrator has ended its turn, so it polls nothing —
`concertino answer` and every other file-based channel reach only an agent
that is still running and blocked in-turn. The only things that can resume a
stalled subagent are `SendMessage` from its parent session and a human typing.
Both live inside a session; neither is available to an external process. That
is why this is driver discipline rather than tooling.

### The nudge that works

Send, to the stalled agent:

1. `RESUME — do not start over. Read workflow-state.md and continue from the
   phase recorded there.`
2. Quote its own yielding sentence back and name the failure explicitly, so it
   does not re-derive the situation from scratch.
3. Replace the rule with a *procedure*: poll inside your own turn — read
   `events.jsonl`, check the worktree with `git log` / `git status` / the
   change-dir artifacts; for CI use `gh pr checks <n> --watch`, which blocks
   in-turn and is the right tool.
4. Restate the standing constraints (models, escalation threshold, merge
   policy). A resumed agent has lost none of its context, but restating is
   cheap and it costs a whole cycle if one has drifted.
5. Where you can, hand it the state you already verified — PR number, head
   SHA, which checks are green — so it does not spend a turn re-deriving what
   you already know.

### Warning it in advance does not work

Across this batch every orchestrator was given an explicit, specific warning
about this exact failure mode in its spawn prompt — several also with concrete
polling instructions — and stalled anyway. Prose has now failed at four
escalating strengths (role doc ×8, a targeted doc fix, a bespoke per-run
warning, warning plus procedure). Budget for nudging as a normal cost of
driving; do not assume a better-worded brief removes it.


**One planned wait that is not a stall (CON-323).** A lane you started with
`STACK_HOLD=true` ends by reporting its ticket as offered; the run's last event
is `stack.offer`. Do not nudge it. In `concertino queue` an offered ticket still
shows as `running` and takes a lane for 12 hours. It is not dead: do not mark
its run `abandoned-stale`. If one was marked by mistake, its offer still counts,
so only hold it (`queue set <ID> --hold "offered"`); offering again does not
change what `queue` shows. A run that was dispatched again must pass its gates
and be offered again. When the tickets you want in one batch are
offered, start one orchestrator with `STACK=<T1>,<T2>,...` (bottom first; pick
tickets that touch different files, none reserved for the owner). See
`docs/ticket-stacks.md`.

## 11. Dispatch one orchestrator per ticket — never a queue to one lane

The orchestrator role is built around **single-ticket, single-worktree
delivery**. Its entire state machine is keyed to one run: `run.start`,
`.concertino/runs/<TICKET>/`, `workflow-state.md`, phase assertions,
`squash-branch.sh`, `cleanup.sh --phase4`. Handing one orchestrator a
multi-ticket queue makes it re-enter that machine repeatedly inside a single
context, and the context is what breaks first.

Measured on helio, 2026-09-07/09:

| lane shape | tokens |
|---|---|
| one ticket, long-lived lane | **630k** |
| three tickets, one lane | 369k and degrading |
| **one ticket, fresh orchestrator** (incl. a cold resume of a half-finished run) | **154k** |

A batch lane compacts around ticket two or three — and what it loses is exactly
the accumulated constraint knowledge that makes the *later* tickets good. A
fresh per-ticket orchestrator starts at zero and receives those constraints from
your spawn prompt, which is cheap and lossless.

Three further reasons, each observed:

- **Failure isolation.** A lane stopped by accident took its whole remaining
  queue with it. Per-ticket, that loses one run.
- **Staleness.** Long-lived orchestrators are precisely what goes stale (§10).
  A short-lived one has less turn surface on which to yield.
- **Reconstruction.** A replacement orchestrator, given only the ticket and the
  worktree, recovered a run whose `workflow-state.md` was **three phases stale**
  by reading `events.jsonl` — and did it for a quarter of the long-lived lane's
  token cost.

**So: `concertino queue` holds the order, not a lane and not your memory.** On
each merge notification run `queue next` (§1) and dispatch what it prints. That
is the loop, and it costs you one `Agent` call per ticket.

### The dispatch call, verbatim

Every orchestrator you dispatch uses exactly this shape (its prompt opens the
way `/concertino-deliver`'s does), with `<TICKET>` the ticket id as the
board writes it:

```
Agent({
  subagent_type: "concertino-orchestrator",
  name: "<TICKET>",
  description: "<TICKET> orchestrator",
  run_in_background: true,
  prompt: "TICKET_ID=`<TICKET>`. AGENT_MERGE_OVERRIDE=`unset`. SPEED=`unset`. Run the full ticket-delivery workflow end-to-end: Setup → Planning → Execution/Evaluation loop → Delivery → Post-merge cleanup. Surface any `ESCALATION`, `BLOCKER`, or final PR presentation back to me.\n\n<the constraints this lane needs from you, per §12>"
})
```

The shape matters because the Claude Code fleet pane links a lane to the
orchestrator driving it by matching the agent's type, its `name`/`description`
containing the ticket id, and the ``TICKET_ID=`<TICKET>` `` prompt prefix, so
a free-form dispatch shows as "driven here, no orchestrator seen" instead of
its live agent state. Keep `TICKET_ID=` first and backticked, and use the same
shape (prompt beginning ``TICKET_ID=`<TICKET>`. RESUME — do not start over``)
when you re-spawn a lane (§10, §16). Where concertino is installed as a
plugin rather than synced into the project, the type may carry a plugin
prefix (`<plugin>:concertino-orchestrator`); the pane accepts that too.

The exception is scale, not preference: a run of small mechanical tickets pays
60–70% orchestrator overhead (setup, planning artifacts, gate rounds, delivery,
cleanup) on each one. For a genuinely mechanical, cross-cutting, or urgent
change — a lockfile bump unblocking every lane, a release cut — do it yourself
directly and say so.

### Check the ticket before every dispatch (follow-up policy)

When the project sets `ticketProvider.followUpPolicy` in `concertino.config.json`,
a ticket that carries the parked label is never picked up by an agent. Before
**every** dispatch, re-dispatch and resume, run this from the main checkout:

```
node scripts/concertino/follow-up-policy.cjs dispatch "<TICKET>"
```

Queue and dispatch only a ticket for which it prints `PASS`. Any other result
(`REFUSED ...`, exit 1 or 3) means: do not dispatch, say so in your summary, and
leave the ticket alone. A failed read of the labels is a refusal too: it is not
"not parked". There is no override. The owner takes the label off in the tracker
when they want the ticket worked. Do not remove it yourself, and do not tell a
lane to ignore it. `setup-worktree.sh` runs the same check, so a refused ticket
gets no worktree, but a resume of a run already begun does not pass through it,
so for a resume this call is yours to make. When the project sets no policy the
command prints `PASS no follow-up policy is configured`, so it is safe to run
always.

The check applies just as much to a ticket you work yourself, without dispatching
a lane (the mechanical-change exception above): that path never runs
`setup-worktree.sh`, so the call is yours to make first, and a parked ticket is
not worked by you either.

## 12. Everything you assert to a lane is a claim it must verify

You will be wrong, and lanes will act on it. Across one batch the driver was
wrong **six times**:

- attributed an e2e race to a ticket before measurements existed (it was
  pre-existing, and reproduced at a *higher* rate on the prior commit);
- called a fix "one line" without reading the file — the conditional also
  wrapped a Load-more button, so the "fix" would have shipped a visible,
  focusable, dead control;
- amplified a false rationale from one ticket into a new one, raised its
  priority on that basis, and specified a verification target that passes
  *without* the fix;
- endorsed a guard whose mutation exercised a branch that cannot leak;
- handed an executor a citation mapping that was backwards;
- relayed a ticket's "plausibly one token" premise as a reason a fix would be
  tractable — it was 17 sites across 8 stylesheets.

**Every single one was caught by a lane checking rather than executing.** None
was caught by the driver re-reading its own message.

The mitigation is structural, not resolve: **brief every lane that driver
statements are claims to verify, and say so in the spawn prompt.** Then treat a
lane correcting you as the system working, not as friction. When it happens,
say so plainly and move on — a lane that has been thanked for correcting you
corrects you again.

## 13. Record the owner's answer durably, not just in a message

A ruling relayed by `SendMessage` exists only in a transcript. Twice in one
batch a decision shipped to production with **no durable provenance**: the run's
event log showed `escalation.raised` with no `escalation.answered`, and the
reasoning survived nowhere a later reader would look.

When the owner rules on an escalation:

```bash
concertino answer <TICKET> <answer-value> [--escalation-id <id>]
```

With several escalations open for the ticket the command records nothing, exits
1 and lists each open one with a command that names its id; run the one the
ruling is for. An answer to an older escalation must be passed on by whoever
records it: the run's own `--wait-only` loop only follows the latest one.

...**and** record the reasoning where the artifact lives — a ticket comment, the
PR body — not only in the relay. Say *why*, not just *what*: the value of the
record is that whoever later observes the consequence ("the Yellow focus ring
isn't yellow") closes it as an accepted decision rather than reopening it as a
bug.

Check this at close-out. One run finished with **three escalations raised and
zero answered**.

## 14. Verify your own instruments

The tools you use to watch the fleet lie in specific, learnable ways.

- **A background watchdog can report "completed" while still running** — that
  is the wrapper shell exiting, not the `nohup`'d process. Confirm with
  `kill -0 "$(cat watchdog.pid)"`. Trusting the notification once produced five
  concurrent watchdogs with stale lane maps.
- **The agent list's status text is a frozen label, not current activity.** A
  lane can read "Commenting on HEL-1046" while working something unrelated
  hours later. **The token count is the reliable identifier** — match it against
  each lane's last reported usage before acting on a row. Getting this wrong
  means stopping the wrong lane.
- **A running dev server may be serving another branch or an old build.**
  `start-servers.sh` checks what it reuses (cwd and a launch record of the code
  fingerprint), but a server you find by its port has had no such check.
  Confirm with `readlink /proc/<pid>/cwd`, or run `start-servers.sh` for that
  worktree, before anything is judged against it — including anything you put
  in front of the owner.
- **Use `scripts/concertino/watchdog.sh <tasks-dir> <lanes-file>` — do not
  rebuild this from prose.** It was reconstructed from scratch at least three
  times before CON-177 shipped it as a real, tested core script; every rebuild
  reintroduced bugs the previous one had already found. It already implements
  the two-signal design (a tight fleet-wide check, default 15 min, no
  transcript anywhere written; and a much looser per-lane backstop, default
  at least 3h — one mtime is wrong, because children write their own
  transcripts and a legitimate executor can run for hours), the lockfile
  singleton (never pgrep-and-kill, which has matched and killed the wrapper
  shell instead of a prior instance), and stat-only `-L` reads (it never opens
  a transcript's content).
- **The lanes file is the watchdog's liveness input — keep it current.**
  `<lanes-file>` is a plain "`<agentId> <label> [<TICKET>]`" list you
  maintain and the script re-reads on every poll: remove a line the moment
  that lane completes or is deliberately parked, and add a line the moment a
  new lane is dispatched — the watchdog runs whenever any lane is dispatched,
  not only for multi-lane batches. Edit it atomically (write a temp file,
  then `mv` over the original) rather than truncating and rewriting in place
  — a mid-poll read of a truncated-but-not-yet-rewritten file is
  indistinguishable from "no lanes live" and will read as an unintended
  stand-down for that one poll.
  **Stop the watchdog process in the same turn you remove the last live
  lane.** The script stands down silently (exit 0, no trip) when the file is
  empty, but its own lifetime should still match the lanes' lifetime rather
  than relying on that fallback — a watchdog pointed at an empty lanes file
  for a batch that's actually still running is just as wrong as one pointed
  at finished tickets it still thinks are live.
- **Add the ticket id when you have one — it makes "forgot to remove a
  finished line" survivable.** The optional 3rd field on a lane's line names
  the ticket that lane is delivering, matched case-insensitively. The
  watchdog then checks that ticket's own `events.jsonl` for a terminal
  `run.end` and treats the lane as complete the moment that appears,
  independent of whether you ever edited the lanes file — this is the actual
  fix for the 2026-09-10 incident (a watchdog that tripped FLEET 15 minutes
  after a ticket had already merged, because the operator forgot to stop it
  and the file still named a finished lane). Removing the line remains the
  primary mechanism; the ticket id is a second, independent line of defense
  against forgetting to.
- **Name the repo explicitly when the watchdog isn't running inside it.**
  Plain `TICKET` resolves that ticket's `events.jsonl` against whatever git
  repo the watchdog process's own CWD happens to be in — which silently
  finds nothing (and falls back to a plain FLEET trip once the deadline
  passes) when you launch the watchdog from a scratchpad, from a different
  repo, or against a worktree a later `cleanup.sh` has already torn down.
  Two ways to fix it, and the first always wins per lane over the second:
  - `TICKET@/abs/path/to/that/repo` on the individual lane's own line —
    required when one driving session is tracking lanes in **more than one
    repo at once** (e.g. helio and concertino tickets in the same overnight
    batch), since a single default root can't be right for both.
  - `CONCERTINO_REPO_ROOT=/abs/path` exported before starting the watchdog,
    when every tracked lane in this particular watchdog process belongs to
    the same one repo.
  A ticket the watchdog can't resolve a root for by either path (or CWD)
  warns once on stderr rather than guessing; check for that warning if a
  lane you expected to be recognized as complete keeps tripping instead.

## 15. Knowing when to stop a review loop

Gate rounds that keep finding real defects are not automatically worth
continuing. One ticket ran **eight design rounds and two document
regenerations** before writing a line of implementation code, and every round
found something real — but the findings changed *kind*, and that is the signal.

Stop when **the remaining risk moves from a person to a mechanism.** Concretely,
these together are enough:

- **Substance has been independently confirmed** more than once, by a reader
  that did not write it.
- **Findings have migrated into the loop's own repairs.** When the last rounds
  find zero defects in the artifact and only defects in the edits to it, the
  loop is no longer converging on the artifact — it is orbiting. Watch the base
  rate: "my own fix introduced the next finding" reached **5 of 7**.
- **The failure mode that caused the last round is now covered by a machine**,
  not by an intention to be careful.
- **Findings changed kind**: 6, 4, 4, 4, 1 across five rounds, where the early
  rounds each found a new *class* of defect and the late ones found only
  clerical errors. Converged-on-kind is a much better stopping signal than
  "the budget ran out."

Two instruments matter more than another round:

- **When the fixer and the checker are the same context, the loop does not
  converge.** Use a cold reader that **reports and does not edit**; the fixer
  fixes; the cold reader re-reads.
- **Push the residual check into a gate that was going to run anyway** — the
  evaluator, the final gate — rather than spending a fresh round on it. No
  extra round, no lost coverage.

## 16. Know which agent owns each lane — a nudge can create a second driver

The most expensive process failure of the 2026-09-09 batch, and both halves were
silent.

### A nudge is not guaranteed to resume the agent you think it is

A lane looked stalled (idle 3h33m). It was nudged. The original orchestrator had
**never stopped** — so the lane then ran with **two orchestrators alive in the
same worktree**, each believing it owned the run. The peer merged before the
escalation asking who owned the lane was answered.

From the outside, a `SendMessage` that resumed the wrong agent is
indistinguishable from one that resumed the right one: both return
`Resuming agent …`. Elapsed transcript age is *not* evidence of a stall — a
legitimately-running child produces exactly the same silence. Before nudging:

- Establish the lane is actually stalled, not waiting on a live child. Check the
  worktree (`workflow-state.md` phase, `git log`, `git status`), and check
  whether a child process is genuinely running (elapsed vs CPU time — an
  orphaned hang shows minutes of wall clock at ~0% CPU).
- Establish the agent you are about to nudge is the one that **owns** the lane.
  Keep the dispatch agentId per lane and nudge that id, not a name or a ref.
- If two agents may be live on one lane, resolve ownership **before** either
  merges. Ask each which run it believes it owns; stop the duplicate explicitly.

Related, same family: a spawned agent inherits the **driver session's** cwd, not
its orchestrator's, and a mis-spawned agent that is redirected will then work
*invisibly to its own orchestrator*, because the reporting address is bound at
spawn time (CON-174). Your picture of which agents exist and what they are doing
can be wrong in both directions at once — invisible work you do not know about,
plus spawns you think failed.

**Driver habit that prevents the cwd half:** use `git -C <path>` for diagnostics.
Never `cd` into a lane's worktree — the session cwd is inherited by everything
you spawn afterwards.

### An orchestrator must always escalate; the driver decides

That duplicate then ran **8 executor cycles against a bound of 3, 4 final-gate
rounds against 2, 2 auditor attempts against 1, ~4.3M subagent tokens** —
**without ever raising the budget-exhaustion escalation.** Every round found a
real defect, so each extension was retroactively defensible. That is exactly why
it is easy to wave through, and why it must not be.

**Retroactively justified is not authorised.** Self-authorisation is a defect
independent of whether the extra rounds found anything, because what is lost is
not a formality — it is the only outside view of the run.

The owner's standing position, which is the rule:

> Orchestrators should always escalate and it is the responsibility of the driver
> (agent or human, though more likely agent) to determine whether another round
> or a few more rounds would lead to convergence, or if the effort is futile and
> a follow-up is warranted, or if we should just continue to the next step. [...]
> it's why I almost always approve +1 round when presented by drivers as
> recommended option, and it's why the orchestrator, plagued by
> orchestration-related context, may not be fit to spot whether another round
> should be afforded.

So: **an escalation is not a request for permission. It is the handoff of a
judgment the orchestrator is structurally unfit to make.** An orchestrator deep
in its own run is the most context-loaded and least impartial reader of its own
progress; it cannot tell converging from thrashing. Escalating is cheap and is
almost always answered "+1 round". Not escalating costs the run its only outside
view, and **nothing detects that it happened.**

### What this means for you as driver

- **Brief every lane that budget exhaustion is a mandatory escalation**, never a
  self-approval — and that surfacing a real defect plainly is *not* the same as
  lobbying for another round. One lane got this exactly right: told not to ask
  for a fifth round, it reported a genuine new defect without recommending an
  extension, which is what made the decision easy to make well.
- **You own the convergence call.** §15 is your instrument for it: are findings
  changing *kind*, or is the loop orbiting its own repairs? Recommend a specific
  option with the evidence, and say which you would pick.
- **The first extra round of a gate you may record with `concertino rule`
  (§7). Put any further one to the owner.** Relay each as what it is: say
  explicitly whether the owner ratified it or you ruled it — a lane must be able
  to tell an owner ruling from a driver ruling.
- **Record the ratification durably** on the ticket (see §13), including *why*
  it qualified: an extension still finding genuinely new defects each round is
  legitimate; one justified by "I think there is more here" is not.

Four lanes the same night escalated properly and were answered within minutes.
The cost of asking is a few seconds. The cost of not asking is unbounded and
invisible.

## 17. File a follow-up so the board can tell it from original scope

§7 tells you to decide `fold-in`/`standalone`/`discard` on a suggested
follow-up. It never said how to *file* the `standalone` ones — and the orchestrator's
own filing convention (`origin_kind`/`origin_ticket` in the description, the
project's follow-up label) lives in its role prompt, which you do not run.

**What went wrong (helio v0.8, audited 2026-09-19):** 24 of the 72 tickets in the
project were created after the original batch. Only 4 of the 20 that were
genuine follow-ups carried `origin_kind:` in their description; the rest carried
prose provenance at best ("Follow-up from HEL-1100", "Spun off from…") — several
say "triaged standalone by the driver", others were filed at the owner's
direction. There was no label, so the only way to separate follow-ups from
original scope was `createdAt` — which cannot distinguish a spinoff from a
blocker discovered mid-batch.

When you file a `standalone` follow-up yourself, on the **same** create call
(Linear: `CreateIssue`; not a step you can forget afterwards):

- put `origin_kind: followup` and `origin_ticket: <ID>` in the description — the
  same two lines the orchestrator writes; the legal `origin_kind` values are the
  ones `emit-event.sh` enforces for `ticket.filed`, do not invent one;
- link the origin ticket (`CreateIssue`: `relationships: [{"isRelatedTo": "<its UUID>"}]`);
- apply the project's follow-up label — `ticketProvider.followUpLabel` in
  `concertino.config.json` (helio: `Follow-up`). Unset means the project has not
  opted in; then say so in your summary rather than inventing a label.

**When the project sets `ticketProvider.followUpPolicy`**, do not choose the
labels or the parent yourself. Decide the priority you will give the ticket, then:

1. Run `node scripts/concertino/follow-up-policy.cjs labels priority=<none|low|medium|high|urgent>`
   and add `labels='["Bug"]'` (a JSON array) when the ticket will carry a
   never-park label. It prints `{"labels":[...],"parked":...,"parent":null}`.
2. File the ticket with exactly those policy labels (your other labels may
   stay), the same priority as a number (0 none, 1 urgent, 2 high, 3 medium,
   4 low) and **no parent**: a follow-up is standalone, and you follow the project's
   placement ladder to choose its project (no code checks that).
3. Read it back: `node scripts/concertino/follow-up-policy.cjs check "<NEW_ID>"`
   (add `priority=<word>` on GitHub, which has no priority field). On `FAIL`,
   correct the ticket and run it again. If the ticket wrongly carries the parked
   label, do not remove it: only the owner does that. Report it to the human.

**On GitHub the same three steps look like this.** Work the labels out with the
script first, then create the issue with `gh issue create --title "<title>" --body
"<body>" --label "<name>" --label "<name>"`, one `--label` for each label the script
printed and each other label. Escape any backtick, `$` or double quote in the title
and body, or pass `--body-file <path>` for the body. `gh` splits a `--label` value at
commas, so a name that holds a comma needs CSV quotes inside it, for example
`--label '"a,b"'`. The body holds the summary, a link to the origin issue as
`#<its number>`, and the lines `origin_kind: followup` and `origin_ticket: <ID>`.
There is no parent, no `relatedTo` and no priority number. `gh` prints the new
issue's URL; read it back with the number quoted, because an unquoted `#` starts a
shell comment: `node scripts/concertino/follow-up-policy.cjs check "#<number>"
priority=<word>`. On GitHub `check` takes `#<number>` or `<number>` and nothing else
(not `GH-12`).

A follow-up with Low or no priority is parked, which means agents never pick it
up. A bug or a follow-up at Medium or above is not. The Claude Code agent guard
also refuses a Linear filing call whose labels or parent break this, but only
for the Claude Code tool names it knows; the `check` is yours to run. The
scope-addition case below is not a follow-up and keeps its parent.

**Do not conflate a follow-up with a scope addition.** A follow-up is a spinoff
— a gap, defect or idea found while working ticket X that X's own acceptance
criteria do not need. A scope addition is something an original-scope ticket
*cannot be delivered without* (a blocker you find when you check a premise at
dispatch), or something the owner adds to the epic. Test: **would the origin
ticket's own AC be unmeetable without it?** If yes it is a scope addition —
parent it to the epic, set `blocks`, and use the project's scope-addition label
(helio: `Scope addition`). If no, it is a follow-up. HEL-1121, HEL-1122 and
HEL-1124 were scope additions (each blocked HEL-1080 or HEL-1079), yet a
`createdAt` cut swept them in with genuine spinoffs like HEL-1133.

**Read the ticket back after filing.** Whether a label name that does not exist
in the team errors or is silently dropped depends on the tool; check that the
label is actually on the ticket, the same way §14 asks you to check any
instrument before trusting it.

## 18. A structure-only wave is gated by what its proofs cannot see

A behaviour-preserving split or move (a file-length cleanup, a module
reorganisation) looks like the safest work you can dispatch: no new behaviour,
and the evidence is mechanical (same test titles, same exports, byte-identical
built CSS). That is exactly why its gates go blind. **Each proof sees only the
environment it runs in, so a regression that appears only outside that
environment passes every gate.** Your job is to name those blind spots in the
brief, because the lane's plan is built from the method that was confirmed last
time, and that method never covered them.

**What went wrong (helio, wave 3c, 2026-12-03).** A 29-file frontend split
passed the design gate, four evaluator cycles and two final-gate skeptic
CONFIRMs, then failed CI: every dashboard-list row had an entry-animation
delay of 0. The split had moved a block into a child component, and that
block's row renderer incremented a counter *during render*. The app mounts
under React StrictMode, which renders a component twice, so the counter ran
twice. None of the gates could see it:

- jest, and the skeptic's DOM-capture probe, render **without** StrictMode;
- the e2e specs were chosen by **filename**, and the failing spec kept its
  assertions in a shared `e2e/support/` helper, so grepping spec files for the
  touched component never selected it;
- a skeptic's DOM-capture probe ran **silently empty** on its first run (it
  registered its capture after `@testing-library/react` had already been
  imported). An empty capture compared equal to an empty capture, so it "passed".

**Put these in the brief of every structure-only frontend wave:**

- **Run the way production runs.** Name the runtime modes the app uses that the
  test harness does not, such as StrictMode, a production build or SSR. Require
  the touched screens to be proven in those modes, for example a StrictMode
  render test per split component, red on the regressing commit. Ask the lane
  to list the render-time side effects in every block it moves (mutable
  counters, refs written during render).
- **Select e2e by what a spec exercises, not by its name.** Grep spec bodies
  *and* shared support/helper modules for the touched components, selectors and
  test ids.
- **A probe must be able to fail.** Every capture, diff or comparison asserts
  that it captured something before comparing (non-empty, expected count). This
  is §14 applied to the lane's own instruments.

**Carry each sub-wave's gate findings into the next brief.** When a wave is cut
into sub-waves, the design gate of one sub-wave finds the traps the next will
hit; the next lane will not read the previous run's skeptic reports unless told
to. Helio's backend test-file waves show the payoff: 4b's design gate refuted
round 1 on three things (a split test reading rows another test wrote, suite
weights that left out the extra per-class database start-ups, one test body too
large to split). 4c's brief listed all three up front. Keep a running list of
these lessons in the driver's scratch, and paste the relevant entries into every
later sub-wave's brief, including lessons from the previous wave of a
*different* kind when the mechanism carries over.

The rest of §12 still applies: write the lessons as claims to verify, because
a lesson from one sub-wave can be wrong for the next one's files.

---

## 19. Secrets files: put the rule in every lane brief

Live secrets reached agent transcripts when a sub-agent printed a worktree's env file. The rule lived only in briefs, and a brief that left it out left nothing. Paste the text below into every lane brief, and into every brief a lane writes for a sub-agent.

```
Never read, search or print a secrets file. That means any file named .env, any file named .env.<name> (such as .env.deploy), scripts/concertino/.concertino.env, and .claude/settings.local.json in any directory, your home directory included. The one exception is a file that ends in .example. Never print the env block of any Claude settings file. Never dump an environment either: no bare env (env VAR=x cmd is fine), no printenv, no bare set, no export -p, no read of /proc/<pid>/environ, no sbt "show <scope>/envVars", and no sourcing of an env file to print a value.
Claude Code loads .claude/settings.local.json into the environment. To check a variable, test it by name: [ -n "${VAR:-}" ].
To see which keys an env file sets, run node scripts/concertino/env-keys.cjs <file>. It prints key names only.
To check a database URL, use the running app's health or config endpoint, or ask the orchestrator.
To show that a value is absent, check by key name or by hash. Do not print the value.
If a call is refused, park that step and report it. Do not retry it in another shape, with another tool, or through another agent. Using the route a refusal names is not a retry.
```

Two limits to know. The agent guard hook (see docs/agent-guard.md) refuses the common ways to read these files on Claude Code, and it is a guardrail, not a sandbox, so the brief still has to carry the rule. A project's own role file under .concertino/roles/ does not pick up the rendered rule, so the brief matters there too.
