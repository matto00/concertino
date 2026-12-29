## Context

Source design: `docs/superpowers/specs/2026-12-28-queue-design.md` (draft). The ticket's Done when and Must not are binding. Existing pieces to reuse: `lib/ui/store.js` (`readAll`), `lib/ui/reducer.js` (`reduce`, which without tmux windows reads a live run as `needs-you` or `unknown`), `lib/ui/run-terminal.js` (the one definition of a finished run), `lib/cli/fleet.js` (`resolveRoot`, `readConfig`, `projectName`, `readTicketDoc`), `lib/cli/gitignore.js`, `scripts/concertino/follow-up-policy.cjs dispatch`.

## Goals / Non-Goals

**Goals:** the ticket's Done when. **Non-Goals:** starting lanes; `ticket check` (does not exist yet); ticket stacks; numbered resources; any gate meaning; the pane and Project Desk UI; running a helio night (the driver checks it after merge); Node below 16.

## Decisions

### D1. Layout
`lib/queue/file.js` (read, validate, lock, atomic write, log), `lib/queue/state.js` (merged detection and state derivation; reading only, never writes), `lib/cli/queue.js` (argument parsing, commands, text output). `bin/concertino` passes `process.argv.slice(3)` to the command, parsed by hand like `answer`, because flags take space-separated values and `--after` repeats. The root is the main checkout (`fleet.resolveRoot` of `--out` or cwd).

### D2. File and writes
Shape as in the source design (`version` 1, `rev`, `updated_at`, `lanes`, `note`, `entries`). Unknown fields are preserved. A missing file is an empty queue (nothing was ever queued). A file that exists but cannot be read, parsed or has the wrong shape or a higher `version` is an error: every command exits 1 naming the file, and nothing overwrites it. Entry `ticket` must match the id shape `emit-event.sh` accepts and is compared case-insensitively.

Writes: take the lock, re-read, apply, write `queue.json.<pid>.tmp`, fsync, check the lock is still ours, rename over, append one log line `{t, rev, by, session, action, ticket, why}`, release. Readers take no lock: rename makes each read see a whole file.

**Lock** (no state a killed process can leave wedges it): numbered files in `.concertino/queue.lock.d/`. The holder is the owner of the highest number. A lock file is created complete and atomically, by writing `{pid, t}` to a temp file and `linkSync`ing it to `<n>` (`EEXIST` = lost the race). Acquire: let h be the highest number; if h exists, has no `<h>.done` marker, its pid is alive and it is younger than 10 minutes, wait with a short backoff (give up with an error after about 10 s); otherwise link `h+1`, list again, and if any higher number exists remove our own file and start over. Release: create `<n>.done`. The holder removes files numbered below its own. The highest number is never removed, so numbers only rise. An unreadable or empty lock file counts as dead.

### D3. Runs and merged

**Run of a ticket.** All run directories whose id equals the ticket case-insensitively, events merged in time order. A run is **live** when (a) it is not finished by `computeRunEnd`, and (b) its log has a `run.start` or an open escalation, and (c) it has not been dismissed: no `run.override` of status `done` at or after its last `run.start`. A log with neither (only gate results and the like) is no run at all.

**Landed.** A ticket is `landed` when (a) its run's finished end has status `delivered`, or (b) a commit subject on the base branch *names* it. A hand "mark done" (`run.override`) dismisses a run but never means merged.

**Naming** is positional, never a mention anywhere. After an optional conventional prefix (`word:`, `word(scope):`, where a scope that is an id list counts), a subject names: a leading id list (ids separated by `,` `/` `+` `&` `and` or spaces, ended by anything else, e.g. `CON-45: sync ...` names CON-45 only, `HEL-1, HEL-2: ...` names both); a trailing parenthesised group made only of such a list (`... (HEL-1, HEL-2)`, an optional `(#N)` PR suffix after it ignored); or the last path segment of the merged ref in `Merge pull request #N from <ref>` / `Merge branch '<ref>'`. Subjects starting `Revert` name nothing. Ids beginning `#` are never matched in titles (they collide with `(#N)` PR suffixes), so they land by delivered run only. Shorthand such as `HEL-1/2` is not expanded.

Read `git log --format=%ct%x09%s` over whichever of `refs/remotes/origin/<base>` and `refs/heads/<base>` exist (`base` = `project.baseBranch`, default `main`). If neither exists or git fails, the result carries `merge_check_error` and `next`/`add` refuse, rather than treating everything as unmerged. If the ticket has a live run that started after the newest naming commit, it is a re-run, not landed. No fetch happens: the answer is as fresh as the local refs, and the skill says to fetch before `next`.

### D4. States, in this order
1. `landed` (D3). Applied first, to queued and unqueued runs alike, before listing and counting.
2. `needs-you`: live run whose reducer status is `needs-you`. Reason: the open question (`fleet.escalationOf`, so multi-part raises work), or, with no escalation, "its last verdict is BLOCKER (<role>)".
3. `running`: any other live run (reason: phase, and how long ago its last event was), or an unlapsed claim (reason: who claimed it and when, no run yet).
4. `held`: `hold` is set (who it waits for and why), or `refused` is set (D6).
5. `waiting`: an `after` ticket is not landed, or `gate.met` is false. Reason names each.
6. `ready`: otherwise; reason = the entry's `why`, plus "last run ended <status>" or "last run dismissed by hand" when so.

No state is written to the file.

**Silent runs.** A crashed or abandoned run has no logged end and looks live for ever (this repo has some months old). The definition of finished is not changed. But a live run (`running` or `needs-you`) whose last event is more than 12 hours old does **not** count as a busy lane, and its reason says how long it has been silent and that it is not counted. Every live run is still listed, queued or not, with its state and how long it has been silent (e.g. "needs-you, no activity for 14 h"); an open question never disappears because it is old. An unlapsed claim always counts as busy.

**Unsticking a dead run.** A queued ticket with a dead unfinished run stays `running` (it is never handed out twice on a guess). The reason line says: if the run is dead, mark it ended with status `abandoned-stale` (fleet-driver skill, section 8), after which it reads `ready` again. `add` of a ticket with a live run is refused with the same hint. No command of ours writes to a run log.

**What is listed, in order.** Live tickets first (queued ones, and unqueued ones with `queued:false`), then the planned entries in file order numbered 1..n, then landed *queue entries*, unnumbered, for 24 h after they landed (then hidden; physically removed, with a log line, by the next write). `--at N` and `--before <ID>` in `add`/`move` use this numbering, mapped to the file under the lock.

### D5. Commands
- `add <ID> --why "..." [--title] [--at N|--before ID] [--after ID:"why"]... [--gate "text"] [--hold "why" [--hold-for who]] [--batch "A,B"] [--by owner|driver]` (by default `driver`). Refused when queued, live or landed; refused when an `after` is itself, or closes a loop.
- `set <ID>`: the same fields, plus `--gate-met`, `--no-gate`, `--no-hold`, `--no-after [ID]`, `--no-batch`. Setting `--gate` resets `met` to false. Also clears `refused` with `--no-hold`.
- `move <ID> --at N|--before ID`; `drop <ID> --why "..."`; `plan [--lanes N] [--note "..."]` (lanes default 2).
- `--why`, a wait's reason and a hold's reason must be non-empty. A gate's text is its reason.
- `next [--session ID] [--json]`: session defaults to `CLAUDE_CODE_SESSION_ID`, else `pid-<ppid>`. Busy = listed live tickets that count (D4). If busy >= lanes, or nothing is ready, it says why, entry by entry, and exits 3. Otherwise it sets `claim: {session, at}` on the first ready entry, under the lock, and exits 0. A claim lapses when 15 minutes pass with no `run.start` at or after it; once a run has started the claim is spent. Lapsed and spent claims are ignored on read and removed on the next write.

### D6. Parked follow-ups
`next` alone (never a read) runs the project's own `scripts/concertino/follow-up-policy.cjs dispatch <ID>` when `scripts/concertino/follow-up-policy.json` exists, with `spawnSync`, no shell and a 30 s timeout, outside the lock, then re-takes the lock and re-checks readiness before claiming. It passes on exit 0 only (a timeout is a refusal). On refusal the entry stays and gets `refused: {why, at}` (a record of a refusal at a time, shown as `held` "refused at HH:MM: ..."), and `next` moves on. A later `next` checks a refused entry again and clears the record on a pass, so nobody has to edit after the owner unparks it. A policy file with no script is a refusal.

### D7. Output
`queue --json` and the fleet field are the same object from one function: `{version, rev, updated_at, lanes, busy, note, entries, merge_check_error?}`; each entry is the stored fields (lapsed claims omitted) plus `queued`, `position`, `state`, `state_why`, in listed order. In `fleet --json` it is `queue`; an unreadable queue file gives `queue: {error}` (no `entries`) and the rest of the snapshot still returns. `--all`/`--tickets` do not change it.

### D8. Git-ignore and skill
`init` already writes `/.concertino/*`. `exposedWorkingState` also probes `.concertino/queue.json` and `.concertino/queue-log.jsonl`, so `doctor` warns. The skill's section 1 queue rules shrink to "the queue holds the order; use `next`", section 11 keeps one-orchestrator-per-ticket but says the queue, not the driver's head, holds the order. It says: ask the owner before dropping or reordering what the owner placed; lanes only read.

## Risks / Trade-offs

- A queue entry whose only merge evidence is a pruned run log could read unmerged again → landed entries are removed by the next write after a day.
- A claim dispatched but slow to start for over 15 minutes can be claimed again → the driver skill says to dispatch straight after `next`.
- Git history is read on each poll of `fleet --json` → one `git log` of subjects, only when the queue or a live run exists.

## Planner Notes

Self-approved: the 12 h silent-run rule, `refused` records (a dated record of a refusal, not a state; reads show `held` until `next` checks it again), `--at` numbering over planned entries, the positional naming rule. No new dependencies, no breaking changes.

## Driver conditions (binding)

- Silent runs stay listed (D4).
- Naming tests include `HEL-1945 Split helio-mcp files over 400 lines (HEL-1944 wave 1) (#1339)` (names HEL-1945 only), `HEL-1808 Attribute the HEL-1683 regex probe` (HEL-1808 only) and a space-separated batch `HEL-2284 HEL-2266 HEL-2300 ... (#1618)`. Older `(+ HEL-n)` and `(HEL-a/b/c)` forms need no support.
- `refused` (D6) is a dated observation, not a status: the reason says when it was checked ("refused at 14:05: parked"), `next` always rechecks and never trusts it, and it is cleared when the check passes. Evaluator and final skeptic judge it against the Must not "Store status in the file" themselves.
