#!/usr/bin/env bash
# concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/cleanup.sh (the next sync overwrites local edits)
set -euo pipefail

# ===========================================================================
# cleanup.sh — canonical Phase-4 (post-merge) teardown for the ticket-delivery flow.
#
# Stops the dev servers bound to this ticket's ports, removes the worktree,
# and fast-forwards local <base> (default: main) to match the fetched remote
# (CON-25) — Phase 4 is the one moment the workflow knows, synchronously, that
# a merge just happened, so it is the natural place to bring the base forward
# before it goes stale for the next run. Safe to re-run.
#
# DESTRUCTIVE — Phase-4 only. This script removes the live worktree and kills
# the dev servers. It must run ONLY as the orchestrator's post-merge teardown,
# never mid-review. To guard against a stray invocation it refuses to do any
# work unless an explicit Phase-4 opt-in is present:
#   - the first argument is `--phase4`, OR
#   - the environment sentinel `CONCERTINO_PHASE4=1` is set.
# Without the opt-in it prints a refusal to stderr and exits 0 (safe no-op).
#
# Usage: cleanup.sh --phase4 [--force-teardown] <WORKTREE_PATH> <DEV_PORT> <BACKEND_PORT> [TICKET_ID]
#    or: CONCERTINO_PHASE4=1 cleanup.sh [--force-teardown] <WORKTREE_PATH> <DEV_PORT> <BACKEND_PORT> [TICKET_ID]
#
# CON-171: before any destructive step, refuses to remove the worktree while
# (Signal A) the auditor's script-owned lease is held, or (Signal B) a live
# process holds the worktree as its cwd (after a bounded 250ms/3s settle
# window, to tolerate a process this script has just killed). Signal A
# refuses immediately — a held lease is not a race. CON-157: it also refuses
# while `fixtures.sh teardown` fails for this ticket. `--force-teardown`
# overrides all three, loudly, and must be passed AFTER `--phase4`/instead of
# nothing before the opt-in sentinel — see the parsing block below.
#
# Prints "READY cleaned worktree=<path>" and, on every exit path past the
# --phase4 guard, a machine-parseable "RESULT ..." summary line (see
# print_result below) to stderr. Exits 0 ONLY when every hard-failing
# postcondition this script re-probes (worktree absent, local branch absent
# or intentionally left in place) was confirmed true; exits non-zero,
# naming the failing command and its stderr, the instant any of those git
# operations fails or a re-probed postcondition is found unmet. The ONE
# deliberately-tolerant exception is the fast-forward comparison of local
# <base> against the fetched remote (attempt_fast_forward, below): "main
# cannot fast-forward" (dirty tree / diverged base / fetch failed) is a
# distinct, reportable, non-fatal outcome and does NOT affect the exit code
# — a stale base is a risk for the NEXT run, never a reason to leave THIS
# already-merged ticket's worktree/branch teardown incomplete.
#
# CON-274: a worktree folder that is still there after `git worktree remove` is
# the one failure that does not exit at once: no branch is deleted, the
# fast-forward still runs, and the script then exits non-zero with no run.end.
# When git failed, the script deletes what is left only if it can show that is
# safe (wt_precheck and wt_postcheck); otherwise it names the path and why.
#
# CON-211: the repository acted on is derived from WORKTREE_PATH, never from
# the caller's cwd, and verified before any side effect; an underivable root
# fails with every RESULT field `not-attempted` and nothing touched. GIT_* is
# stripped from this process, the script cd's into the target repository, and
# the helpers it runs (stop-servers.sh, emit-event.sh, tui-attached.sh) and
# its .concertino.env come from the target's scripts/concertino/ when present.
# ===========================================================================

# Phase-4 guard: proceed with the destructive steps only on explicit opt-in.
if [ "${1:-}" = "--phase4" ]; then
  shift
elif [ "${CONCERTINO_PHASE4:-}" != "1" ]; then
  echo "cleanup.sh: refusing to run — this is a Phase-4 (post-merge) teardown that" >&2
  echo "removes the live worktree and kills the dev servers. It is invoked only by" >&2
  echo "the orchestrator after merge. Pass --phase4 as the first argument (or set" >&2
  echo "CONCERTINO_PHASE4=1) to proceed. No-op; nothing changed." >&2
  exit 0
fi

# --force-teardown (CON-171): consumed only AFTER the --phase4/
# CONCERTINO_PHASE4 opt-in check above, per design.md Decision 4 — it never
# precedes --phase4, because --phase4 must remain the first argument for that
# guard to see it. Overrides the CON-171 lease/process-holder refusal below,
# loudly (it always reports what it is overriding). No environment variable
# or default can reach this — it is an explicit CLI flag only.
FORCE_TEARDOWN=0
if [ "${1:-}" = "--force-teardown" ]; then
  FORCE_TEARDOWN=1
  shift
fi
# A mistyped flag (still starting with `--`) must fail loudly rather than
# silently bind as WORKTREE_PATH — without this, a typo like
# `--force-teardwn` would become `WORKTREE_PATH="--force-teardwn"`.
case "${1:-}" in
  --*)
    echo "cleanup.sh: unrecognized flag '${1}' — usage: cleanup.sh --phase4 [--force-teardown] <WORKTREE_PATH> <DEV_PORT> <BACKEND_PORT> [TICKET_ID]" >&2
    exit 1
    ;;
esac

WORKTREE_PATH="${1:?usage: cleanup.sh --phase4 [--force-teardown] <WORKTREE_PATH> <DEV_PORT> <BACKEND_PORT> [TICKET_ID]}"
DEV_PORT="${2:-}"
BACKEND_PORT="${3:-}"
TICKET_ID="${4:-}"

# ---------------------------------------------------------------------------
# RESULT-line fields, declared to defined defaults immediately — before
# REPO_ROOT, before anything else that can fail (design.md Decision 4). This
# is what lets fail()/print_result() emit a coherent RESULT line even from
# the very first hard-failing call, without dereferencing an unset variable
# under `set -u`.
# ---------------------------------------------------------------------------
WT_OK="not-attempted"
BRANCH=""
BRANCH_LOCAL="not-attempted"
BRANCH_REMOTE="not-attempted"
FF_STATUS="not-attempted"
FIXTURES_STATUS="not-attempted"

# print_result: the machine-parseable summary line, printed to STDERR
# deliberately (never stdout) — several call sites below invoke run_git via
# `VAR="$(run_git ...)"` command substitution (e.g. REPO_ROOT), and a
# command substitution only ever captures the subshell's stdout. A RESULT
# line on stdout would be silently captured and discarded on exactly that
# failure path, reproducing the very "failure happened but nothing legible
# came out" defect this script exists to close (design-gate round 3, change
# request 1). Printed on every exit path past this point: success,
# fail()-driven hard failure (at whatever point it fires), and the existing
# tolerant fast-forward outcome.
print_result() {
  echo "RESULT worktree=${WT_OK} branch_local=${BRANCH_LOCAL} branch_remote=${BRANCH_REMOTE} base=${FF_STATUS} fixtures=${FIXTURES_STATUS}" >&2
}

# fail: the one exit path for every hard-failing git operation below.
# Always prints whatever RESULT state has been confirmed so far (never
# nothing) to stderr before exiting non-zero, so a caller inspecting stderr
# always finds exactly one RESULT line regardless of how early the failure
# occurred.
fail() {
  echo "cleanup.sh: FAILED: $1" >&2
  print_result
  exit 1
}

# run_git <description> -- <command...>: wraps a single hard-failing git (or
# git_child) invocation. On success, prints the command's stdout on stdout
# and returns 0 — safe to use as `VAR="$(run_git ...)"`. On failure, prints
# "cleanup.sh: FAILED <description>: <command>" plus the command's own
# stderr (captured via a temp file, not `2>&1`, which would corrupt a stdout
# capture) to stderr, then calls fail() to exit non-zero. This is what makes
# the failure message name the specific failing command and isolate its
# stderr, and what makes the RESULT line reliably reflect what happened
# regardless of exactly where in the script a failure occurs (design.md
# Decision 2).
run_git() {
  local desc="$1"; shift
  [ "${1:-}" = "--" ] && shift
  local out err rc
  err="$(mktemp)"
  if out="$("$@" 2>"$err")"; then
    rc=0
  else
    rc=$?
  fi
  if [ "$rc" -ne 0 ]; then
    echo "cleanup.sh: FAILED ${desc}: $*" >&2
    sed 's/^/  /' "$err" >&2
    rm -f "$err"
    fail "${desc}"
  fi
  rm -f "$err"
  printf '%s' "$out"
}

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck disable=SC1091
source "${SCRIPT_DIR}/lib/git-child-env.sh"
# shellcheck disable=SC1091
source "${SCRIPT_DIR}/lib/auditor-lease.sh"
# shellcheck disable=SC1091
source "${SCRIPT_DIR}/lib/run-end-status.sh"
# CON-232: the ticket-state lock and replay; released on any exit.
# shellcheck disable=SC1091
source "${SCRIPT_DIR}/lib/ticket-state.sh"
trap ts_lock_release EXIT

# ---------------------------------------------------------------------------
# CON-211: the repository this script acts on is derived from WORKTREE_PATH,
# never from the caller's cwd (design.md decisions 1-3). Everything below
# happens before any side effect: no server is stopped, no lease or holder is
# probed and no event is emitted until REPO_ROOT is known and verified.
# ---------------------------------------------------------------------------

# Decision 2: strip every GIT_* variable from THIS process (the same prefix
# strip git_child applies per call). lease_resolve_root, emit-event.sh and
# tui-attached.sh call bare `git`, and an inherited GIT_DIR/GIT_COMMON_DIR
# would beat cwd and point the lease check at another repository, where it
# would find no lease and fail open.
# shellcheck disable=SC2046
unset -v $(compgen -v GIT_ 2>/dev/null) 2>/dev/null || true

# root_fail: the underivable-root failure. Nothing has been touched yet, so
# every RESULT field is still `not-attempted`.
root_fail() {
  echo "cleanup.sh: FAILED: cannot derive the repository root from ${WORKTREE_PATH}: $1" >&2
  print_result
  exit 1
}

# _canon_dir DIR: canonical absolute path of an existing directory.
_canon_dir() ( cd -P "$1" 2>/dev/null && pwd -P )

# _rp DIR ARG...: `git -C DIR rev-parse ARG...` with GIT_* stripped. On
# failure it names the command and isolates git's own stderr (on stderr,
# never stdout, so a $(...) capture cannot swallow it), then returns 1.
_rp() {
  local d="$1" errf
  shift
  errf="$(mktemp)"
  if git_child -C "$d" rev-parse "$@" 2>"$errf"; then
    rm -f "$errf"
    return 0
  fi
  echo "cleanup.sh: git -C ${d} rev-parse $* failed:" >&2
  sed 's/^/  /' "$errf" >&2
  rm -f "$errf"
  return 1
}

# _common_dir DIR: canonical absolute git common dir for an existing DIR.
_common_dir() {
  local c
  c="$(_rp "$1" --path-format=absolute --git-common-dir)" || return 1
  [ -n "$c" ] || return 1
  _canon_dir "$c"
}

# A relative argument is what the caller typed: resolve it against their cwd.
case "$WORKTREE_PATH" in
  /*) ;;
  *) WORKTREE_PATH="$(pwd -P)/${WORKTREE_PATH}" ;;
esac
WORKTREE_PATH="${WORKTREE_PATH%/}"

if [ -d "$WORKTREE_PATH" ]; then
  WT_PRESENT=1
  WORKTREE_PATH="$(_canon_dir "$WORKTREE_PATH")" || root_fail "the path cannot be entered"
  _top="$(_rp "$WORKTREE_PATH" --show-toplevel)" \
    || root_fail "it is not inside a git work tree"
  _top="$(_canon_dir "$_top")" || root_fail "its work-tree top level cannot be entered"
  [ "$_top" = "$WORKTREE_PATH" ] \
    || root_fail "it is not the top level of a git work tree (the top level is ${_top})"
  _COMMON="$(_common_dir "$WORKTREE_PATH")" || root_fail "its git common dir cannot be read"
else
  # Absent (idempotent re-run, or "branch left behind"): derive from the
  # nearest existing ancestor, then require the path to lie inside the
  # verified main checkout below.
  WT_PRESENT=0
  _anc="$WORKTREE_PATH"
  _rest=""
  while [ ! -d "$_anc" ]; do
    _rest="/${_anc##*/}${_rest}"
    _anc="${_anc%/*}"
    [ -n "$_anc" ] || _anc="/"
  done
  # The missing part cannot be canonicalised, so `.`/`..` there could walk
  # the path out of the repository after the containment check: refuse it.
  case "${_rest}/" in
    */./*|*/../*) root_fail "the absent part of the path contains '.' or '..'" ;;
  esac
  _anc="$(_canon_dir "$_anc")" || root_fail "its nearest existing ancestor cannot be entered"
  WORKTREE_PATH="${_anc%/}${_rest}"
  _COMMON="$(_common_dir "$_anc")" \
    || root_fail "its nearest existing ancestor (${_anc}) is not inside a git repository"
fi

# Decision 1: the parent of the common dir is only a CANDIDATE main checkout.
# Accept it only if it is itself a work-tree top level whose own common dir is
# the one derived above. Submodules and --separate-git-dir repositories fail
# here, where the parent can lie inside an unrelated repository.
_CANDIDATE="$(_canon_dir "${_COMMON%/*}")" \
  || root_fail "the candidate main checkout (parent of ${_COMMON}) cannot be entered"
_ctop="$(_rp "$_CANDIDATE" --show-toplevel)" \
  || root_fail "the candidate main checkout ${_CANDIDATE} is not a git work tree (submodule or separate git dir?)"
_ctop="$(_canon_dir "$_ctop")" || root_fail "the candidate main checkout's top level cannot be entered"
_ccommon="$(_common_dir "$_CANDIDATE")" || _ccommon=""
if [ "$_ctop" != "$_CANDIDATE" ] || [ "$_ccommon" != "$_COMMON" ]; then
  root_fail "the candidate main checkout ${_CANDIDATE} does not own ${_COMMON} (submodule or separate git dir?)"
fi
if [ "$WT_PRESENT" -eq 1 ]; then
  [ "$WORKTREE_PATH" != "$_CANDIDATE" ] \
    || root_fail "it is the main checkout itself, not a linked worktree"
else
  case "$WORKTREE_PATH" in
    "$_CANDIDATE"/*) ;;
    *) root_fail "the absent path does not lie inside the repository ${_CANDIDATE}" ;;
  esac
fi
REPO_ROOT="$_CANDIDATE"

# Decision 2: operate from the target repository from here on. This also keeps
# the script's own subshells out of the worktree during the cwd-holder probe.
cd "$REPO_ROOT"

# Decision 3: helpers and configuration follow the target repository. The
# programs this script executes come from the target's scripts/concertino/
# when present there, else from beside this script; sourced lib/*.sh stay
# this script's own.
_helper() {
  if [ -x "${REPO_ROOT}/scripts/concertino/$1" ]; then
    printf '%s' "${REPO_ROOT}/scripts/concertino/$1"
  else
    printf '%s' "${SCRIPT_DIR}/$1"
  fi
}
STOP_SERVERS="$(_helper stop-servers.sh)"
EMIT_EVENT="$(_helper emit-event.sh)"
TUI_ATTACHED="$(_helper tui-attached.sh)"

# _env_file: the target's own env file; else the one beside this script only
# when this script lives inside the target; else none (built-in defaults).
# Re-evaluated at each use, so a file delivered by the fast-forward is found.
_SCRIPT_DIR_CANON="$(_canon_dir "$SCRIPT_DIR")" || _SCRIPT_DIR_CANON="$SCRIPT_DIR"
_env_file() {
  if [ -f "${REPO_ROOT}/scripts/concertino/.concertino.env" ]; then
    printf '%s' "${REPO_ROOT}/scripts/concertino/.concertino.env"
    return 0
  fi
  case "${_SCRIPT_DIR_CANON}/" in
    "${REPO_ROOT}"/*)
      if [ -f "${SCRIPT_DIR}/.concertino.env" ]; then
        printf '%s' "${SCRIPT_DIR}/.concertino.env"
        return 0
      fi
      ;;
  esac
  return 1
}
if ENV_FILE="$(_env_file)"; then
  # shellcheck disable=SC1090
  source "$ENV_FILE"
fi

# `concertino sync`'s renderEnv writes both CONCERTINO_BASE_BRANCH and
# CONCERTINO_BASE_REMOTE (see bin/concertino), the latter from
# project.baseRemote (defaulting to origin). Default both with
# ${VAR:-default} anyway, matching setup-worktree.sh's own fallback, so this
# is correct even against a stale .concertino.env rendered before this field
# existed, or one that predates a `concertino sync` re-run.
BASE_REMOTE="${CONCERTINO_BASE_REMOTE:-origin}"
BASE_BRANCH="${CONCERTINO_BASE_BRANCH:-main}"

# Phase-4 cleanup only runs post-merge, so reaching here means the run shipped.
# The canonical ticket ID arrives as the explicit 4th argument (CON-64); the
# worktree-basename inference stays only as a fallback for call sites rendered
# before the argument existed. Inference is not reliable — a branch without
# the <type>/<desc>/<TICKET-ID> suffix makes the basename a non-ticket, and
# the run.end at the bottom of this script would then never be tagged, leaving
# the run permanently non-terminal on the dashboard. Resolved up front (moved
# ahead of the worktree-removal step) because branch resolution on the
# worktree-absent path reads this ticket's run log (CON-205).
# shellcheck disable=SC1091
source "${SCRIPT_DIR}/lib/ticket-id.sh" || { echo "cleanup.sh: FAILED: lib/ticket-id.sh is missing (run \`concertino sync\`)" >&2; exit 1; }
T="$(ticket_id_canonical "${TICKET_ID:-${WORKTREE_PATH##*/}}")" || exit 1

# Stop dev servers on this ticket's ports (no-op if already down).
# stop-servers.sh takes recorded server process groups down first; fuser
# stays as the backstop for anything still listening.
"$STOP_SERVERS" "$WORKTREE_PATH" "$DEV_PORT" "$BACKEND_PORT" >/dev/null 2>&1 || true
[ -n "$DEV_PORT" ]     && fuser -k "${DEV_PORT}/tcp"     2>/dev/null || true
[ -n "$BACKEND_PORT" ] && fuser -k "${BACKEND_PORT}/tcp" 2>/dev/null || true

# now_ms (lib/now-ms.sh, CON-283): millisecond epoch for the Signal B settle-window
# deadline below. It never fails, so it cannot abort this script under `set -e`.
# shellcheck disable=SC1091
source "${SCRIPT_DIR}/lib/now-ms.sh"

# --- Signal B helper (complementary, best-effort): live process cwd probe --
# `/proc/<pid>/cwd` scan, Linux-only — degrades to "no holders found" (and
# allows teardown) on any platform without /proc, restoring today's behavior
# rather than inventing a new failure (design.md Decision 2). Excludes the
# LITERAL ancestor pid chain only (self -> PPid -> ... -> 1), never siblings
# or other descendants (design.md "Self-exclusion, specified narrowly").
# Defined unconditionally (used both by the guard below and by the
# --force-teardown override-reporting path) rather than nested inside either
# branch.
# worktree_holders TARGET
#
# Prints matching "pid cmdline" lines to stdout. Deliberately called by its
# callers below with a plain `>` FILE REDIRECTION on the function call
# itself — e.g. `worktree_holders "$WORKTREE_PATH" > "$tmp"` — never wrapped
# in `$(...)` command substitution. `$(...)` capture forks a subshell to
# read the pipe, and that subshell inherits the CALLER's cwd — which, at
# every call site here, is WORKTREE_PATH itself or a directory beneath it.
# That transient subshell is a live process holding the worktree as its cwd
# for the scan's own duration, and it is a DESCENDANT of $$, never an
# ancestor, so the ancestors-only exclusion (by design) does not exclude it
# — the scan would self-refuse on its own machinery. A plain `>` redirection
# on a function call, by contrast, does not fork: the function body runs in
# the current shell process, so no extra transient holder is ever created.
worktree_holders() {
  [ -d /proc ] || return 0
  local target="$1"
  local -a exclude=()
  local p="$$"
  while [ -n "$p" ] && [ "$p" != "0" ]; do
    exclude+=("$p")
    [ "$p" = "1" ] && break
    p="$(awk '{print $4}' "/proc/${p}/stat" 2>/dev/null || true)"
  done
  # A per-pid `readlink` (rather than one batched multi-argument call) is
  # deliberate, not unoptimised — CON-171 final-gate skeptic review, round
  # 1, CR-1. A batched `readlink "${targets[@]}"` was tried; it silently
  # OMITS its output line not only for a pid that vanishes mid-scan but for
  # ANY `/proc/<pid>/cwd` it cannot read, which in practice is every
  # root-owned process — measured on a real host: 581 candidate pids, 252
  # output lines. That made the line-count-mismatch fallback (this same
  # per-pid loop) the path actually taken on essentially every scan, so the
  # "fast path" was dead code carrying real complexity for no measured
  # benefit. The wall-clock deadline (below, in the caller) is what actually
  # bounds this — a full scan measures ~0.3s against the 3s bound (see
  # design.md Decision 3) — so the per-pid form is kept for simplicity in
  # the highest-blast-radius script in this repo, not replaced.
  local pid cwd excluded e
  local pid_dir
  for pid_dir in /proc/[0-9]*; do
    pid="${pid_dir#/proc/}"
    excluded=0
    for e in "${exclude[@]}"; do
      if [ "$pid" = "$e" ]; then excluded=1; break; fi
    done
    [ "$excluded" -eq 1 ] && continue
    # Tolerate the pid vanishing mid-scan, or its `cwd` being unreadable for
    # any other reason (e.g. a root-owned process, see above) — skip rather
    # than abort under set -e.
    cwd="$(readlink "/proc/${pid}/cwd" 2>/dev/null)" || continue
    [ -z "$cwd" ] && continue
    case "$cwd" in
      "$target"|"$target"/*)
        local cmd
        cmd="$(tr '\0' ' ' < "/proc/${pid}/cmdline" 2>/dev/null || true)"
        printf '%s %s\n' "$pid" "${cmd:-<unknown>}"
        ;;
    esac
  done
  return 0
}

# ===========================================================================
# CON-171: Phase-4 teardown guard. Runs strictly BEFORE any destructive step
# (worktree removal, branch deletion, base fast-forward — design.md
# Decision 5), so a refusal leaves the run in exactly the state it was in,
# fully retryable. `fail()` is reused for both refusals: exactly one RESULT
# line is printed with the worktree reported as not removed, and the
# orchestrator's existing non-zero-exit handling (a BLOCKER) applies with no
# change.
# ===========================================================================
if [ "$FORCE_TEARDOWN" -ne 1 ]; then
  # --- Signal A (load-bearing): the auditor's script-owned lease -----------
  # Matched on the RECORDED WORKTREE PATH, never on `T` (design.md Decision
  # 2) — `T` below is basename-inferred when TICKET_ID is omitted, which for
  # a non-conforming branch name is not a ticket id at all. Refuses
  # IMMEDIATELY, with no settle window: a held lease is not a race.
  LEASE_ROOT="$(lease_resolve_root)" || LEASE_ROOT=""
  if [ -z "$LEASE_ROOT" ]; then
    # Fail CLOSED: an unresolvable root means the guard cannot answer its own
    # question, and this is an irreversible operation (design.md Decision 2).
    fail "could not resolve run root — cannot check for a held auditor lease (use --force-teardown to override)"
  fi
  # CON-273: a lease whose auditor the run log records as returned is removed.
  while LEASE_FILE="$(lease_find_by_worktree "$LEASE_ROOT" "$WORKTREE_PATH")"; do
    if LEASE_WHY="$(lease_auditor_returned "$LEASE_FILE")" && rm -f "$LEASE_FILE" 2>/dev/null; then
      echo "cleanup.sh: set aside auditor lease ${LEASE_FILE}: ${LEASE_WHY}" >&2
      continue
    fi
    LEASE_SCRIPT="$(lease_field "$LEASE_FILE" script 2>/dev/null || true)"
    LEASE_TICKET="$(lease_field "$LEASE_FILE" ticket 2>/dev/null || true)"
    LEASE_PID="$(lease_field "$LEASE_FILE" pid 2>/dev/null || true)"
    LEASE_TS="$(lease_field "$LEASE_FILE" ts 2>/dev/null || true)"
    fail "refusing to remove worktree — auditor lease held: ${LEASE_FILE} (script=${LEASE_SCRIPT} ticket=${LEASE_TICKET} pid=${LEASE_PID} acquired=${LEASE_TS}). The auditor may still be writing into this worktree. A plain re-run of 'cleanup.sh --phase4' often succeeds once it finishes; use --force-teardown only if the holder is confirmed stuck."
  done

  # --- CON-323: only `close` ends a stack. The run.end written below would let
  # an open one be pruned later, with every hold on its pull requests.
  if [[ "$T" =~ ^STACK-[0-9]+$ ]] && [ -f "${SCRIPT_DIR}/lib/stack.cjs" ]; then
    _state="$(node "${SCRIPT_DIR}/lib/stack.cjs" state "$REPO_ROOT" "$T" 2>/dev/null)" || _state=unreadable
    case "$_state" in
      open|partial|unreadable) fail "refusing to remove worktree — ${T} is ${_state}, not closed: run stack.sh close ${T} first" ;;
    esac
  fi

  # --- Signal B: bounded settle-window probe, using worktree_holders above -
  # Bounded settle window (design.md Decision 3): re-probe every 250ms up to
  # 3s, refusing only if the holder set is non-empty at the moment the bound
  # elapses. A holder seen early but gone by the bound does NOT refuse; the
  # script never waits past the bound.
  #
  # The bound is a genuine WALL-CLOCK DEADLINE, captured ONCE up front —
  # NOT a running sum of `sleep` durations. A sum-of-sleeps undercounts by
  # exactly the cost of `worktree_holders` itself (a scan of every live
  # pid), which is real and grows with the machine's own pid count/load —
  # an earlier version of this loop measured ~9.5s wall time for a
  # documented 3s bound on a moderately busy machine (CON-171 evaluation
  # cycle 1, CR-1). Checked both right after the probe returns (so a probe
  # that alone consumed the whole bound still breaks immediately, without
  # sleeping past it) and there is nothing else to check before sleeping —
  # the same comparison covers both, since the sleep is the very next
  # statement.
  SETTLE_BOUND_MS=3000
  SETTLE_DEADLINE_MS=$(( $(now_ms) + SETTLE_BOUND_MS ))
  HOLDERS=""
  HOLDERS_TMP="$(mktemp)"
  while :; do
    worktree_holders "$WORKTREE_PATH" > "$HOLDERS_TMP"
    # `$(<file)` is bash's builtin file-read form of command substitution —
    # unlike `$(cat file)` it never forks a subshell (or an external `cat`)
    # to do it, so this read itself can never register as another
    # momentary, self-referential holder of WORKTREE_PATH.
    HOLDERS="$(<"$HOLDERS_TMP")"
    if [ -z "$HOLDERS" ]; then
      break
    fi
    if [ "$(now_ms)" -ge "$SETTLE_DEADLINE_MS" ]; then
      break
    fi
    sleep 0.25
  done
  rm -f "$HOLDERS_TMP"
  if [ -n "$HOLDERS" ]; then
    fail "refusing to remove worktree — live process(es) hold it as their working directory after a ${SETTLE_BOUND_MS}ms settle window:
$(printf '%s' "$HOLDERS" | sed 's/^/  pid /')
Use --force-teardown only if these are confirmed stuck (e.g. a server this script's own port-kill did not reach)."
  fi
fi

if [ "$FORCE_TEARDOWN" -eq 1 ]; then
  # Report what is being overridden, if anything, before proceeding — a
  # silent override would destroy exactly the diagnostic information an
  # operator needs (design.md Decision 4).
  _FT_LEASE_ROOT="$(lease_resolve_root 2>/dev/null)" || _FT_LEASE_ROOT=""
  if [ -n "$_FT_LEASE_ROOT" ]; then
    if _FT_LEASE_FILE="$(lease_find_by_worktree "$_FT_LEASE_ROOT" "$WORKTREE_PATH" 2>/dev/null)"; then
      echo "cleanup.sh: --force-teardown overriding held auditor lease: ${_FT_LEASE_FILE}" >&2
    fi
  fi
  _FT_HOLDERS_TMP="$(mktemp)"
  worktree_holders "$WORKTREE_PATH" > "$_FT_HOLDERS_TMP" 2>/dev/null || true
  _FT_HOLDERS="$(<"$_FT_HOLDERS_TMP")"
  rm -f "$_FT_HOLDERS_TMP"
  if [ -n "$_FT_HOLDERS" ]; then
    echo "cleanup.sh: --force-teardown overriding live worktree holder(s):" >&2
    printf '%s' "$_FT_HOLDERS" | sed 's/^/  pid /' >&2
  fi
fi

# ===========================================================================
# CON-157: remove what this run created in the project's dev datastore, before
# the worktree (the project's commands run from it) is destroyed. Idempotent:
# the orchestrator has usually already run it at Delivery. A failure refuses,
# so the run stays retryable; --force-teardown overrides it, loudly. The
# script's own output is prefixed so that this script's RESULT line stays the
# only one on stderr that starts with "RESULT".
# ===========================================================================
fixtures_failed() {
  FIXTURES_STATUS=fail
  if [ "$FORCE_TEARDOWN" -eq 1 ]; then
    echo "cleanup.sh: --force-teardown overriding a failed fixture teardown: $1" >&2
  else
    fail "refusing to remove worktree — $1 (fix it and re-run, or use --force-teardown to leave the items behind)"
  fi
}

# CON-211: the target repository's fixtures.sh; the one beside this script only
# when this script lives inside the target. fixtures.sh loads the config beside
# itself, so another repository's copy would run that repository's datastore
# commands against this one's ledger (the same rule as _env_file).
FIXTURES="${REPO_ROOT}/scripts/concertino/fixtures.sh"
if [ ! -f "$FIXTURES" ]; then
  case "${_SCRIPT_DIR_CANON}/" in
    "${REPO_ROOT}"/*) FIXTURES="${SCRIPT_DIR}/fixtures.sh" ;;
  esac
fi

if [ -f "$FIXTURES" ]; then
  FIXTURES_TMP="$(mktemp)"
  FIXTURES_RC=0
  (cd "$REPO_ROOT" && CONCERTINO_WORKTREE_PATH="$WORKTREE_PATH" bash "$FIXTURES" teardown "$T") \
    > "$FIXTURES_TMP" 2>&1 || FIXTURES_RC=$?
  sed 's/^/  fixtures: /' "$FIXTURES_TMP" >&2
  FIXTURES_STATUS="$(sed -n 's/^RESULT fixtures=\([a-z]*\).*/\1/p' "$FIXTURES_TMP" | tail -n 1)"
  rm -f "$FIXTURES_TMP"
  # Exit 3 is fixtures.sh saying `T` is not a ticket id, so there is no ledger
  # it could name. It judges the shape; this script does not (CON-64).
  if [ "$FIXTURES_RC" -eq 3 ]; then
    FIXTURES_STATUS=unchecked
    echo "cleanup.sh: note: '${T}' is not a ticket id — no fixture ledger was checked (pass TICKET_ID)" >&2
  elif [ "$FIXTURES_RC" -ne 0 ]; then
    fixtures_failed "fixture teardown failed for ${T}"
  fi
elif [ -f "${REPO_ROOT}/.concertino/runs/$(printf '%s' "$T" | tr '[:lower:]' '[:upper:]')/fixtures.tsv" ]; then
  fixtures_failed "${T} has a fixture ledger but ${FIXTURES} is missing (run \`concertino sync\`)"
else
  # A render from before the ledger existed, with nothing recorded.
  FIXTURES_STATUS=unchecked
fi

# ---------------------------------------------------------------------------
# Resolve BRANCH, remove the worktree, and set WT_OK — all before any branch
# deletion is attempted (git branch -D fails while a worktree still uses the
# branch — design.md Decision 3).
#
# BRANCH resolution is two-step (Decision 3a, revised design-gate round 2):
#   (a) worktree still present — parse `git worktree list --porcelain` for
#       the branch it has checked out, captured BEFORE removal.
#   (b) worktree already absent (the idempotent-re-run / "branch left
#       behind" case — the ticket's own most-cited real scenario) — take the
#       exact branch recorded for this run (recorded_branch, below). CON-205:
#       never a glob or any other pattern match; if no single existing ref can
#       be named, delete nothing and say why.
# ---------------------------------------------------------------------------

# recorded_branch LOG TICKET WORKTREE: prints the one branch that LOG's
# run.start events for TICKET at WORKTREE name. Exit 2: none. Exit 3: more
# than one. Any other non-zero: the log could not be read or parsed.
recorded_branch() {
  node -e '
    const fs = require("fs");
    const path = require("path");
    const [log, ticket, worktree] = process.argv.slice(1);
    const want = path.resolve(worktree);
    const branches = new Set();
    for (const line of fs.readFileSync(log, "utf8").split("\n")) {
      let e;
      try { e = JSON.parse(line); } catch { continue; }
      if (!e || e.kind !== "run.start" || e.ticket !== ticket) continue;
      if (typeof e.worktree !== "string" || !e.worktree) continue;
      if (path.resolve(e.worktree) !== want) continue;
      if (typeof e.branch === "string" && e.branch) branches.add(e.branch);
    }
    if (branches.size !== 1) process.exit(branches.size ? 3 : 2);
    process.stdout.write([...branches][0]);
  ' "$1" "$2" "$3" 2>/dev/null
}

# keep_branch REASON: the non-fatal decline on the worktree-absent path.
keep_branch() {
  echo "cleanup.sh: note: not deleting a branch for ${T}: $1" >&2
}

# ---------------------------------------------------------------------------
# CON-274: `git worktree remove --force` can unregister a worktree and still
# leave files behind. The script finishes such a removal with `rm -rf` only
# when every condition below holds; one that cannot be evaluated does not hold.
# wt_precheck (before git removes anything) and wt_postcheck (after git failed)
# return 1 with WT_UNSAFE naming the first unmet one. Both run with `set -e`
# suspended (their callers test them), so every command is checked here.
# ---------------------------------------------------------------------------

# wt_remains: anything at all at the path, a dangling link included.
wt_remains() { [ -e "$WORKTREE_PATH" ] || [ -L "$WORKTREE_PATH" ]; }

# wt_scan FILE: reads `git worktree list` afresh (through FILE) and sets
# WT_LISTED, WT_LISTED_BRANCH and WT_NESTED. Returns 1 if it cannot be read.
wt_scan() {
  local field wt="" seen=0
  WT_LISTED=0
  WT_LISTED_BRANCH=""
  WT_NESTED=""
  git_child -C "$REPO_ROOT" worktree list --porcelain -z > "$1" 2>/dev/null || return 1
  while IFS= read -r -d '' field; do
    case "$field" in
      "worktree "*)
        wt="${field#worktree }"
        seen=1
        case "$wt" in
          "$WORKTREE_PATH") WT_LISTED=1 ;;
          "$WORKTREE_PATH"/*) WT_NESTED="$wt" ;;
        esac
        ;;
      "branch refs/heads/"*)
        if [ "$wt" = "$WORKTREE_PATH" ]; then
          WT_LISTED_BRANCH="${field#branch refs/heads/}"
        fi
        ;;
    esac
  done < "$1"
  # The list always names at least the main checkout.
  [ "$seen" -eq 1 ]
}

wt_precheck() {
  local tmp err rc
  WT_UNSAFE=""
  if [ "$FORCE_TEARDOWN" -eq 1 ]; then
    WT_UNSAFE="--force-teardown was given, so the teardown guards were not required to pass"
    return 1
  fi
  tmp="$(mktemp)" && err="$(mktemp)" || { WT_UNSAFE="no temporary file could be created"; return 1; }
  rc=0
  _wt_precheck "$tmp" "$err" || rc=1
  rm -f "$tmp" "$err"
  return "$rc"
}

_wt_precheck() {
  local tmp="$1" err="$2" id log recorded entry xy p persisted rc
  wt_scan "$tmp" || { WT_UNSAFE="git worktree list failed before the removal"; return 1; }
  if [ "$WT_LISTED" -ne 1 ] || [ -z "$WT_LISTED_BRANCH" ]; then
    WT_UNSAFE="git did not list it as a worktree with a branch checked out"
    return 1
  fi
  [ -z "$WT_NESTED" ] || { WT_UNSAFE="another worktree lies beneath it: ${WT_NESTED}"; return 1; }

  id="$(lease_canonicalize "$T")"
  log="${REPO_ROOT}/.concertino/runs/${id}/events.jsonl"
  recorded="$(recorded_branch "$log" "$id" "$WORKTREE_PATH")" \
    || { WT_UNSAFE="the run log ${log} does not record exactly one branch for this path"; return 1; }
  [ "$recorded" = "$WT_LISTED_BRANCH" ] \
    || { WT_UNSAFE="the checked-out branch ${WT_LISTED_BRANCH} is not the recorded one (${recorded})"; return 1; }

  # The -c settings override configuration that hides changes from status. An
  # override can also hide one (ignoreCase, with an ignore negation that differs
  # in case), so status is read without them too and every entry of both counts.
  # Anything on stderr means git may not have seen everything (an unreadable
  # folder is only a warning, and its files are then not listed).
  local -a status=(status --porcelain -z --no-renames --untracked-files=all --ignore-submodules=none)
  if ! git_child -C "$WORKTREE_PATH" -c core.fileMode=true -c core.ignoreCase=false \
      -c core.fsmonitor=false -c core.untrackedCache=false \
      -c core.trustctime=true -c core.checkStat=default "${status[@]}" > "$tmp" 2> "$err" || [ -s "$err" ] \
    || ! git_child -C "$WORKTREE_PATH" "${status[@]}" >> "$tmp" 2> "$err" || [ -s "$err" ]; then
    WT_UNSAFE="git status failed or warned before the removal: $(head -n 1 "$err")"
    return 1
  fi
  while IFS= read -r -d '' entry; do
    xy="${entry:0:2}"
    p="${entry:3}"
    case "$p" in
      openspec/changes/workflow-state.md|openspec/changes/*/workflow-state.md) continue ;;
      openspec/changes/*)
        persisted="${REPO_ROOT}/.concertino/runs/${id}/evidence/${p}"
        if [ "$xy" = "??" ] \
          && [ -f "${WORKTREE_PATH}/${p}" ] && [ ! -L "${WORKTREE_PATH}/${p}" ] \
          && [ -f "$persisted" ] && [ ! -L "$persisted" ] \
          && cmp -s -- "${WORKTREE_PATH}/${p}" "$persisted"; then
          continue
        fi
        ;;
    esac
    WT_UNSAFE="uncommitted change before the removal: ${xy} ${p}"
    return 1
  done < "$tmp" || { WT_UNSAFE="the git status output could not be read"; return 1; }

  # status does not report changes to assume-unchanged (lower-case tag) or
  # skip-worktree (S) files.
  git_child -C "$WORKTREE_PATH" ls-files -v -z > "$tmp" 2>/dev/null \
    || { WT_UNSAFE="git ls-files failed before the removal"; return 1; }
  rc=0
  LC_ALL=C grep -z -q '^[a-zS]' "$tmp" || rc=$?
  case "$rc" in
    1) ;;
    0) WT_UNSAFE="files are marked assume-unchanged or skip-worktree"; return 1 ;;
    *) WT_UNSAFE="the git ls-files output could not be checked"; return 1 ;;
  esac

  # A submodule's own flags and settings can hide work from the status above,
  # and an uninitialised one's folder is not looked into at all.
  git_child -C "$WORKTREE_PATH" ls-files -s -z > "$tmp" 2>/dev/null \
    || { WT_UNSAFE="the submodules could not be listed"; return 1; }
  while IFS= read -r -d '' entry; do
    [[ "$entry" == 160000\ * ]] || continue
    p="${entry#*$'\t'}"
    persisted="${WORKTREE_PATH}/${p}"
    [ -e "$persisted" ] || [ -L "$persisted" ] || continue
    if [ -L "$persisted" ] || [ ! -d "$persisted" ] \
      || ! xy="$(find "$persisted" -mindepth 1 -maxdepth 1 -print -quit 2>/dev/null)" || [ -n "$xy" ]; then
      WT_UNSAFE="a submodule folder is not empty, so work in it could be hidden: ${p}"
      return 1
    fi
  done < "$tmp" || { WT_UNSAFE="the submodule list could not be read"; return 1; }

  # A clean filter decides what status compares, so it can hide any edit.
  git_child -C "$WORKTREE_PATH" ls-files -z > "$tmp" 2>/dev/null \
    && git_child -C "$WORKTREE_PATH" check-attr --stdin -z filter < "$tmp" > "$err" 2>/dev/null \
    || { WT_UNSAFE="the filter attributes could not be read"; return 1; }
  while IFS= read -r -d '' p && IFS= read -r -d '' entry && IFS= read -r -d '' xy; do
    case "$xy" in
      unspecified|unset) ;;
      *) WT_UNSAFE="a tracked file has a filter attribute, which can hide edits: ${p}"; return 1 ;;
    esac
  done < "$err" || { WT_UNSAFE="the filter attributes could not be read"; return 1; }
  return 0
}

wt_postcheck() {
  local tmp rc
  tmp="$(mktemp)" || { WT_UNSAFE="no temporary file could be created"; return 1; }
  rc=0
  _wt_postcheck "$tmp" || rc=1
  rm -f "$tmp"
  return "$rc"
}

_wt_postcheck() {
  local tmp="$1" real base field mp n=0
  wt_scan "$tmp" || { WT_UNSAFE="git worktree list failed after the removal"; return 1; }
  [ "$WT_LISTED" -eq 0 ] || { WT_UNSAFE="git still lists it as a worktree"; return 1; }
  [ -z "$WT_NESTED" ] || { WT_UNSAFE="another worktree lies beneath it: ${WT_NESTED}"; return 1; }

  if [ -L "$WORKTREE_PATH" ] || [ ! -d "$WORKTREE_PATH" ]; then
    WT_UNSAFE="the path is not a plain directory"
    return 1
  fi
  real="$(_canon_dir "$WORKTREE_PATH")" && [ "$real" = "$WORKTREE_PATH" ] \
    || { WT_UNSAFE="the path does not resolve to itself"; return 1; }

  base="${REPO_ROOT}/${CONCERTINO_WORKTREE_BASE:-.concertino/worktrees}"
  base="$(_canon_dir "$base")" || { WT_UNSAFE="the worktree folder ${base} cannot be entered"; return 1; }
  case "${REPO_ROOT}/" in
    "${base%/}/"*) WT_UNSAFE="the worktree folder ${base} holds the main checkout"; return 1 ;;
    "${WORKTREE_PATH}/"*) WT_UNSAFE="the path holds the main checkout"; return 1 ;;
  esac
  case "$WORKTREE_PATH" in
    "${base%/}"/?*) ;;
    *) WT_UNSAFE="it does not lie inside the worktree folder ${base}"; return 1 ;;
  esac

  # `rm -rf` would delete through a mount point.
  cat /proc/self/mountinfo > "$tmp" 2>/dev/null \
    || { WT_UNSAFE="/proc/self/mountinfo cannot be read"; return 1; }
  while read -r _ _ _ _ field _; do
    n=$((n + 1))
    printf -v mp '%b' "$field"
    case "$mp" in
      "$WORKTREE_PATH"|"$WORKTREE_PATH"/*) WT_UNSAFE="a mount point is at or beneath it: ${mp}"; return 1 ;;
    esac
  done < "$tmp"
  [ "$n" -gt 0 ] || { WT_UNSAFE="/proc/self/mountinfo cannot be read"; return 1; }

  if [ ! -d /proc ] || ! readlink /proc/self/cwd >/dev/null 2>&1; then
    WT_UNSAFE="process working directories cannot be read from /proc"
    return 1
  fi
  worktree_holders "$WORKTREE_PATH" > "$tmp" \
    || { WT_UNSAFE="processes working in it could not be looked up"; return 1; }
  [ ! -s "$tmp" ] || { WT_UNSAFE="a process has its working directory in it: $(head -n 1 "$tmp")"; return 1; }
  return 0
}

# remove_worktree: sets WT_OK. A folder that remains does not end the script
# here: the fast-forward still runs, and the script fails after it.
remove_worktree() {
  local errf rc=0 label=FAILED
  wt_precheck || true
  errf="$(mktemp)"
  git_child -C "$REPO_ROOT" worktree remove "$WORKTREE_PATH" --force >/dev/null 2>"$errf" || rc=$?
  if [ "$rc" -ne 0 ]; then
    wt_remains || label="note: nothing is left on disk, although this failed:"
    echo "cleanup.sh: ${label} remove worktree: git -C ${REPO_ROOT} worktree remove ${WORKTREE_PATH} --force" >&2
    sed 's/^/  /' "$errf" >&2
    if wt_remains && [ -z "$WT_UNSAFE" ] && wt_postcheck; then
      echo "cleanup.sh: note: removing what is left of the unregistered worktree: ${WORKTREE_PATH}" >&2
      rm -rf -- "$WORKTREE_PATH" || WT_UNSAFE="rm -rf could not remove everything"
    fi
  else
    WT_UNSAFE="git reported success, so something may have re-created it"
  fi
  rm -f "$errf"

  if ! wt_remains; then
    WT_OK=ok
    return 0
  fi
  WT_OK=fail
  echo "cleanup.sh: worktree still present after removal: ${WORKTREE_PATH}" >&2
  echo "  not deleted by this script: ${WT_UNSAFE:-it came back after rm -rf}" >&2
  errf="$(mktemp)"
  if wt_scan "$errf" && [ "$WT_LISTED" -eq 0 ]; then
    echo "  git no longer lists it: check the folder, remove it by hand, then re-run this command" >&2
  else
    echo "  git may still list it: resolve what stops 'git worktree remove', then re-run this command" >&2
  fi
  rm -f "$errf"
}

if [ -d "$WORKTREE_PATH" ]; then
  _wt=""
  while IFS= read -r line; do
    case "$line" in
      "worktree "*) _wt="${line#worktree }" ;;
      "branch refs/heads/"*)
        if [ "$_wt" = "$WORKTREE_PATH" ]; then
          BRANCH="${line#branch refs/heads/}"
        fi
        ;;
    esac
  done < <(git_child -C "$REPO_ROOT" worktree list --porcelain)

  # Probes the path IMMEDIATELY — a `worktree remove` that returns 0 but leaves
  # a directory behind sets WT_OK=fail just as a failed one does.
  remove_worktree
else
  # Already absent — the postcondition this field tracks is already true.
  WT_OK=ok
  _id="$(lease_canonicalize "$T")"
  _log="${REPO_ROOT}/.concertino/runs/${_id}/events.jsonl"
  if [ ! -f "$_log" ]; then
    keep_branch "no run log at ${_log}"
  else
    _rc=0
    _recorded="$(recorded_branch "$_log" "$_id" "$WORKTREE_PATH")" || _rc=$?
    case "$_rc" in
      0)
        if git_child -C "$REPO_ROOT" show-ref --verify --quiet "refs/heads/${_recorded}" 2>/dev/null; then
          BRANCH="$_recorded"
        else
          keep_branch "recorded branch does not exist locally: ${_recorded}"
        fi
        ;;
      2) keep_branch "no run.start in ${_log} records a branch for ${WORKTREE_PATH}" ;;
      3) keep_branch "${_log} records more than one branch for ${WORKTREE_PATH}" ;;
      *) keep_branch "could not read the recorded branch from ${_log} (node exit ${_rc})" ;;
    esac
  fi
fi
git_child -C "$REPO_ROOT" worktree prune 2>/dev/null || true   # soft, unchanged from today

# CON-119: remove the one folder that held the worktree, if it is empty and
# lies inside the worktree folder. A plain rmdir: a folder with anything in it
# stays, and one that stays is not a failure.
if [ "$WT_OK" = ok ] \
  && _trees="$(_canon_dir "${REPO_ROOT}/${CONCERTINO_WORKTREE_BASE:-.concertino/worktrees}")"; then
  case "${WORKTREE_PATH%/*}" in
    "${_trees%/}"/?*) rmdir -- "${WORKTREE_PATH%/*}" 2>/dev/null || true ;;
  esac
fi

# ---------------------------------------------------------------------------
# Branch deletion — content-equality against the fetched base, not
# ancestry, so a squash-merged branch (commits not ancestors of <base>)
# still deletes cleanly. Uses the two-dot diff form deliberately (design.md
# Decision 3b): `git diff <base_remote>/<base_branch> <branch>`, NOT
# three-dot `...` (merge-base-relative, non-empty for exactly the
# squash-merge case this feature exists to handle). Never guesses when the
# diff itself can't be computed (fetch failed, branch already gone) —
# mirrors the same "unresolvable → report, don't force" posture the
# fast-forward step below already uses.
# ---------------------------------------------------------------------------
if [ "$WT_OK" != fail ] && [ -n "$BRANCH" ] && [ "$BRANCH" != "$BASE_BRANCH" ]; then
  git_child -C "$REPO_ROOT" fetch --quiet "$BASE_REMOTE" "$BASE_BRANCH" 2>/dev/null || true
  # refs/heads/ so that a tag sharing the name is never what gets compared
  # here, or deleted on the remote below (CON-205).
  if DIFF="$(git_child -C "$REPO_ROOT" diff --ignore-submodules=none "${BASE_REMOTE}/${BASE_BRANCH}" "refs/heads/${BRANCH}" 2>/dev/null)"; then
    DIFF_OK=1
  else
    DIFF_OK=0
  fi
  # CON-323: a ticket that landed as part of a stack never equals a base that
  # holds the other tickets too. Its own stack.landed is the proof: that commit
  # is in the base, and the branch is still at the head that was built in.
  if [ "$DIFF_OK" -eq 1 ] && [ -n "$DIFF" ] && [ -f "${SCRIPT_DIR}/lib/stack.cjs" ]; then
    _proof="$(node "${SCRIPT_DIR}/lib/stack.cjs" proof "$REPO_ROOT" "$T" 2>/dev/null)" || _proof=""
    _landed="${_proof%% *}"
    if [ -n "$_proof" ] \
      && git_child -C "$REPO_ROOT" merge-base --is-ancestor "$_landed" "${BASE_REMOTE}/${BASE_BRANCH}" 2>/dev/null \
      && [ "$(git_child -C "$REPO_ROOT" rev-parse "refs/heads/${BRANCH}" 2>/dev/null)" = "${_proof##* }" ]; then
      echo "cleanup.sh: note: ${BRANCH} landed in a stack as ${_landed}" >&2
      DIFF=""
    fi
  fi
  if [ "$DIFF_OK" -eq 1 ] && [ -z "$DIFF" ]; then
    run_git "delete local branch ${BRANCH}" -- git_child -C "$REPO_ROOT" branch -D "$BRANCH" >/dev/null
    # Re-probe IMMEDIATELY — a `branch -D` that returns 0 but somehow left
    # the ref behind must still be caught here, driving the exit code right
    # away (the same "re-probe drives the exit code" principle as the
    # worktree postcondition above).
    if git_child -C "$REPO_ROOT" show-ref --verify --quiet "refs/heads/${BRANCH}" 2>/dev/null; then
      BRANCH_LOCAL=fail
      fail "branch ${BRANCH} still present after deletion"
    fi
    BRANCH_LOCAL=ok
    # Remote branch deletion is best-effort: the remote branch is very
    # commonly already gone by Phase 4 (host "delete branch on merge"
    # defaults), and re-attempting a delete against an already-gone ref is
    # not itself a defect worth failing the whole teardown over.
    if git_child -C "$REPO_ROOT" push "$BASE_REMOTE" --delete "refs/heads/${BRANCH}" 2>/dev/null; then
      BRANCH_REMOTE=ok
    else
      BRANCH_REMOTE=fail_or_absent
    fi
  else
    # Content differs from base, or the diff itself couldn't be computed
    # (fetch failed, or the branch is already gone) — never force-delete.
    BRANCH_LOCAL=skipped
    BRANCH_REMOTE=skipped
  fi
else
  BRANCH_LOCAL=skipped
  BRANCH_REMOTE=skipped
fi

# ===========================================================================
# Fast-forward local <base> to match the fetched remote (CON-25).
#
# Operates on refs, not on "whatever is checked out", except where a working
# tree is actually involved (design.md Decision 2) — this is what makes it
# safe with several worktrees live off one shared object store: none of the
# ticket worktrees ever have <base> checked out (they are all on feature
# branches), so the overwhelmingly common case touches no working tree at all.
#
# Sets, on return, FF_STATUS to one of:
#   fetch-failed  - offline, or the remote/branch didn't resolve; skip silently
#   no-local-base - refs/heads/<base> doesn't exist locally; skip silently
#   current       - local <base> already equals the fetched remote tip, or is
#                   only ahead of it by ticket-state commits (CON-232)
#   updated       - local <base> was fast-forwarded, or its ticket-state
#                   commits were replayed onto the remote tip (FF_WORKTREE
#                   says where)
#   dirty         - <base> is checked out somewhere with uncommitted changes
#   diverged      - local <base> carries commits the remote doesn't have
#   failed        - the fast-forward attempt itself failed unexpectedly
# and FF_REASON to a human-readable reason whenever escalation is warranted.
# Never touches a ref or a file outside of what the "updated" outcome itself
# performs — every other outcome leaves everything exactly as it found it.
# ===========================================================================

# base_checkout: print the worktree that has <base> checked out, if any.
base_checkout() {
  local wt="" found="" line list
  # CON-352: a list that cannot be read is not "checked out nowhere".
  list="$(git_child -C "$REPO_ROOT" worktree list --porcelain)" || return 1
  while IFS= read -r line; do
    case "$line" in
      "worktree "*) wt="${line#worktree }" ;;
      "branch refs/heads/${BASE_BRANCH}") found="$wt" ;;
    esac
  done <<< "$list"
  printf '%s' "$found"
}

# reconcile_ticket_state LOCAL_TIP REMOTE_TIP (CON-232): local <base> is not an
# ancestor of the remote. Handles it only when every local-only commit is a
# ticket-state commit (which set-ticket-state.sh leaves unpushed by default).
# Returns 0 with FF_STATUS set, or 1 with nothing moved.
reconcile_ticket_state() {
  local rc=0
  ts_range_is_state_only "$REPO_ROOT" "$2" "$1" || return 1
  # Strictly ahead: nothing to bring forward, so nothing is rewritten.
  if git_child -C "$REPO_ROOT" merge-base --is-ancestor "$2" "$1"; then
    FF_STATUS="current"
    return 0
  fi
  ts_lock_acquire "$REPO_ROOT" || return 1
  replay_ticket_state "$2" || rc=1
  ts_lock_release
  return "$rc"
}

# replay_ticket_state REMOTE_TIP: runs under the ticket-state lock, so the local
# tip and the local-only range are read again before anything moves.
replay_ticket_state() {
  local remote_tip="$1" tip new base_worktree
  tip="$(git_child -C "$REPO_ROOT" rev-parse "refs/heads/${BASE_BRANCH}")" || return 1
  ts_range_is_state_only "$REPO_ROOT" "$remote_tip" "$tip" || return 1
  if git_child -C "$REPO_ROOT" merge-base --is-ancestor "$remote_tip" "$tip"; then
    FF_STATUS="current"
    return 0
  fi
  new="$(ts_replay "$REPO_ROOT" "$remote_tip" "$tip")" || return 1
  base_worktree="$(base_checkout)" || return 1
  if [ -z "$base_worktree" ]; then
    git_child -C "$REPO_ROOT" update-ref "refs/heads/${BASE_BRANCH}" "$new" "$tip" || return 1
    FF_WORKTREE="$REPO_ROOT"
  else
    if ! ts_is_clean "$base_worktree" "tickets/"; then
      echo "note: not replaying local ticket-state commits: ${base_worktree} has uncommitted changes" >&2
      return 1
    fi
    [ "$(git_child -C "$base_worktree" rev-parse HEAD)" = "$tip" ] || return 1
    # --keep refuses to overwrite a local change or an untracked file.
    git_child -C "$base_worktree" reset -q --keep "$new" >&2 || return 1
    FF_WORKTREE="$base_worktree"
  fi
  FF_STATUS="updated"
}

attempt_fast_forward() {
  FF_STATUS="fetch-failed"
  FF_REASON=""
  FF_WORKTREE=""

  git_child -C "$REPO_ROOT" fetch --quiet "$BASE_REMOTE" "$BASE_BRANCH" 2>/dev/null || return 0
  git_child -C "$REPO_ROOT" show-ref --verify --quiet "refs/remotes/${BASE_REMOTE}/${BASE_BRANCH}" || return 0

  local local_tip remote_tip
  local_tip="$(git_child -C "$REPO_ROOT" rev-parse "refs/heads/${BASE_BRANCH}" 2>/dev/null)" || {
    FF_STATUS="no-local-base"; return 0
  }
  remote_tip="$(git_child -C "$REPO_ROOT" rev-parse "${BASE_REMOTE}/${BASE_BRANCH}" 2>/dev/null)" || {
    FF_STATUS="failed"; FF_REASON="could not resolve ${BASE_REMOTE}/${BASE_BRANCH} after fetch"; return 0
  }

  if [ "$local_tip" = "$remote_tip" ]; then
    FF_STATUS="current"
    return 0
  fi

  if ! git_child -C "$REPO_ROOT" merge-base --is-ancestor "$local_tip" "$remote_tip"; then
    if reconcile_ticket_state "$local_tip" "$remote_tip"; then
      return 0
    fi
    FF_STATUS="diverged"
    FF_REASON="local ${BASE_BRANCH} has commits ${BASE_REMOTE}/${BASE_BRANCH} does not (diverged)"
    return 0
  fi

  # Locate whether <base> is checked out anywhere, including REPO_ROOT itself.
  local base_worktree
  if ! base_worktree="$(base_checkout)"; then
    FF_STATUS="failed"
    FF_REASON="git worktree list failed, so where ${BASE_BRANCH} is checked out is unknown"
    return 0
  fi

  if [ -z "$base_worktree" ]; then
    # Not checked out anywhere — a pure ref update, no working tree at risk.
    if git_child -C "$REPO_ROOT" update-ref "refs/heads/${BASE_BRANCH}" "$remote_tip"; then
      FF_STATUS="updated"
      FF_WORKTREE="$REPO_ROOT"
    else
      FF_STATUS="failed"
      FF_REASON="git update-ref refs/heads/${BASE_BRANCH} failed unexpectedly"
    fi
    return 0
  fi

  local base_status
  if ! base_status="$(git_child -C "$base_worktree" status --porcelain 2>/dev/null)"; then
    FF_STATUS="failed"
    FF_REASON="git status failed at ${base_worktree}"
    return 0
  fi
  if [ -n "$base_status" ]; then
    FF_STATUS="dirty"
    FF_REASON="${BASE_BRANCH} is checked out at ${base_worktree} with uncommitted changes"
    return 0
  fi

  if git_child -C "$base_worktree" merge --ff-only "${BASE_REMOTE}/${BASE_BRANCH}" >/dev/null 2>&1; then
    FF_STATUS="updated"
    FF_WORKTREE="$base_worktree"
  else
    FF_STATUS="failed"
    FF_REASON="git merge --ff-only failed unexpectedly at ${base_worktree}"
  fi
}

attempt_fast_forward

# Unresolvable: dirty tree, diverged base, or an unexpected failure — escalate
# with a bounded retry/skip loop rather than ever touching either unilaterally
# (the ticket's own "never fast-forward over uncommitted work or a diverged
# base" requirement). `retry` re-runs the algorithm exactly once more; any
# other answer — skip, free text, or a timeout — is left exactly as found and
# does NOT raise a second escalation.
if [ "$FF_STATUS" = "dirty" ] || [ "$FF_STATUS" = "diverged" ] || [ "$FF_STATUS" = "failed" ]; then
  REASON="${FF_REASON:-fast-forward could not complete}"

  # CON-138: never block on --await when no TUI can possibly answer it.
  # `cleanup.sh` is a synchronous script with no chat channel and no
  # resumable agent state to fall back on — unlike orchestrator.md's
  # no-TUI branch, there is no live caller left to hand a "resolve me
  # later" token to by the time this runs (this is the last thing Phase 4
  # does). Taken from the target repository's scripts/concertino/ when
  # present there, else from beside this script (CON-211 decision 3) —
  # never cwd-relative.
  # CON-342: a caller that waits for nothing sets CONCERTINO_CLEANUP_NO_ASK=1.
  if [ "${CONCERTINO_CLEANUP_NO_ASK:-}" != "1" ] && "$TUI_ATTACHED"; then
    ANSWER="$("$EMIT_EVENT" escalation --await \
      ticket="$T" \
      question="can't fast-forward local ${BASE_BRANCH} (${REASON})" \
      options=retry,skip || true)"
  else
    # No TUI attached: leave local <base> exactly as found (the existing
    # skip/timeout outcome) and make the outcome dashboard-visible via the
    # same gate.warning family used below, rather than a silent `|| true`.
    # Deliberately does NOT also call `--raise-only` here — see design.md
    # Decision 3b (an unresolved escalation left open at the very end of
    # Phase 4 would make other_runs_live() false-positive forever, per
    # CON-121).
    NO_ASK_WHY="no TUI attached"
    [ "${CONCERTINO_CLEANUP_NO_ASK:-}" != "1" ] || NO_ASK_WHY="CONCERTINO_CLEANUP_NO_ASK is set"
    NO_TUI_NOTE="skipped fast-forward escalation: ${NO_ASK_WHY} (${FF_STATUS}: ${REASON})"
    echo "note: ${NO_TUI_NOTE}" >&2
    CONCERTINO_ROLE=script "$EMIT_EVENT" gate.warning \
      ticket="$T" gate=phase:cleanup resolved=false "reason=${NO_TUI_NOTE}" >/dev/null || true
    ANSWER=""
  fi

  if [ "$ANSWER" = "retry" ]; then
    attempt_fast_forward
    if [ "$FF_STATUS" = "fetch-failed" ] || [ "$FF_STATUS" = "no-local-base" ]; then
      # The retry itself never reached a local-vs-remote comparison (couldn't
      # fetch the remote, or couldn't resolve the local base branch) — report
      # that the base state is unknown, not that it is confirmed behind.
      case "$FF_STATUS" in
        fetch-failed) UNKNOWN_REASON="${FF_REASON:-fetch failed}" ;;
        no-local-base) UNKNOWN_REASON="${FF_REASON:-no local ${BASE_BRANCH} branch}" ;;
      esac
      UNKNOWN_NOTE="could not determine whether local ${BASE_BRANCH} is behind ${BASE_REMOTE}/${BASE_BRANCH} after retry — ${UNKNOWN_REASON}"
      echo "note: ${UNKNOWN_NOTE}" >&2
      # CON-99: a retry that still can't even complete the comparison must
      # not be silently indistinguishable from a clean run — emit the same
      # gate.warning telemetry `assert-phase.sh delivery`'s stale-base
      # warning already established (CON-80), so the dashboard's event
      # log/timeline can surface it without a human watching a terminal.
      CONCERTINO_ROLE=script "$EMIT_EVENT" gate.warning \
        ticket="$T" gate=phase:cleanup resolved=false "reason=${UNKNOWN_NOTE}" >/dev/null || true
    elif [ "$FF_STATUS" != "updated" ] && [ "$FF_STATUS" != "current" ]; then
      NOTE="local ${BASE_BRANCH} remains behind ${BASE_REMOTE}/${BASE_BRANCH} after retry"
      [ -n "${FF_REASON:-}" ] && NOTE="${NOTE} (${FF_REASON})"
      echo "note: ${NOTE} — resolve manually" >&2
      # CON-99: same as above — a retry that completed its comparison and
      # still didn't resolve must be dashboard-visible, not stderr-only.
      CONCERTINO_ROLE=script "$EMIT_EVENT" gate.warning \
        ticket="$T" gate=phase:cleanup resolved=false "reason=${NOTE}" >/dev/null || true
    fi
  fi
fi

# The re-render below rewrites EVERY rendered artifact at the repo root
# (.claude/agents/*,
# scripts/concertino/.concertino.env, speeds.json) — shared by all runs, not
# owned by this one. Idempotent when the config is unchanged, but a pending
# concertino.config.json edit (e.g. the TUI settings screen writes without
# syncing) would land under other LIVE runs at an arbitrary moment, so the
# sync is skipped whenever any other run is live (CON-66).
#
# "Live" here is events.jsonl state plus a staleness bound (CON-121): a
# run.start with no run.end yet, excluding this run's own ticket, AND whose
# last logged event is within CONCERTINO_LIVE_RUN_STALE_HOURS (default 6,
# falls back to 6 when unset/non-numeric — mirrors CONCERTINO_CLEANUP_SKIP_
# SYNC's env-gate pattern above) hours of now. A run stuck on an unresolved
# Phase-4 escalation (or any other path that ends without ever writing
# run.end) is exactly the case `lib/ui/retention.js` will NEVER prune —
# `retention.isEligible()` requires `hasRunEnd()`, so a run missing run.end
# is permanently ineligible for retention regardless of age. Without this
# staleness bound, such a run would stay "live" by this test forever; this
# bound is what closes that window instead. When the last event's timestamp
# can't be extracted (torn trailing line, blank line, hand-edited log), this
# fails closed to LIVE — never treat an unparsable timestamp as "not live".
# The failure mode of overcounting (a skipped re-render plus a note pointing
# at `concertino sync`) is strictly safer than rewriting shared artifacts
# under a run that really is live. Sets LIVE_RUN_TICKET to the first live
# ticket found, for the note.
#
# CON-182: "live" here now means run_is_complete() (lib/run-end-status.sh,
# shared with watchdog.sh's lane_is_complete() — see its header comment for
# the full HEL-1080 incident and rationale) says NOT complete — a run.end
# whose LAST status is "escalated" does not count as terminal (an
# orchestrator pausing on a circuit-breaker escalation, not the run ending),
# and neither does a genuinely terminal run.end followed by a later
# run.start (the ticket was re-run — cold-review cycle-2 addition: treating
# it as permanently complete from its first delivery would let this
# function's caller run `concertino sync` out from under a second,
# currently-active delivery of the same ticket).
other_runs_live() {
  local log t stale_hours stale_ms last_ts now_s_ms age_ms line i
  local -a lines

  stale_hours="${CONCERTINO_LIVE_RUN_STALE_HOURS:-6}"
  case "$stale_hours" in
    ''|*[!0-9]*) stale_hours=6 ;;
  esac
  stale_ms=$(( stale_hours * 3600 * 1000 ))

  for log in "${REPO_ROOT}/.concertino/runs"/*/events.jsonl; do
    [ -f "$log" ] || continue
    t="$(basename "$(dirname "$log")")"
    [ "$t" = "$T" ] && continue
    if grep -q '"kind":"run.start"' "$log" 2>/dev/null \
       && ! run_is_complete "$log"; then
      # Scan backwards from the end of the file for the last line that
      # parses as a JSON object with a numeric "t" field — a blind `tail -1`
      # could land on a torn final line from a concurrent append (most
      # likely to occur under a genuinely live run, exactly the dangerous
      # direction to get wrong).
      last_ts=""
      lines=()
      while IFS= read -r line || [ -n "$line" ]; do
        lines+=("$line")
      done < "$log"
      for (( i=${#lines[@]}-1; i>=0; i-- )); do
        if [[ "${lines[$i]}" =~ ^\{.*\"t\":([0-9]+).*\}$ ]]; then
          last_ts="${BASH_REMATCH[1]}"
          break
        fi
      done
      if [ -z "$last_ts" ]; then
        # Decision 5: unparsable/missing timestamp fails closed to LIVE.
        LIVE_RUN_TICKET="$t"
        return 0
      fi
      now_s_ms=$(( $(date +%s) * 1000 ))
      age_ms=$(( now_s_ms - last_ts ))
      if [ "$age_ms" -lt "$stale_ms" ]; then
        LIVE_RUN_TICKET="$t"
        return 0
      fi
      # Past the staleness window: not live, keep scanning other logs.
    fi
  done
  return 1
}

# A successful fast-forward (silent, or via retry) gets a best-effort
# re-render so the rendered-artifact staleness this ticket exists to close
# (the same failure mode behind `doctor`'s drift check) cannot recur
# silently. Resolution order matches what an ADOPTING project actually has
# (design.md Decision 4, revised after design-gate round 1) — `bin/concertino`
# as a real file only exists in this repo's own self-hosting case, never
# assumed elsewhere.
# CONCERTINO_CLEANUP_SKIP_SYNC: env-gated escape hatch for the automatic
# re-render below. Unset/falsy (default) — sync runs as documented above.
# Set to a truthy value — the automatic `concertino sync` call is skipped,
# but the rest of Phase-4 cleanup (worktree removal, server teardown,
# run.end) proceeds unaffected. This is a real, named, off-by-default
# capability, not a permanently-on hardcoded disable: a project that needs
# to suppress the automatic sync (e.g. because its own `concertino` binary
# resolution is misbehaving) sets this env var itself, rather than the
# capability being baked into core/ as unconditionally disabled.
#
# CONCERTINO_LIVE_RUN_STALE_HOURS (CON-121): env-gated override for
# `other_runs_live()`'s staleness bound, above. Unset/non-numeric falls back
# to the default of 6 hours. A project that observes legitimately longer (or
# wants a tighter) delivery durations than this repo's own history sets this
# env var itself, same pattern as CONCERTINO_CLEANUP_SKIP_SYNC.
# CON-150: re-read the env file when the fast-forward moved the base.
#
# `.concertino.env` is sourced once at startup (after root resolution), which is BEFORE
# the fast-forward above. So on the very run whose fast-forward introduces or
# changes an env-derived gate, the gate is evaluated against the pre-merge
# snapshot and the new value is invisible for exactly one run.
#
# That is not hypothetical: helio's HEL-812 merge added
# CONCERTINO_CLEANUP_SKIP_SYNC=1 to the rendered env, and the cleanup run for
# that very ticket auto-synced anyway. It happened to be harmless only because
# the render was idempotent against the just-merged tree — with any version
# skew it would have left uncommitted changes under a newly-TRACKED
# scripts/concertino/, which is the exact corruption that setting exists to
# prevent, on the one run nobody would think to check.
#
# Re-sourcing here rather than at each gate keeps this correct for EVERY
# env-derived gate below (CONCERTINO_LIVE_RUN_STALE_HOURS too), not just the
# skip-sync one, and preserves the existing precedence: the file wins over the
# process environment, exactly as the startup source already established.
# CON-211: re-test the target's candidate env file now (not the startup
# choice), so a file the fast-forward just delivered is picked up.
if [ "$FF_STATUS" = "updated" ] && ENV_FILE="$(_env_file)"; then
  # shellcheck disable=SC1090
  source "$ENV_FILE"
fi

CLEANUP_SKIP_SYNC="${CONCERTINO_CLEANUP_SKIP_SYNC:-}"
case "$CLEANUP_SKIP_SYNC" in
  1|true|TRUE|True|yes|YES) CLEANUP_SKIP_SYNC=1 ;;
  *) CLEANUP_SKIP_SYNC=0 ;;
esac

if [ "$FF_STATUS" = "updated" ]; then
  if [ "$CLEANUP_SKIP_SYNC" -eq 1 ]; then
    echo "note: main fast-forwarded — \`concertino sync\` re-render skipped (CONCERTINO_CLEANUP_SKIP_SYNC set); run it manually if needed" >&2
  elif other_runs_live; then
    echo "note: main fast-forwarded — skipping \`concertino sync\`: run ${LIVE_RUN_TICKET} is still live and the re-render would rewrite shared root artifacts under it; run \`concertino sync\` manually once it finishes" >&2
  else
    RENDER_OK=1
    mkdir -p "${REPO_ROOT}/.concertino" 2>/dev/null || true
    # Serialise the render itself: two Phase-4 cleanups finishing at once must
    # not interleave their artifact writes. flock ships with util-linux; in
    # the unlikely environment without it, proceed unlocked — matching the
    # pre-CON-66 behavior rather than failing an already-merged teardown.
    {
      if command -v flock >/dev/null 2>&1; then flock 9 || true; fi
      if command -v concertino >/dev/null 2>&1; then
        concertino sync --out="$REPO_ROOT" >/dev/null 2>&1 || RENDER_OK=0
      elif [ -f "${REPO_ROOT}/bin/concertino" ]; then
        node "${REPO_ROOT}/bin/concertino" sync --out="$REPO_ROOT" >/dev/null 2>&1 || RENDER_OK=0
      else
        npx --no-install concertino sync --out="$REPO_ROOT" >/dev/null 2>&1 || RENDER_OK=0
      fi
    } 9>"${REPO_ROOT}/.concertino/sync.lock"
    if [ "$RENDER_OK" -ne 1 ]; then
      echo "note: main fast-forwarded — re-render failed or no \`concertino\` found, run \`concertino sync\` manually" >&2
    fi
  fi
fi

# CON-274: the folder is still there, so the run is not finished: no run.end, no
# READY line.
if [ "$WT_OK" = fail ]; then
  fail "worktree still present after removal: ${WORKTREE_PATH} (run.end not recorded)"
fi

# CON-361: name the facts this run's log is missing, so a forgotten record is
# seen. A warning only: it never changes the exit status. Resolved like the
# helpers above, but by -f: the worktree's own copy of it is gone by now.
RUN_FACTS_CJS="${REPO_ROOT}/scripts/concertino/lib/run-facts.cjs"
[ -f "$RUN_FACTS_CJS" ] || RUN_FACTS_CJS="${SCRIPT_DIR}/lib/run-facts.cjs"
if [ -f "$RUN_FACTS_CJS" ]; then
  RUN_FACTS="$(node "$RUN_FACTS_CJS" "$REPO_ROOT" "$T" 2>/dev/null)" || RUN_FACTS=""
  if [ -n "$RUN_FACTS" ]; then
    printf '%s\n' "$RUN_FACTS" >&2
    CONCERTINO_ROLE=script "$EMIT_EVENT" gate.warning ticket="$T" gate=run-facts resolved=false \
      "reason=$(printf '%s\n' "$RUN_FACTS" | wc -l | tr -d ' ') run facts missing" >/dev/null || true
  fi
fi

# run.end is the run's terminal marker — the dashboard defines "terminal" as
# "has emitted run.end" (lib/ui/retention.js) — so the write must always be
# ATTEMPTED, never pre-gated here on a ticket-shape regex whose silent failure
# is indistinguishable from success (CON-64). emit-event.sh owns ticket
# validation and warns loudly on stderr when it cannot tag a terminal event.
CONCERTINO_ROLE=script "$EMIT_EVENT" run.end \
  "ticket=${T}" "status=delivered" >/dev/null || true

print_result
echo "READY cleaned worktree=${WORKTREE_PATH}"
