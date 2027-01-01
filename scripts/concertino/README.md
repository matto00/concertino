<!-- concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/README.md (the next sync overwrites local edits) -->
# Concertino procedure scripts

Canonical, deterministic procedures the agents **call** instead of recalling a
multi-step procedure from prose — which is where hallucination (wrong worktree
path, missed env-copy, forgotten CORS flag) creeps in, especially after context
compaction.

`concertino init` copies these into your project at `scripts/concertino/` and
`concertino sync` writes `scripts/concertino/.concertino.env` alongside them with
the values resolved from `concertino.config.json`. The scripts source that env
file — so they stay generic and the config is the single source of truth.

## Contract

- Each script is idempotent and re-runnable.
- Success prints machine-parseable `READY <key>=<value>` lines on stdout.
- Failure prints `FAIL <reason>` on stderr and exits non-zero.
- `assert-phase.sh` prints `PASS <phase>` / `FAIL <reason>` — it is the
  postcondition gate the orchestrator runs before leaving a phase. The
  `setup` phase additionally requires (CON-136) a
  `.concertino/runs/<TICKET_ID>/evidence/premise-validation.md` artifact,
  resolved against the main checkout the same way the `delivery` phase's own
  gate-chain evidence check resolves it: a `## Premise Validation` heading
  with all three fields (`**Claims checked:**`, `**Already-done scope:**`,
  `**Sibling collisions:**`) substantively answered and a `**Verdict:**` of
  `no-drift`, `minor-staleness`, or `material-drift`; a `material-drift`
  verdict additionally requires a matching `ticket-drift`
  `escalation.raised` event (role=orchestrator, `context` starting with the
  literal marker `TICKET-DRIFT-ESCALATION`) in that run's `events.jsonl`.
  This check runs unconditionally on every `setup` invocation.
- `emit-event.sh` appends one JSON line to
  `<main checkout>/.concertino/runs/<TICKET>/events.jsonl`, and its exit status
  and stdout say whether the event it was given is in the log (CON-215). Written:
  exit 0 and exactly one line, `RECORDED kind=<kind> ticket=<TICKET> t=<ms>`;
  never emit that event again. Not written (no kind, no main checkout, a
  missing or malformed ticket, a run folder that cannot be created, a failed
  append): non-zero, nothing on stdout, one reason on stderr. An over-long line
  (over 4000 bytes) still appends its `truncated:true` marker, but exits
  non-zero with `written WITHOUT its fields` and no `RECORDED` line: shorten the
  fields and emit again. The documented refusals (invalid role, category, gate
  or `head_sha`, and a skeptic or evaluator verdict whose `finding=` arguments
  `lib/verdict-findings.cjs` refuses, CON-328) stay non-zero. Run an emit as its own command, so a failure
  elsewhere in a chained command is not mistaken for a failed emit. Every
  script here that emits telemetry ignores the status (`|| true`) and discards
  stdout (`>/dev/null`), so a lost event never fails a delivery and the
  `PASS`/`READY` output stays as it was. A script of your own that runs this
  under `set -e` must do the same. `--raise-only` prints nothing, except
  `ESCALATION <id>` for a question raised with `answer_via=form` (CON-342: a run
  never waits; the form answers it), and
  `--await`/`--wait-only` print the answer; once a question is raised their exit
  codes are the question's outcome, and the event writes inside their poll do
  not change them; their early checks (ticket, main checkout, run folder) exit
  non-zero. `--await` also exits non-zero when the escalation timed out or the
  initial `escalation.raised` write failed — either way there is no answer
  coming, so the caller must fall back to escalating in chat. Readers that count
  or order verdicts (`gate-verdicts.cjs`, the fleet verdict rates) ignore an
  identical repeat of a verdict (same fields, same non-empty `ref`, no
  `run.start` between, at most 60 s later) through `lib/verdict-repeats.cjs`;
  the log itself is never edited. Like the other
  scripts it sources `.concertino.env`, for `CONCERTINO_ESCALATION_TIMEOUT_MIN`
  (`--await`'s deadline) — but it checks **two** locations: next to itself
  first, then `scripts/concertino/` under the main checkout. Escalations are
  raised from inside a worktree, whose own copy of this directory has no
  `.concertino.env`, so without that fallback the configured timeout would
  never apply and `--await` would silently use its hardcoded default.
- `lib/now-ms.sh` defines `now_ms`, the one millisecond clock `emit-event.sh`,
  `assert-phase.sh`, `start-servers.sh` and `cleanup.sh` source (CON-283). It
  uses bash 5's `EPOCHREALTIME`, then `date +%s%N` (accepted only as 19
  digits), then node, then whole seconds. Never build a timestamp from
  the `%3N` format of `date`: uutils prints `512` for `.005123456`.
- `start-servers.sh` reuses a healthy server only when it can show the server
  was started from the current code (CON-155). Each launch writes
  `<git admin dir>/concertino-servers/<label>.launch`: a fingerprint of the
  worktree (tracked and non-ignored files, without `openspec/changes/` and
  `.concertino-*`), a hash of the start configuration and both ports, and the
  launcher and listener process identities. When the record does not match, the
  server is stopped (through `stop-servers.sh`, only when it is this run's) and
  restarted; when that is not possible the script prints
  `FAIL <label> stale server at <url>: ...` and starts nothing. A server started
  by hand or by an older script has no record, so it is replaced once or
  reported. A start command that itself rewrites a non-ignored file makes the
  server restart on every run. A listener that is neither under the worktree
  nor part of the launched server is never recorded or signalled; if it takes
  the port during a launch, the launch fails. When both labels' health URLs use
  one port, the second reuses what the first started or verified in that run.
  **Limitation:** the check is on the code, not on build output, so the start
  command must build from the current source. A command that serves a prebuilt,
  git-ignored artifact (`java -jar target/app.jar`) can be run after an edit
  and before the rebuild; it launches the old artifact under the new
  fingerprint and is reused after the rebuild. Changes to git-ignored inputs
  (env files, dependencies, build output) and uncommitted content inside
  submodules are not detected either.
- `lib/worktree-packages.sh` is how `setup-worktree.sh` and `stack.sh` install
  the folders of `worktree.linkModules`, and `lib/installed-tree.cjs` checks the
  main checkout's installed versions against the lock file before a copy
  (CON-351). A pending install is marked in the worktree's git directory, and
  `assert-phase.sh setup` fails on one.
- `lib/ticket-id.cjs` (and `lib/ticket-id.sh` for the shell scripts) holds the
  GitHub id rule (CON-308): on a GitHub project `#12`, `12`, `GH-12` and
  `gh-12` are the ticket `GH-12`, mapped where an id enters a script; Linear and
  local ids pass unchanged. It knows the kind from the one line
  `CONCERTINO_TICKET_KIND='github'` of `.concertino.env` (the main checkout's
  when the script's own folder has none), which it matches and never sources.
- `lib/ticket-state.sh` is shared by `set-ticket-state.sh` and `cleanup.sh`
  (CON-232): the per-repository lock
  (`<git common dir>/concertino-ticket-state.lock`, a file made with bash `noclobber`, waited on for
  up to `CONCERTINO_TICKET_LOCK_WAIT_SEC`, default 120, and never stolen),
  what counts as a clean checkout, and what counts as a ticket-state commit.
  `set-ticket-state.sh` commits only on a clean base branch and pushes only
  with `ticketProvider.pushStateChanges: true`; `cleanup.sh` replays unpushed
  ticket-state commits onto the fetched base. See
  `docs/config-reference.md`, "Status write-back".
- `persist-evidence.sh` copies an artifact into
  `<main checkout>/.concertino/runs/<TICKET>/evidence/` — unlike
  `emit-event.sh`, it can genuinely fail (missing source, unwritable
  destination) and does not swallow that failure, because a caller must never
  build an `evidence`/`verdict` ref from a copy that was never actually made.
- `gather-escalation-context.sh` is a pure formatter: it prints a structured
  context block for one of seven escalation kinds to stdout, or `FAIL`s on a
  missing required field or an unrecognized kind. The `ticket-drift` kind
  (CON-136) opens its output with the literal first line
  `TICKET-DRIFT-ESCALATION`, before the `claimed`/`actual`/`options` block —
  `emit-event.sh` drops any caller-supplied `kind=`, so this is how
  `assert-phase.sh setup`'s material-drift check identifies a matching
  escalation from `context` alone (a prefix match). It does not know about
  `emit-event.sh`'s byte cap and does not persist anything itself — pass its
  output as `context=` on the `emit-event.sh escalation` raise, which
  owns truncation/persistence for an oversized value.
- `check-merge-readiness.sh` exits **3** with a `PENDING <names>` line when
  required checks are still running at the end of its wait window — a
  resumable "not yet", not a failure. Callers re-invoke; they must not treat
  it as a verdict (CON-159). Conditions 2-3 are skipped in that case.
- `check-merge-readiness.sh` can block for a while (bounded, a few minutes
  worst case) rather than failing on the first look: a pending/in-progress CI
  check and GitHub's transient post-push "still computing" mergeability state
  are both polled up to their own timeout before producing a `FAIL`. It never
  changes the branch (CON-236): a base that has moved is exit 6, below. A
  caller invoking it through a tool with its own shorter default timeout must
  raise that timeout explicitly, or a still-genuinely-pending CI run reads as a
  tool timeout instead of this script's own, more informative, `FAIL`.
- `check-merge-readiness.sh` exits **4** with one `STALE <role> reviewed=<sha>
  head=<sha> changed=<paths>` line per stale role when condition 3's
  reviewed-source-has-moved check (CON-166) fires — distinct from `FAIL`
  (exit 1, dominates when both are present) and the `PENDING` exit 3 above.
  It means "re-run the named gate against the current head, then re-invoke";
  it is never a permanent block. The 4th positional argument is the
  planning-artifact prefix (e.g. `openspec`) this check excludes — supplied
  by the caller, never hardcoded.
- `check-merge-readiness.sh` exits **6** with `BASE-MOVED` (CON-236) when the
  base branch has commits the branch does not contain, checked first, before
  CI. It lists up to 10 `<sha> <subject>` lines and what to do. It pushes
  nothing. The check is `git merge-base --is-ancestor <base tip> HEAD` on a
  fresh fetch, retried once. Anything the check cannot decide (no remote, no
  PR base) is exit 1, never a pass. So is a pull request whose state is not
  `OPEN` (read with the base name): it says the PR is already merged or
  closed, before any fetch, and `check-pr-mergeable.sh --update-base` does the
  same, so nothing is pushed to a merged PR's branch.
- `merge-pr.sh <TICKET_ID> <AUDITED_HEAD>` (CON-236) is the one way an agent
  merges. It re-checks the worktree, the branch, the permission grant, the PR,
  the readiness script and that the base is contained in the branch, then runs
  `gh pr merge --<method> --match-head-commit <AUDITED_HEAD>` with nothing
  between the last check and the merge. Exit codes: 0 merged (a `RACED` or
  `RACE-CHECK unknown` line may follow), 1 refused or failed, 3 pending, 4
  stale, 5 protected path, 6 base moved. A PR already merged at the audited
  head reports `MERGED` and exits 0, so a re-run after a tool timeout is safe.
  Remaining race, stated plainly: a base commit can land between the last check
  and the merge. The script reads the result afterwards and prints `RACED` with
  the commits when it happened; it cannot prevent it.
- `check-pr-mergeable.sh <WORKTREE_PATH> <BRANCH> --update-base` (CON-236) is
  the orchestrator's one repair for exit 6: fetch, `git merge` of the base
  (never a rebase or a force-push), push. A conflict aborts the merge and
  pushes nothing. Without the flag the older reconcile still runs: when GitHub
  says the PR is `BEHIND`, the base is merged in and pushed once, as before.

- `check-gate-verdicts.sh <WORKTREE_PATH> <TICKET_ID> <ARCHIVE_PREFIX> <HEAD>
  <BASE>` (CON-185, CON-281) is the one assertion that a run's gates ran. It
  reads the run's `events.jsonl` (main checkout) and writes and fetches
  nothing; `BASE` is a commit-ish the caller just fetched, or `-` if that
  failed. It is called by `assert-phase.sh delivery` (before the PR),
  `check-pr-mergeable.sh` (after it, on every run, the only check on the
  human-merge path) and `check-merge-readiness.sh` (before every agent merge);
  no caller holds a copy of its rules. From the run's last `run.start` on, the
  latest verdict of each gate must be a design-gate skeptic `CONFIRM`
  (`gate=design`), an evaluator `PASS` and a final-gate skeptic `CONFIRM`
  (`gate=final`), each with a `ref` that is a non-empty file inside the run's
  own record (resolved path, so a symlink or `..` out of it does not count; a
  verdict emitted as `orchestrator` counts for nothing). A `PASS` or
  `CONFIRM` also needs `clean: true` (CON-352, see "Every verdict records the
  worktree" below); one recorded as not clean, or with no record, is a refused
  gate. It prints `PASS`
  (exit 0), or one `FAIL ...` line per missing or refused gate (exit 1, every
  gate named in one run), or `STALE <role> ...` (exit 4, the reviewed code moved
  since; the evaluator and final verdicts must cover the code being shipped, the
  comparison of CON-166, planning files under `ARCHIVE_PREFIX` ignored except spec deltas and binding
  specs, CON-329, `lib/spec-review.cjs`). Exit 1
  wins over 4. A refused gate is cleared only by the owner's verified form answer
  (CON-339, `lib/answer-verify.cjs`, docs/form-answers.md): the design gate by
  `proceed-to-execution`, the evaluator gate by `proceed-past-evaluation`, the
  final gate by `proceed-to-delivery` (a `NOTE` says so). It is checked against
  Claude Code's transcript on every run of the script. No log line, whatever its
  `answer_source`, and no saved result counts: not a driver ruling, not
  `concertino answer` or the dashboard. The answer is the one to the latest
  question offering that option raised after the gate's latest verdict, given
  after the verdict; a `FAIL` line says why none cleared it. An answer among
  several questions counts for its own question only. An answer clears
  nothing when the run has no verdict of that gate. For the evaluator and final
  gates the code at `HEAD` is compared with both the commit the question was
  about and the commit the refusing review read; the design override, like the
  design `CONFIRM`, is not compared. An evaluator override is not carried into a
  stack: that ticket is delivered on its own. This does not stop an agent that
  sets out to forge the record and the transcript. A 6th argument `covers` is
  for `concertino next` and is not a check: it reports only whether the gates
  that passed or were cleared cover `HEAD`, naming each it compared (`COVERED
  <role>`). A second
  `setup-worktree.sh` (address-failure, a restored worktree) writes a new
  `run.start`, after which the three gates run again. There is no setting that
  turns a gate off. Small plan fixes (CON-370, `lib/plan-fixes.cjs`): from the
  second refusal of a plan, a design `REFUTE` whose blocking findings all name a
  fix is recorded as `carried` and passes the design gate; the evaluator gate
  then passes only when every carried fix is recorded as checked, also after an
  owner's answer. `plan-fixes.cjs carried|list|pr <TICKET>` answers whether the
  run goes on, lists the fixes and prints the pull request section.
  Limits, stated plainly: the design verdict is not compared
  with the code (it is given before the code exists), so a change to `design.md`
  after the design `CONFIRM` is not detected; a `ref` may name any file in the
  run's record, so the script checks that a report exists, not what it says; and
  `gh pr create` is a plain command, so an orchestrator that ignores its role
  text can still open a PR, which `check-pr-mergeable.sh` and the merge then
  refuse.
- **Every verdict records the worktree** (CON-352). `emit-event.sh` measures the
  worktree of the run's last `run.start`, wherever the caller stands, and writes
  `clean: true`, or `clean: false` with `dirty` (the first path, or why it could
  not be read). A caller's `clean=` or `dirty=` is dropped. Not clean: any
  uncommitted or untracked file outside the ticket's own change folder, an
  uncommitted spec delta at a gate after design (a change folder is only one
  where `specProvider.changeDir` of the main checkout's
  `concertino.config.json` puts them, or a folder directly in its `archive`;
  it is the ticket's own when its own `ticket.md`, a regular file, starts with
  `# <TICKET>`; files of any kind in it are exempt; without a readable config,
  or a `changeDir` with no fixed folder, nothing is exempt, and `dirty` says
  so; a `record` finding finds the folder the same way), a file marked
  assume-unchanged or skip-worktree, or a `git` or worktree that cannot be read.
  A new file that differs only in case from a tracked one counts, whatever
  `core.ignoreCase` says, and an edit is looked for with all of a file's stat
  data, whatever `core.checkStat` and `core.trustctime` say (git compares whole
  seconds: an edit of the same size under the old mtime, in the second the index
  recorded the file, is not seen).
  A skip-worktree file is left out of that only when it is not on disk,
  `core.sparseCheckout` is on for the worktree and `git sparse-checkout
  check-rules` (git 2.41 or later) says its path is outside the patterns, so
  with an older git a sparse checkout is recorded as not clean. The
  worktree also has to be listed by the main checkout's `git worktree list`,
  with its `.git` file pointing into that checkout, git run there reading that
  same folder (`core.worktree` can name another) and its HEAD on the branch
  `run.start` names (`lib/own-worktree.cjs`, shared with `concertino next`).
  The measurement does not run the repository's fsmonitor command.
  **Limits:** an executable-bit change is not seen where the repository's config
  says to ignore it (`core.fileMode=false`), and neither is a link replaced by a
  plain file (`core.symlinks=false`). A file ignored by any of git's ignore
  rules, `info/exclude` and `core.excludesFile` included, does not count. A
  filter attribute or other conversion decides what `git status` compares, so an
  edit it converts away is not seen. A directory git cannot open is passed over
  by `git status`, which only warns, so nothing under it is seen. It is the state when the
  verdict is emitted: a change read and then removed before that is not seen. A
  review that runs beside an executor which is editing records `clean: false`;
  run the gate again after the executor returns.
  **A new review means a new report:** a passing verdict also does not count
  when an earlier verdict of the same gate anywhere in the ticket's log, one not
  recorded `clean: true`, used the same report (the same resolved path, or
  identical content). A restart does not revive a report. A copy that was edited under a new name cannot be told
  from a new review.
  **Runs already under way:** a verdict recorded before this has no record, so
  the next delivery, offer, PR or merge check refuses it. Run that gate again (a
  passing review costs no round), or have the owner answer with that gate's
  option through `concertino ask`; never write the record by hand. A branch that
  still tracks an older `emit-event.sh` records nothing: bring the current
  scripts onto it first. Syncing to this version makes every open run repeat its
  passed reviews, so sync a project when its open runs have landed.
- **Commits made with `-n` (`--no-verify`) cannot be detected.** Git stores
  nothing about skipped hooks: no object, ref or reflog entry differs, so no
  script reads one off a branch and none pretends to. What covers the gap: the
  evaluator and the final skeptic run the gates themselves on the shipped
  content and their verdicts are required above, and the executor must say so
  in its return and commit message when it skips a hook (an undisclosed skip is
  an evaluator finding).
- `check-pr-mergeable.sh` runs `check-gate-verdicts.sh` right after its step 0,
  before the CI wait. It has a branch and no ticket, so it finds the run by the
  branch: every log whose last `run.start` names it; with several, the one whose
  worktree is this one (resolved paths), else the newest. A recorded run is
  always checked, whatever worktree path it was given; with none, a `NOTE` on
  stderr says gate verdicts were not checked and the rest goes on (a PR written
  by hand is not a delivery run). Exit **4** is a stale review: run the named gate
  again, then call again. With `--update-base` a stale review is only a `NOTE`,
  because the base update comes before the re-review.

- `watchdog.sh` is a driver's whenever-a-lane-is-dispatched tool, not
  optional tooling for large batches only (CON-177) — it runs whenever any
  lane is dispatched. It never reads transcript content (stat only, `-L`
  followed — tasks-dir entries are symlinks), validates both arguments at
  startup (a missing tasks-dir or lanes-file is a usage error, exit 2 — never
  a silent stand-down), and warns once (stderr) rather than either failing or
  polling forever silent when a tracked lane has no transcript at all.
  It takes the set of lanes still in flight as an explicit liveness input
  re-read on every poll rather than inferring stall from silence — a lanes
  file with every line removed (all lanes completed normally) makes it stand
  down silently, exit 0, no trip banner. A lane's line may also carry a
  ticket id (`<agentId> <label> [<TICKET>]` or `<agentId> <label>
  <TICKET>@/abs/repo/root`); once that ticket's
  `.concertino/runs/<TICKET>/events.jsonl` records a terminal `run.end`
  (ticket matched case-insensitively, same as `emit-event.sh`'s own
  uppercasing), the lane counts as complete automatically — so a forgotten
  lane line for a ticket that actually finished can no longer produce a
  false FLEET trip, which is what happened in the field on 2026-09-10. That
  repo root is resolved per lane, in order: (1) the inline `@/abs/path` on
  that lane's own line, (2) `$CONCERTINO_REPO_ROOT` if set, (3) `git
  rev-parse --git-common-dir` from the watchdog's own CWD (same as
  `emit-event.sh`'s `main_checkout()`) — the inline form exists because a
  single driving session commonly tracks lanes across more than one repo at
  once (e.g. helio and concertino tickets in the same batch), for which one
  global root is insufficient, and because the watchdog is often launched
  from outside the ticket's own repo altogether (a scratchpad, a different
  repo, a worktree a later `cleanup.sh` deletes) where CWD-based resolution
  finds nothing at all. A ticket whose root can't be resolved by any of the
  three warns once (stderr) rather than silently misjudging it either way.
  The lanes file should be edited atomically (write a temp file in the same
  directory, then `mv` over the original) — a plain truncate-then-rewrite
  caught mid-poll briefly reads as empty, which is otherwise indistinguishable
  from "no lanes in flight".
  Its lock lives at `<lanes-file's directory>/watchdog.pid.d/` — a
  *directory*, not a plain file, so acquiring it is a single atomic `mkdir`
  rather than a separate read-then-write that a second instance could race.
  Before ever signalling a PID recorded there, it confirms (via
  `/proc/<pid>/cmdline` or `ps`) that the PID's command line contains this
  script's own resolved absolute path (not merely the substring
  `watchdog.sh`, which a same-named but unrelated script would also match) —
  a stale lock's PID can be reused by an unrelated process after a crash,
  and this never signals a process it hasn't identified this way. A genuine
  prior instance launched by a RELATIVE path (`./watchdog.sh`,
  `scripts/concertino/watchdog.sh`) still verifies correctly: its cmdline
  entry, relative to ITS OWN cwd, is resolved against `/proc/<pid>/cwd`
  before the comparison rather than only compared as a raw substring. A
  prior instance that doesn't honour repeated TERM signals within 50
  attempts is given up on (exit 2) rather than retried forever. A resolved
  root that isn't a real Concertino checkout (a mistyped inline `@/abs/path`,
  or a stale `$CONCERTINO_REPO_ROOT`) is distinguished from "root is fine,
  this ticket's run just hasn't started yet" by checking for a `.concertino/`
  directory under it — the former warns once, the latter stays silent. Both
  its FLEET (default 15 min, all transcripts quiet) and LANE (default 3 h
  minimum, one tracked lane's own transcript quiet) trips print a
  diagnose-first message and never instruct or perform a kill of a tracked
  lane; a superseded instance exits 0 quietly rather than surfacing SIGTERM's
  raw 143 to whatever coordinator is watching it. See its own header comment
  for the full contract and env overrides used by its tests.

## Scripts

| Script              | Purpose                                                    | Args                                                        |
| ------------------- | ---------------------------------------------------------- | ----------------------------------------------------------- |
| `setup-worktree.sh` | Create worktree, copy in untracked rendered output (CON-253) and env files, derive ports, run hooks, resolve speed; with the follow-up policy set it first runs `follow-up-policy.cjs dispatch` and refuses a parked ticket or an unreadable label list (CON-295) | `<TICKET_ID> <BRANCH> [SPEED]`                 |
| `resolve-speed.sh`  | speed -> resolved budgets + per-role models + slow-only flags | `[SPEED]`                          |
| `start-servers.sh`  | Start backend/frontend dev servers, health-wait            | `<WORKTREE_PATH> <DEV_PORT> <BACKEND_PORT> [TICKET_ID]`     |
| `stop-servers.sh`   | Stop this run's dev servers by recorded process group, then by port listener — never a parent pid (a detached server's parent is the user's `systemd --user` manager; SIGTERM to it logs the desktop session out) | `<WORKTREE_PATH> <DEV_PORT> <BACKEND_PORT>` |
| `assert-phase.sh`   | Postcondition gate per phase                               | `<setup\|servers\|delivery\|cleanup> <WORKTREE_PATH> [...] [TICKET_ID]` |
| `run-gate.sh`       | Run one configured gate by id and record one `gate.result` (CON-234), or answer `REUSED` from a stored pass on the same code (CON-264): the command comes from the synced `gates.json`, never from the caller; exits with the command's status (2 when nothing was run) | `[--fresh] <TICKET_ID> <gate-id>` \| `--spot-check <TICKET_ID>` \| `--status <TICKET_ID>` |
| `check-merge-readiness.sh` | Deterministic pre-merge gate for the auditor (agent-merge): CI green on evidence (CON-207: an empty check list is not green; polling through running checks), PR mergeable, base contained in the branch (exit 6, CON-236), this run's gates passed, reviewed source not stale (CON-166) | `<WORKTREE_PATH> <BRANCH> <TICKET_ID> <ARCHIVE_PREFIX>` |
| `check-pr-mergeable.sh` | Pre-present mergeable check for the orchestrator's Delivery phase (CON-122): merges the base in once when GitHub says BEHIND, or, with `--update-base`, whenever the head lacks the base (shared `lib/pr-reconcile.sh`), judges CI on evidence (shared `lib/ci-gate.sh` and `lib/ci-rollup.cjs`, CON-207: an empty check list is not green, `ci.requiredChecks` must be present, a list for another commit is not judged), then requires `mergeable != CONFLICTING` and `mergeStateStatus == CLEAN` before a PR is ever presented as "ready" — human-merge path had no equivalent to `check-merge-readiness.sh`'s conditions 1-2 | `<WORKTREE_PATH> <BRANCH> [--update-base]` |
| `merge-pr.sh` | The auditor's one merge command (CON-236): re-checks everything, then `gh pr merge --match-head-commit`; reports `MERGED`/`RACED` | `<TICKET_ID> <AUDITED_HEAD>` |
| `stack.sh` | Finished tickets as one GitHub PR stack (CON-323): offer, build, rebuild, open, landed, close. See `docs/ticket-stacks.md` | `offer <T> <true\|false> <title> <body>`, `build [--human] <T>...`, `rebuild\|open\|landed\|close <STACK>` |
| `check-stack-readiness.sh` | The pre-merge gate of a stack (CON-323): same exit codes as `check-merge-readiness.sh`; prints `HEADS` and `PASS` | `<STACK> [--audit]` |
| `merge-stack.sh` | The auditor's one merge command for a stack (CON-323): all PRs in one pinned request, or none | `<STACK> <head,head,...>` |
| `resolve-review-base.sh` | Resolve the review diff base ONCE per run (CON-152): merge-base of HEAD against a freshly-fetched `<remote>/<baseBranch>`, recorded as `REVIEW_BASE_SHA` in `workflow-state.md` so every review-bearing role diffs the identical surface instead of a bare, never-advancing local base ref | `<WORKTREE_PATH> [BASE_BRANCH] [BASE_REMOTE]` |
| `cleanup.sh`        | Stop servers, tear down recorded fixtures, remove worktree | `<WORKTREE_PATH> <DEV_PORT> <BACKEND_PORT>`                 |
| `fixtures.sh` | The per-run fixture ledger (CON-157): records the dev-datastore items a run creates or modifies, and removes the created ones by exact id through the project's `devData` commands, confirming each. A row nobody recorded is found only by the project's `probe`; without one it stays unreported. See `docs/config-reference.md` | `record <TICKET> created\|modified <kind> <id> [note]` \| `check <TICKET>` \| `teardown <TICKET>` \| `release <TICKET> <kind> <id> <reason>` |
| `emit-event.sh`     | Append a dashboard event; `--await` blocks for an answer   | `<kind> [--await] k=v ...`                                  |
| `persist-evidence.sh` | Copy an artifact into the main checkout, print a durable ref | `<TICKET_ID> <SOURCE_PATH>`                               |
| `report-cost.sh` | Stop + SessionEnd + SubagentStop hook (CON-265): records a transcript's token counts as `run.cost` events, once per message (`lib/usage.cjs`); dollars only with `CONCERTINO_COST_USD=1`. On `SubagentStop` of a concertino role agent it also records `agent.return` (CON-361), with no transcript text. Wired by `concertino sync` unless `costTracking` is off; see `docs/config-reference.md` | reads a hook payload on stdin |
| `agent-guard.cjs` | PreToolUse hook (CON-261): refuses a tool call that reads or prints a secrets file; exit 2 with a message. With the follow-up policy set it also judges Linear filing calls (CON-295, names in `lib/linear-tools.cjs`). Wired by `concertino sync`; see `docs/agent-guard.md` | reads a hook payload on stdin; `--in-place-edits=refuse\|allow` |
| `yield-guard.cjs` | PostToolUse + SubagentStop hook (CON-146): stops an orchestrator sub-agent ending its turn while an agent it launched or resumed is running. Ships always; wired by `concertino sync` only with `yieldGuard.enabled`; see `docs/yield-guard.md` | reads a hook payload on stdin; `--max-wait-minutes=N` |
| `env-keys.cjs` | Print the key names of an env file, never the values | `<FILE>` |
| `redact-secrets.cjs` | Write a masked copy of a file (used by `persist-evidence.sh`) | `<SOURCE> <DEST>` |
| `set-ticket-state.sh` | Set a local ticket's state (write-back seam for `ticketProvider.kind: "local"`) | `<tickets-dir> <TICKET_ID> <state>`               |
| `gather-escalation-context.sh` | Format a structured context block for an escalation kind | `<dependency\|api-change\|budget\|blocker\|contradiction\|ticket-ambiguity\|ticket-drift> k=v ...` |
| `triage-followup.sh` | Classify a suggested follow-up as fold-in/standalone from file overlap + caller-supplied judgment; with `follow-up-policy.json` beside it, small work is `fold-in` at any overlap (CON-295) | `description=... files=... ac_relevant=<yes\|no> effort=<small\|large> worktree=... [base=...] [pr=merged]` |
| `follow-up-policy.cjs` | The follow-up policy (CON-295), only when `ticketProvider.followUpPolicy` is set: `labels` works out a follow-up's labels, `dispatch` refuses a parked ticket by asking the tracker (`setup-worktree.sh` runs it), and refuses a ticket whose label differs from the parked label only in case or white space (names match exactly, a near miss is not ignored), `check` reads a filed ticket back (on GitHub it takes the issue's number, `#12` or `12`, and nothing else). For Linear and GitHub; the local provider is not supported yet. Reads `follow-up-policy.json` beside it. See `docs/config-reference.md` | `labels priority=<word> [labels=...]` \| `dispatch <ID>` \| `check <ID> [priority=<word>]` |
| `next-report-number.sh` | Collision-safe, disk-derived filename number for the evaluator's/skeptic's next review report: one above the highest in the change directory, its live and archived folders, and every run's evidence store; `FAIL` if one of those cannot be read | `<change-dir> <kind>`                    |
| `await-commit.sh` | Delivery's commit wait (CON-225): `start` records HEAD in a fresh state directory, the caller launches the commit so its exit status lands there, `wait` (bounded, wall clock, built on `await-sentinel.sh`) succeeds only if the status is 0 AND HEAD moved. Exit 0 `READY`, 1 `FAIL`, 2 `FAIL` (usage or unreadable state), 3 `PENDING`; never runs or re-runs the commit | `start <WORKTREE_PATH>` \| `wait <STATE_DIR> <TIMEOUT_SEC>` |
| `prior-reports.sh` | Print every earlier design-gate skeptic report, verbatim and in round order, for the next round to disposition (CON-199). `FAIL` with nothing on stdout on a missing directory or an unreadable or empty report | `<change-dir> skeptic-design` |
| `watchdog.sh`        | Two-signal fleet staleness watchdog (CON-177): polls transcript mtimes and exits (nonzero, diagnose-first text) on a stall; stands down silently when no lane is tracked live | `<tasks-dir> <lanes-file>` |

### Run facts (CON-361)

The log says which agents are out, which came back and which question each
answer belongs to:

| Event | Written by | Fields |
| --- | --- | --- |
| `agent.spawn`, `agent.resume` | orchestrator | `agent`, `gate=design\|evaluator\|final\|merge` (filled for the evaluator and auditor); `agent_id` on a resume; `reason` after the `pr` event |
| `agent.return` | `report-cost.sh` (`role=script`); the orchestrator when a call errors or returns nothing | `agent`, `agent_id`, `outcome=finished\|error\|empty` |
| `budget.grant` | orchestrator | `gate`, `rounds`, `reason`, `escalation_id` |

`lib/run-facts.cjs <main checkout> <TICKET>` joins them and prints one
`RUN-FACT missing: ...` line per gap. It always exits 0. `cleanup.sh` runs it
before `run.end` and records a `gate.warning gate=run-facts` when it names any.
Ids and returns exist only on Claude Code with cost tracking on.

`resolve-speed.sh` reads `scripts/concertino/speeds.json` (rendered by
`concertino sync` alongside `.concertino.env`, from the config's `budgets`/
`speeds`/`modelTiers`/`models` blocks) — it never re-implements the
defaulting/merge logic itself, only the final speed lookup. See
its own header comment for the full contract, and `docs/config-reference.md`
for the config shape.

`run-gate.sh` reads `gates.json` (written by `concertino sync` from the same
config as the role text) in the main checkout's `scripts/concertino/`, or beside
itself when that file is absent; it never reads `concertino.config.json`. The
command runs through `bash -c` in the caller's cwd, its output is printed when
it ends, and a failed emit is reported on stderr without changing the exit
status. `first_error` is the first output line that looks like an error, else
the last non-empty line, else `exit <n>`; it is redacted, then cut to 300
characters.

CON-264: the `gate.result` event is the record a later call reuses. It carries
the code `key`, the command, `exit_code`, `commit`, `worktree` and the redacted
log in `.concertino/runs/<TICKET>/gate-logs/` with its hash. All judgement is in
`lib/gate-records.cjs`; see "`gateReuse`" in `docs/config-reference.md`.
`--spot-check` ends with `SPOT-CHECK PASS|FAIL <id>`, `NONE` or `SKIPPED`;
callers act on that line, not the exit status.

`.instrumentation-manifest.json` is the render manifest, written by
`concertino sync` beside these scripts. `files`/`digest` are the CON-191
script digest; `rendered` lists every path the sync wrote, relative to the
project root. `setup-worktree.sh` copies each listed path that git did not
check out into a new worktree, and fails before creating one if the manifest
is missing or lists a path the main checkout lacks. `assert-phase.sh setup`
checks every listed path exists in the worktree. That is what lets a project
gitignore its rendered output; see "Rendered output" in
`docs/config-reference.md`.

`follow-up-policy.json` (CON-295) is written beside them only when
`ticketProvider.followUpPolicy` is set, and removed on a later sync when it is
not. It holds the normalised policy that `follow-up-policy.cjs`,
`triage-followup.sh` and `agent-guard.cjs` read. A missing file counts as "no
policy" only when the render manifest is readable and does not list it; a
listed but missing file refuses every command. See "Follow-up policy" in
`docs/config-reference.md`.

## Ports

Derived from the ticket number so parallel orchestrators never collide:
`DEV_PORT = frontendPortBase + N`, `BACKEND_PORT = backendPortBase + N`
(bases come from `concertino.config.json → worktree.ports`).

## .concertino.env (generated — do not edit by hand)

`concertino sync` writes these keys; the scripts read them. Re-run `sync` after
changing `concertino.config.json`.

```
CONCERTINO_BASE_BRANCH          # from project.baseBranch, e.g. main
CONCERTINO_WORKTREE_BASE        # e.g. .concertino/worktrees
CONCERTINO_FRONTEND_PORT_BASE   # e.g. 5173
CONCERTINO_BACKEND_PORT_BASE    # e.g. 8080
CONCERTINO_ENV_FILES            # space-separated, e.g. "backend/.env"
CONCERTINO_WORKTREE_HOOKS       # ;-separated, e.g. "npx husky install"
CONCERTINO_BACKEND_CWD          # e.g. backend
CONCERTINO_BACKEND_START        # e.g. PORT=$BACKEND_PORT sbt run   (no nohup/redirect)
CONCERTINO_BACKEND_HEALTH       # e.g. http://localhost:$BACKEND_PORT/health
CONCERTINO_BACKEND_TIMEOUT      # seconds
CONCERTINO_FRONTEND_CWD         # e.g. frontend
CONCERTINO_FRONTEND_START       # e.g. PORT=$DEV_PORT BACKEND_PORT=$BACKEND_PORT npm run dev
CONCERTINO_FRONTEND_HEALTH      # e.g. http://localhost:$DEV_PORT
CONCERTINO_FRONTEND_TIMEOUT     # seconds
```

Leave a `*_START` empty to skip that server (e.g. a frontend-only or CLI project
with no backend).

`CONCERTINO_BASE_REMOTE` (default `origin`) is not written by `sync` — set it in
the environment if your base branch lives on a differently-named remote.

## Branching base

`setup-worktree.sh` fetches `<remote>/<baseBranch>` and cuts **new** branches from
it, so a burst of sequential tickets doesn't branch from a local base that has
fallen behind the remote. The fetch is non-fatal: offline or remote-less runs fall
back to the local base branch, then to `HEAD`, with a `note:` line. Attaching to an
**existing** branch never re-bases — resuming a ticket must not move its branch.

## Not (yet) scripted

Delivery (squash, archive, PR) stays in the orchestrator because its commit
messages and PR body are content, not procedure.
