#!/usr/bin/env bash
# concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/emit-event.sh (the next sync overwrites local edits)
set -uo pipefail

# ===========================================================================
# emit-event.sh — append one structured event to a run's event log.
#
# The telemetry seam for the Concertino dashboard. Called by the other
# procedure scripts and by the agent roles at the moments they already write
# workflow-state.md.
#
# Usage:
#   emit-event.sh <kind> k=v [k=v ...]
#   emit-event.sh escalation --await ticket=<ID> question=<text> options=a,b
#   emit-event.sh escalation --raise-only ticket=<ID> question=<text> options=a,b
#   emit-event.sh escalation --wait-only max_wait_sec=<n> ticket=<ID>
#
# `ticket=<ID>` is required; everything else is written through to the JSON
# object verbatim. Values matching an integer or true/false are emitted
# unquoted; everything else is a JSON string.
#
# `escalation` supports three composable modes (CON-76 — see design.md
# Decision 1 for the full rationale):
#   --await       (unchanged) write escalation.raised (+ the one-time stale-
#                 answer.json-discard check), then block-poll to resolution.
#   --raise-only  write escalation.raised (+ that same discard check), then
#                 return immediately, exit 0, no polling. Used by a subagent
#                 orchestrator that is about to bubble instead of block. With
#                 answer_via=form (CON-342: the form answers it, nothing
#                 waits) it prints `ESCALATION <id>`; else nothing.
#
# CON-342: a caller may state answer_source=driver, form-hook or agent-default
# only; owner and human are refused. An owner answer is written by the plugin's
# form hook only, and the poll loop writes no answer_source and no second answer
# event.
#   --wait-only max_wait_sec=<n> ticket=<id>
#                 skip the write AND the discard check (both already ran once
#                 in the --raise-only/--await call that raised this escalation),
#                 and poll for up to <n> seconds. Exit 0 (resolved), 1 (the
#                 escalation's real deadline reached — escalation.timeout
#                 recorded, terminal), or 2 (still open — this call's own
#                 short budget simply elapsed; call again). Installs no
#                 TERM/INT trap — see design.md Decision 1c.
#
# Writes to  <main checkout>/.concertino/runs/<TICKET>/events.jsonl
# — the MAIN checkout, never the worktree, because cleanup.sh --phase4
# destroys the worktree and would take the run's history with it.
#
# Sources `.concertino.env` (written by `concertino sync` from
# concertino.config.json) so the config is the single source of truth here too,
# the same way every sibling procedure script does. Two locations are checked,
# in order: (1) next to this script file, (2) `scripts/concertino/` under the
# resolved main checkout. The second is what makes this work in the real
# invocation context — escalations are raised from inside a worktree, whose own
# copy of this directory never has `.concertino.env` (it is gitignored and is
# not copied into a worktree by default). The one setting this script reads is
# CONCERTINO_ESCALATION_TIMEOUT_MIN, which sets --await's own deadline; with no
# `.concertino.env` at either location the hardcoded default below applies.
#
# EXIT STATUS AND STDOUT (CON-215): the plain event write (no escalation mode)
# says whether the event it was given is in the log.
#   - Written: exit 0, and exactly one line on stdout,
#       RECORDED kind=<kind> ticket=<TICKET> t=<ms>
#     where <t> is the event's own timestamp. A caller that sees it must NOT
#     emit the same event again.
#   - Not written: exit non-zero, nothing on stdout, one reason on stderr
#       emit-event.sh: <kind> NOT written: <reason>
#     (no kind, no main checkout, a missing or malformed ticket, a run folder
#     that cannot be created, a failed append). The documented refusals (an
#     invalid role, field or head_sha) were already non-zero and stay so.
#   - A line over the 4000-byte cap: the `truncated:true` marker is still
#     appended, but the call exits non-zero with `written WITHOUT its fields`
#     on stderr and prints no RECORDED line, because the verdict, gate, ref and
#     head_sha it was meant to carry are lost. Shorten the fields and emit again.
# A caller that must not be stopped by a lost event ignores the status itself
# (`|| true`) and discards stdout (`>/dev/null`); every procedure script does.
# Telemetry still never fails a delivery run by itself: no script here aborts
# on this status. The escalation modes keep their own stdout and exit contracts
# once a question is raised (--await/--wait-only print the answer; --raise-only
# prints nothing); their early checks (ticket, main checkout, run folder) exit
# non-zero like the plain write. The writes inside an --await/--wait-only poll
# (escalation.answered, .timeout, .malformed, .answer_discarded) report their
# loss only through the question's own outcome, by design.
#
# CON-171: NOT purely side-effect-free telemetry. A `verdict` invocation with
# `role=auditor` also RELEASES the auditor's script-owned Phase-4 teardown
# lease (see core/scripts/lib/auditor-lease.sh, taken by
# check-merge-readiness.sh) — this is the auditor's one terminal action, and
# every completing verdict path (MERGE, ESCALATE, BLOCKER, STALE, BASE-MOVED, ESCALATION-RAISE)
# goes through this call, so every completing path releases. The release
# happens on RECOGNITION of the call shape, regardless of whether the event
# write itself succeeds, is truncated, or is skipped by an early-exit /
# validation path below — a silently-dropped telemetry line must never
# strand a run behind a lease clearable only by `cleanup.sh --force-teardown`
# (design.md Decision 4a). The release can never abort or fail this call.
# ===========================================================================

MAX_LINE=4000

# Needed to invoke persist-evidence.sh as a sibling script (same pattern
# start-servers.sh already uses to invoke emit-event.sh) when an oversized
# `context=` field on an escalation has to be persisted rather than inlined.
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck disable=SC1091
source "${SCRIPT_DIR}/lib/auditor-lease.sh"
# With the helper missing, an id that could name a GitHub issue (CON-308) is
# refused and every other one is used as given.
# shellcheck disable=SC1091
source "${SCRIPT_DIR}/lib/ticket-id.sh" 2>/dev/null || true
if ! declare -F ticket_id_canonical >/dev/null 2>&1; then
  ticket_id_canonical() { case "$1" in '#'* | [0-9]* | [Gg][Hh]-*) return 1 ;; *) printf '%s' "$1" ;; esac; }
fi

# Millisecond epoch: now_ms from the shared helper (CON-283). This script must
# exit 0 and never write a corrupt line, so with the helper missing it falls
# back to whole seconds times 1000 instead of failing.
# shellcheck disable=SC1091
source "${SCRIPT_DIR}/lib/now-ms.sh" 2>/dev/null || true
if ! declare -F now_ms >/dev/null 2>&1; then
  now_ms() { printf '%s000' "$(date +%s 2>/dev/null)"; }
fi

# CON-188 design.md Decision 1: a short random hex suffix so two raises
# landing in the same millisecond (a `--raise-only` bubble followed quickly by
# a re-raise) still get distinct escalation_ids. node is already a hard
# dependency of this script (see utf8_safe_prefix above), so this reuses it
# rather than adding a new randomness source.
random_hex() {
  node -e 'process.stdout.write(require("crypto").randomBytes(3).toString("hex"))' 2>/dev/null
}

KIND="${1:-}"

# CON-215: every path that does not put the given event in the log ends here:
# one reason on stderr, nothing on stdout, exit 1 (the code the refusals use).
not_written() {
  echo "emit-event.sh: ${KIND:-event} NOT written: $1" >&2
  exit 1
}

[ -z "$KIND" ] && not_written "no event kind given"
shift || true

# CON-342: json_escape drops these control characters from what is written
# (tab, newline and return are kept). Drop them from the kind and every argument
# first, so that each check below judges what would be written: else
# `answer_source=owner` with one in it passes the refusal and is written whole.
# Sets CLEAN, without a subshell, which would eat a trailing newline.
drop_unwritten() {
  local LC_ALL=C
  local dropped=$'[\001-\010\013\014\016-\037]'
  CLEAN="${1//$dropped/}"
}
drop_unwritten "$KIND"; KIND="$CLEAN"

AWAIT=0
RAISE_ONLY=0
WAIT_ONLY=0
ARGS=()
for a in "$@"; do
  case "$a" in
    --await)      AWAIT=1 ;;
    --raise-only) RAISE_ONLY=1 ;;
    --wait-only)  WAIT_ONLY=1 ;;
    *)            drop_unwritten "$a"; ARGS+=("$CLEAN") ;;
  esac
done

# Resolve the main checkout. `git rev-parse --git-common-dir` points at the
# shared .git directory from a worktree as well as from the main checkout, but
# it is RELATIVE on some git versions and absolute on others — normalise both.
main_checkout() {
  local common
  common="$(git rev-parse --git-common-dir 2>/dev/null)" || return 1
  [ -z "$common" ] && return 1
  case "$common" in
    /*) ;;
     *) common="$(cd "$common" 2>/dev/null && pwd)" || return 1 ;;
  esac
  ( cd "$(dirname "$common")" 2>/dev/null && pwd ) || return 1
}

# A ticket value feeds directly into RUN_DIR below; unvalidated, a traversal
# shape (`../../../..`) walks out of the runs directory. Same pattern
# assert-phase.sh/start-servers.sh/cleanup.sh already carry.
looks_like_ticket() { [[ "$1" =~ ^[A-Za-z#][A-Za-z0-9_-]*[0-9]$ ]]; }

json_escape() {
  local s="$1"
  s="${s//\\/\\\\}"
  s="${s//\"/\\\"}"
  s="${s//$'\n'/\\n}"
  s="${s//$'\r'/\\r}"
  s="${s//$'\t'/\\t}"
  # Drop any remaining control characters rather than emit invalid JSON.
  printf '%s' "$s" | tr -d '\000-\010\013\014\016-\037'
}

# Auto-unquote only well-formed JSON numbers. Leading zeros are excluded
# deliberately: bare 007 is a JSON syntax error, and a reader would count the
# whole event as malformed and drop it.
json_value() {
  local v="$1"
  if [[ "$v" =~ ^-?(0|[1-9][0-9]*)$ ]] || [ "$v" = "true" ] || [ "$v" = "false" ]; then
    printf '%s' "$v"
  else
    printf '"%s"' "$(json_escape "$v")"
  fi
}

# The identity fields are string-typed by contract regardless of what they look
# like — a ticket of "42" must stay "42", never become a JSON number, or every
# consumer that treats ticket as a key breaks.
json_string() {
  printf '"%s"' "$(json_escape "$1")"
}

# utf8_safe_prefix <byte-budget>
#
# Reads raw bytes on stdin and writes to stdout the largest prefix that is (a)
# at most <byte-budget> bytes and (b) never ends inside a multi-byte UTF-8
# sequence — backing off to the end of the last whole character when the
# budget lands mid-sequence. A no-op whenever the budget already lands on a
# character boundary (including every plain-ASCII case).
#
# Implemented in node (already a hard dependency of this script) rather than
# `cut -b`/bash substring indexing so behavior is identical regardless of the
# calling shell's locale — this inspects raw bytes, not locale-dependent shell
# string semantics. See design.md Decision 1 for the full rationale and the
# algorithm this mirrors.
utf8_safe_prefix() {
  local budget="$1"
  node -e '
    const buf = require("fs").readFileSync(0);
    const budget = Math.max(0, parseInt(process.argv[1], 10) || 0);
    let end = Math.min(budget, buf.length);
    // Walk backward from just before the cut past any continuation bytes
    // (10xxxxxx) to find the lead byte of the last character starting
    // before `end`. If that character'"'"'s full sequence length would run
    // past `end`, the cut landed mid-sequence — back `end` off to the start
    // of that character.
    let j = end - 1;
    while (j >= 0 && (buf[j] & 0xc0) === 0x80) j--;
    if (j >= 0) {
      const lead = buf[j];
      let seqLen = 1;
      if ((lead & 0xe0) === 0xc0) seqLen = 2;
      else if ((lead & 0xf0) === 0xe0) seqLen = 3;
      else if ((lead & 0xf8) === 0xf0) seqLen = 4;
      if (j + seqLen > end) end = j;
    }
    process.stdout.write(buf.slice(0, end));
  ' "$budget"
}

ROOT="$(main_checkout)" || not_written "no git checkout found from $(pwd) to resolve the run log"

# Config, resolved the same way every sibling procedure script resolves it —
# except this one needs a second location. Branch 1 matches the siblings
# exactly (`.concertino.env` next to the running script): correct when this is
# invoked from the main checkout, and relocatable if a project renders to a
# non-default --out. Branch 2 is the one that fixes the real failure: in a live
# run this script is invoked from inside WORKTREE_PATH, where SCRIPT_DIR is the
# worktree's own copy of scripts/concertino/ and never holds a
# `.concertino.env` (gitignored, and not in `worktree.envFiles` by default), so
# fall back to the main checkout's copy — the one `concertino sync` actually
# generates. ROOT is already resolved above via `git rev-parse
# --git-common-dir`, which points at the main checkout from any worktree.
#
# Note: `source` assigns unconditionally, so a value set here OVERRIDES an
# already-exported variable of the same name from the calling environment. That
# is deliberate and matches the sibling scripts' convention (the config file
# wins over ambient env) — not a bug. Neither branch fires, and nothing errors,
# when no `.concertino.env` exists at either location.
# shellcheck disable=SC1091
if [ -f "${SCRIPT_DIR}/.concertino.env" ]; then
  source "${SCRIPT_DIR}/.concertino.env"
elif [ "${CONCERTINO_NO_PROJECT_ENV:-}" != "1" ] && [ -f "${ROOT}/scripts/concertino/.concertino.env" ]; then
  # CON-335: the form hook sets that switch, because its checkout path is
  # model-supplied and nothing under it may be sourced.
  source "${ROOT}/scripts/concertino/.concertino.env"
fi

TICKET=""
ROLE="${CONCERTINO_ROLE:-script}"
PROJECT="${CONCERTINO_PROJECT:-$(basename "$ROOT")}"
# Fleet pane v2 (docs/superpowers/specs/2026-10-07-fleet-pane-v2-design.md,
# "Driver identity"): every orchestrator and sub-agent shell carries the
# DRIVER session's CLAUDE_CODE_SESSION_ID, so stamping it on every event (not
# only run.start) tells the fleet pane which session drives a run, and a run
# re-driven by another session changes owner on its next event. Structural
# like project/ticket/role, so build_line writes it and it survives every
# FIELDS reset below (including the over-cap `truncated` fallback); unset or
# empty means no field at all. Clipped to 128 bytes so a pathological value
# can never by itself push a line past MAX_LINE.
SESSION_FIELD=""
if [ -n "${CLAUDE_CODE_SESSION_ID:-}" ]; then
  SESSION_FIELD=",\"session\":$(json_string "$(LC_ALL=C; printf '%s' "${CLAUDE_CODE_SESSION_ID:0:128}")")"
fi
FIELDS=""
# `context` (escalation-only) is captured separately from every other field so
# the --await path can truncate/persist it on its own if the line doesn't
# fit — see write_escalation_raised() below. OTHER_FIELDS mirrors FIELDS but
# never includes context, so that function can rebuild the line without it.
CONTEXT=""
OTHER_FIELDS=""
# `sub_questions` (multi-part escalation only, CON-46) is likewise captured
# raw — analogous to CONTEXT — so --await can JSON.parse it up front to learn
# `total` (design.md Decision 1's "capture a raw value" task) and so
# write_escalation_raised() can guard its size independently of whether
# `context` is present (design.md Decision 4). Still folded into
# FIELDS/OTHER_FIELDS exactly like any other caller field for the write
# itself — this needs no new encoding path, only the extra raw copy.
SUB_QUESTIONS=""
# --wait-only only (CON-76 design.md Decision 1b) — this call's own short
# per-call poll budget, distinct from the escalation's real deadline. Never
# folded into FIELDS/OTHER_FIELDS: it is a --wait-only invocation parameter,
# not part of any event payload.
# CON-166: captured separately (like CONTEXT/SUB_QUESTIONS above) so the
# post-loop verdict-SHA logic below can tell "the caller stated a head_sha"
# apart from "the generic k=v passthrough already wrote one" — the generic
# `*)` case still folds head_sha into FIELDS/OTHER_FIELDS unchanged for every
# other event kind; this var only drives the head_sha_source decision.
HEAD_SHA=""
# CON-189/CON-194: captured separately (like HEAD_SHA above) so the
# verdict-field validation block below — which sits AFTER the CON-171
# auditor-lease release, never in this loop (design.md Decision 3) — can
# validate the caller-supplied value. The `*)` case already folds these into
# FIELDS/OTHER_FIELDS unchanged for every event kind; these vars only carry
# the extra raw copy the post-loop validation needs.
CATEGORY=""
GATE_FIELD=""
MAX_WAIT_SEC=""
# CON-190/CON-191: captured separately (like CATEGORY/GATE_FIELD above) so the
# post-lease-release validation block below can enforce ticket.filed's
# required fields/enums and the closed role set, without refusing in the
# k=v loop (design.md Decision 5 / C3). Each still falls through to
# FIELDS/OTHER_FIELDS unchanged via the generic `*)` case for every other
# event kind — these vars only carry the extra raw copy validation needs.
TICKET_ID_FIELD=""
ORIGIN_TICKET=""
ORIGIN_REPO=""
ORIGIN_ROLE=""
ORIGIN_PHASE=""
ORIGIN_KIND=""
SUGGESTED_BY=""
TRIAGE_FIELD=""
# CON-342: validated below the lease release too.
REFUSED_SOURCE=""
ANSWER_VIA=""

for kv in ${ARGS+"${ARGS[@]}"}; do
  key="${kv%%=*}"
  val="${kv#*=}"
  [ "$key" = "$kv" ] && continue          # no '=' — ignore
  # CON-328/CON-352/CON-370: on a verdict these come only from lib/verdict-findings.cjs below.
  [ "$KIND" = "verdict" ] && case "$key" in finding|findings|round|tree|clean|dirty|fix|fixcheck|carried|checked) continue ;; esac
  # CON-308: before any check, path or line is built from a ticket id.
  case "$key" in
    ticket|ticket_id|origin_ticket)
      val="$(ticket_id_canonical "$val")" || not_written "could not read the ticket id in '${kv}'" ;;
  esac
  case "$key" in
    ticket)       TICKET="$val" ;;
    role)         ROLE="$val" ;;
    project)      PROJECT="$val" ;;
    max_wait_sec) MAX_WAIT_SEC="$val" ;;
    head_sha)
      # Falls through to FIELDS exactly like the generic `*)` case (that half
      # is precondition-guaranteed by today's script and is not new
      # behaviour — design.md Decision 2) — HEAD_SHA is the extra copy the
      # post-loop head_sha_source logic below needs.
      HEAD_SHA="$val"
      FIELDS="${FIELDS},\"head_sha\":$(json_value "$val")"
      ;;
    # `t` and `kind` are written by build_line and are structural, not payload.
    # Letting a caller pass them through emits the key twice; JSON.parse keeps
    # the LAST, so a stray `t=` silently reorders the whole log (the reducer
    # sorts by t) and a stray `kind=` rewrites what the event means. Drop them.
    # No current call site does this, but the emitter is called from role prose
    # by a language model, which is exactly where a plausible-looking `t=` comes
    # from. `session` is structural too (SESSION_FIELD above, from the
    # environment only), so a caller-supplied one is dropped the same way.
    t|kind|session)  ;;
    resolution_channel)
      # CON-188 design.md Decision 4/7: validated here so EVERY caller — the
      # generic write path used by `concertino answer` (lib/cli/answer.js),
      # and any future caller — is refused non-zero, before any RUN_DIR is
      # created or line written, rather than silently recording a bogus
      # channel. Falls through to FIELDS/OTHER_FIELDS exactly like the
      # generic `*)` case once validated — no new encoding path.
      case "$val" in
        dashboard|cli|chat|self-approved) ;;
        *)
          echo "emit-event.sh: invalid resolution_channel '${val}' (must be one of: dashboard, cli, chat, self-approved)" >&2
          exit 1
          ;;
      esac
      FIELDS="${FIELDS},\"resolution_channel\":$(json_value "$val")"
      OTHER_FIELDS="${OTHER_FIELDS},\"resolution_channel\":$(json_value "$val")"
      ;;
    answer_source)
      # The sources a caller may state; `owner` and `human` are not among them.
      case "$val" in
        driver|form-hook|agent-default) ;;
        *) REFUSED_SOURCE="answer_source=${val}" ;;
      esac
      FIELDS="${FIELDS},\"answer_source\":$(json_value "$val")"
      OTHER_FIELDS="${OTHER_FIELDS},\"answer_source\":$(json_value "$val")"
      ;;
    answer_via)
      ANSWER_VIA="$val"
      FIELDS="${FIELDS},\"answer_via\":$(json_value "$val")"
      OTHER_FIELDS="${OTHER_FIELDS},\"answer_via\":$(json_value "$val")"
      ;;
    context)
      # Still folded into FIELDS like any other caller field, so the first
      # (untruncated) candidate line is byte-for-byte what it would have been
      # without this special case — a context that fits behaves identically
      # to any other field. CONTEXT is the extra copy write_escalation_raised
      # needs if that candidate line turns out to be too long.
      CONTEXT="$val"
      FIELDS="${FIELDS},\"context\":$(json_value "$val")"
      ;;
    category)
      # CON-189: captured raw here; refused (if missing/illegal on a verdict,
      # or illegal on any other kind) below the CON-171 lease release, NOT in
      # this loop — the loop runs above that release, and refusing here would
      # strand an auditor verdict's teardown lease behind --force-teardown
      # (design.md Decision 3). Falls through to FIELDS/OTHER_FIELDS exactly
      # like the generic `*)` case; no new encoding path.
      CATEGORY="$val"
      FIELDS="${FIELDS},\"category\":$(json_value "$val")"
      OTHER_FIELDS="${OTHER_FIELDS},\"category\":$(json_value "$val")"
      ;;
    gate)
      # CON-194: same capture-only-here, validate-below-the-release pattern as
      # `category` above, for the same CON-171 reason.
      GATE_FIELD="$val"
      FIELDS="${FIELDS},\"gate\":$(json_value "$val")"
      OTHER_FIELDS="${OTHER_FIELDS},\"gate\":$(json_value "$val")"
      ;;
    ticket_id)
      # CON-190: the newly filed ticket's id — required on ticket.filed,
      # validated below the CON-171 lease release, never in this loop.
      TICKET_ID_FIELD="$val"
      FIELDS="${FIELDS},\"ticket_id\":$(json_value "$val")"
      OTHER_FIELDS="${OTHER_FIELDS},\"ticket_id\":$(json_value "$val")"
      ;;
    origin_ticket)
      ORIGIN_TICKET="$val"
      FIELDS="${FIELDS},\"origin_ticket\":$(json_value "$val")"
      OTHER_FIELDS="${OTHER_FIELDS},\"origin_ticket\":$(json_value "$val")"
      ;;
    origin_repo)
      ORIGIN_REPO="$val"
      FIELDS="${FIELDS},\"origin_repo\":$(json_value "$val")"
      OTHER_FIELDS="${OTHER_FIELDS},\"origin_repo\":$(json_value "$val")"
      ;;
    origin_role)
      ORIGIN_ROLE="$val"
      FIELDS="${FIELDS},\"origin_role\":$(json_value "$val")"
      OTHER_FIELDS="${OTHER_FIELDS},\"origin_role\":$(json_value "$val")"
      ;;
    origin_phase)
      ORIGIN_PHASE="$val"
      FIELDS="${FIELDS},\"origin_phase\":$(json_value "$val")"
      OTHER_FIELDS="${OTHER_FIELDS},\"origin_phase\":$(json_value "$val")"
      ;;
    origin_kind)
      ORIGIN_KIND="$val"
      FIELDS="${FIELDS},\"origin_kind\":$(json_value "$val")"
      OTHER_FIELDS="${OTHER_FIELDS},\"origin_kind\":$(json_value "$val")"
      ;;
    suggested_by)
      SUGGESTED_BY="$val"
      FIELDS="${FIELDS},\"suggested_by\":$(json_value "$val")"
      OTHER_FIELDS="${OTHER_FIELDS},\"suggested_by\":$(json_value "$val")"
      ;;
    triage)
      # design.md Decision 7: JSON-encoded value, following the `models=`
      # precedent — travels through json_value like any other string field.
      TRIAGE_FIELD="$val"
      FIELDS="${FIELDS},\"triage\":$(json_value "$val")"
      OTHER_FIELDS="${OTHER_FIELDS},\"triage\":$(json_value "$val")"
      ;;
    sub_questions)
      # Raised alongside (never instead of) question/options — CON-46's
      # multi-part shape. Travels as an ordinary JSON-string-encoded field
      # (design.md Decision 1: no new raw-JSON embedding code path), so this
      # still folds into FIELDS/OTHER_FIELDS exactly like the `*)` case below.
      # SUB_QUESTIONS is the extra raw copy write_escalation_raised()'s
      # oversized-payload guard and --await's own up-front `total` parse
      # both need.
      SUB_QUESTIONS="$val"
      FIELDS="${FIELDS},\"sub_questions\":$(json_value "$val")"
      OTHER_FIELDS="${OTHER_FIELDS},\"sub_questions\":$(json_value "$val")"
      ;;
    *)       FIELDS="${FIELDS},\"$(json_escape "$key")\":$(json_value "$val")"
             OTHER_FIELDS="${OTHER_FIELDS},\"$(json_escape "$key")\":$(json_value "$val")"
             ;;
  esac
done

# CON-361: the evaluator's and the auditor's gate never varies, so a spawn or
# resume that forgot it is filled in here, never refused.
if [ -z "$GATE_FIELD" ] && { [ "$KIND" = "agent.spawn" ] || [ "$KIND" = "agent.resume" ]; }; then
  for kv in ${ARGS+"${ARGS[@]}"}; do
    case "$kv" in
      agent=evaluator) FILL="evaluator" ;;
      agent=auditor)   FILL="merge" ;;
      *)               continue ;;
    esac
    FIELDS="${FIELDS},\"gate\":\"${FILL}\""
    OTHER_FIELDS="${OTHER_FIELDS},\"gate\":\"${FILL}\""
  done
fi

# CON-166 (design.md Decision 2): bind a verdict to the SHA the role actually
# reviewed. If the caller stated one explicitly, record it as `stated` — this
# is the guarantee the whole check depends on, because the executor can
# commit between the moment the role finished reading the diff and the
# moment it emits, and an emit-time `rev-parse` would certify a commit the
# role never saw. Only when no `head_sha` argument was given do we fall back
# to inferring the current git HEAD, labelled `inferred` — a strictly weaker
# guarantee, made visible rather than silently presented as equivalent. When
# neither resolves, the event is written with no SHA at all; the emission
# itself must never fail (same contract as every other telemetry write here).
if [ "$KIND" = "verdict" ]; then
  if [ -n "$HEAD_SHA" ]; then
    FIELDS="${FIELDS},\"head_sha_source\":\"stated\""
  else
    INFERRED_SHA="$(git rev-parse HEAD 2>/dev/null)" || INFERRED_SHA=""
    if [ -n "$INFERRED_SHA" ]; then
      FIELDS="${FIELDS},\"head_sha\":$(json_value "$INFERRED_SHA"),\"head_sha_source\":\"inferred\""
    fi
  fi
fi

# A terminal event that cannot be ticket-tagged is the one telemetry loss the
# dashboard can never recover from: "terminal" is defined as "has emitted
# run.end" (lib/ui/retention.js), so silently dropping this write leaves the
# run apparently live forever (CON-64). Warn loudly instead of no-op'ing
# without a trace. CON-215: every kind now reports the loss and exits non-zero
# (callers ignore the status with `|| true`); run.end keeps its extra two-line
# warning about the stuck run.
if [ -z "$TICKET" ] || ! looks_like_ticket "$TICKET"; then
  if [ "$KIND" = "run.end" ]; then
    echo "emit-event.sh: WARNING: ${KIND} with missing/malformed ticket '${TICKET}' — event NOT written;" >&2
    echo "the run will appear stuck (non-terminal) on the dashboard. Pass the canonical ticket ID explicitly." >&2
    exit 1
  fi
  not_written "missing or malformed ticket '${TICKET}' (expected a ticket id such as CON-14, ending in a digit)"
fi

# Canonicalise case UNCONDITIONALLY, not only when a differently-cased run
# directory is already found to exist (CON-80 design.md Decision 2). Runs
# after the shape check above, never widening it — only the letters
# looks_like_ticket already permits (`[A-Za-z#][A-Za-z0-9_-]*[0-9]`) are
# touched by `tr`; `#`, digits, `_`, `-` pass through unchanged. This is what
# makes a lowercase-suffix branch (whose basename-inferring caller never
# passes the canonical id) still land in the same RUN_DIR as a call site that
# was told the ticket id explicitly — a second, independent line of defense
# under the explicit-argument fix in assert-phase.sh/start-servers.sh.
TICKET="$(printf '%s' "$TICKET" | tr '[:lower:]' '[:upper:]')"

# --- CON-171: release the auditor lease (Signal A) --------------------------
# Placed here deliberately, not "upstream of :178's `ROOT=... || exit 0`" as
# an earlier draft of design.md Decision 4a stated — TICKET and ROLE are only
# known once the k=v argument loop above has run, and TICKET is only
# validated/canonicalised by the block immediately above this one, both of
# which are structurally below :178. This is the earliest point downstream of
# :178 where both are settled (design-gate round 4 non-blocking note 1).
# Reuses the already-resolved $ROOT from :178 rather than re-resolving it.
# Every completing auditor verdict (MERGE/ESCALATE/BLOCKER/STALE/BASE-MOVED/
# ESCALATION-RAISE) reaches this line before any early-exit below, since none
# of KIND/ROLE/TICKET-shape is auditor-verdict-specific past this point.
if [ "$KIND" = "verdict" ] && [ "$ROLE" = "auditor" ]; then
  lease_release "$ROOT" "$TICKET" || true
fi

# CON-342: an owner's answer is never a caller's to state.
[ -z "$REFUSED_SOURCE" ] \
  || not_written "${REFUSED_SOURCE} cannot be supplied: the plugin's form hook records the owner's answer"

# --- CON-191: closed role validation -----------------------------------------
# Deliberately placed HERE — after the CON-171 lease release above, never in
# the k=v argument loop — so a refused invocation (of ANY kind, including a
# `verdict`) still releases its Phase-4 teardown lease (design.md Decision 5 /
# C3). The legal set is the five agent roles plus `script` (the emitter's own
# default, and what every procedure script — including cleanup.sh's run.end —
# emits under) and `dashboard` (currently inert — see design.md Decision 5 —
# but retained so routing lib/ui/session.js through this emitter later is not
# a silent breaking change). A five-value set would refuse `run.end` and
# leave every run non-terminal forever; do not narrow this without re-reading
# that decision.
case "$ROLE" in
  orchestrator|executor|evaluator|skeptic|auditor|script|dashboard) ;;
  *)
    echo "emit-event.sh: invalid role '${ROLE}' (must be one of: orchestrator, executor, evaluator, skeptic, auditor, script, dashboard)" >&2
    exit 1
    ;;
esac

# --- CON-190: ticket.filed required-field + enum validation ------------------
# Same placement rule as the role check above and the verdict checks below —
# after the CON-171 lease release, never in the k=v loop (design.md Decision 5
# / C3). Applies ONLY to kind=ticket.filed; every other kind is unaffected
# (design.md Goals / spec.md "Required fields are enforced only for
# ticket.filed").
if [ "$KIND" = "ticket.filed" ]; then
  if [ -z "$TICKET_ID_FIELD" ]; then
    echo "emit-event.sh: missing required field 'ticket_id' for ticket.filed" >&2
    exit 1
  fi
  if [ -z "$ORIGIN_TICKET" ]; then
    echo "emit-event.sh: missing required field 'origin_ticket' for ticket.filed" >&2
    exit 1
  fi
  if [ -z "$ORIGIN_REPO" ]; then
    echo "emit-event.sh: missing required field 'origin_repo' for ticket.filed" >&2
    exit 1
  fi
  if [ -z "$ORIGIN_ROLE" ]; then
    echo "emit-event.sh: missing required field 'origin_role' for ticket.filed" >&2
    exit 1
  fi
  if [ -z "$ORIGIN_PHASE" ]; then
    echo "emit-event.sh: missing required field 'origin_phase' for ticket.filed" >&2
    exit 1
  fi
  if [ -z "$ORIGIN_KIND" ]; then
    echo "emit-event.sh: missing required field 'origin_kind' for ticket.filed" >&2
    exit 1
  fi
  if [ -z "$SUGGESTED_BY" ]; then
    echo "emit-event.sh: missing required field 'suggested_by' for ticket.filed" >&2
    exit 1
  fi
  if [ -z "$TRIAGE_FIELD" ]; then
    echo "emit-event.sh: missing required field 'triage' for ticket.filed" >&2
    exit 1
  fi
  case "$ORIGIN_KIND" in
    followup|roadmap|escalation-split|human) ;;
    *)
      echo "emit-event.sh: invalid origin_kind '${ORIGIN_KIND}' (must be one of: followup, roadmap, escalation-split, human)" >&2
      exit 1
      ;;
  esac
  case "$SUGGESTED_BY" in
    agent|human) ;;
    *)
      echo "emit-event.sh: invalid suggested_by '${SUGGESTED_BY}' (must be one of: agent, human)" >&2
      exit 1
      ;;
  esac
fi

# --- CON-189/CON-187/CON-194: verdict-field validation -----------------------
# Deliberately placed HERE — after the CON-171 lease release above, never in
# the k=v argument loop — so a refused auditor verdict still releases its
# Phase-4 teardown lease (design.md Decision 3). Each refusal is a non-zero
# exit with no event appended, matching the CON-188 `resolution_channel`
# precedent extended here to `verdict`'s own required fields (design.md
# Decision 1).
# CON-328: a skeptic or evaluator classes each finding instead, so it need not
# give a category; every other verdict must. A given one is always validated.
if [ -n "$CATEGORY" ] || { [ "$KIND" = "verdict" ] && [ "$ROLE" != "skeptic" ] && [ "$ROLE" != "evaluator" ]; }; then
  case "$KIND" in
    verdict)
      case "$CATEGORY" in
        mechanical|spec-divergence|design-judgment|intent-mismatch) ;;
        *)
          echo "emit-event.sh: invalid or missing category '${CATEGORY}' (must be one of: mechanical, spec-divergence, design-judgment, intent-mismatch)" >&2
          exit 1
          ;;
      esac
      ;;
    *)
      # CON-189 task 2.3: a category is never required on a non-verdict
      # event, but an illegal one supplied anyway is still refused rather
      # than recorded meaningless.
      case "$CATEGORY" in
        mechanical|spec-divergence|design-judgment|intent-mismatch) ;;
        *)
          echo "emit-event.sh: invalid category '${CATEGORY}' (must be one of: mechanical, spec-divergence, design-judgment, intent-mismatch)" >&2
          exit 1
          ;;
      esac
      ;;
  esac
fi

if [ "$KIND" = "verdict" ]; then
  # CON-187: a STATED head_sha must be a full 40-character hex SHA. Omitted
  # SHAs are untouched (design.md Context fact 3 / proposal.md) — this check
  # only fires when the caller actually passed head_sha=.
  if [ -n "$HEAD_SHA" ]; then
    if ! [[ "$HEAD_SHA" =~ ^[0-9a-fA-F]{40}$ ]]; then
      echo "emit-event.sh: invalid head_sha '${HEAD_SHA}' (must be a full 40-character hexadecimal SHA)" >&2
      exit 1
    fi
  fi

  # CON-194: a skeptic verdict must state which gate it resolves, so a
  # duplicate record for one review (same ticket/role/gate) is mechanically
  # detectable (design.md Decision 5). Evaluator and auditor verdicts are
  # unaffected.
  if [ "$ROLE" = "skeptic" ]; then
    case "$GATE_FIELD" in
      design|final) ;;
      *)
        echo "emit-event.sh: invalid or missing gate '${GATE_FIELD}' (must be one of: design, final)" >&2
        exit 1
        ;;
    esac
  fi
fi

RUN_DIR="${ROOT}/.concertino/runs/${TICKET}"
mkdir -p "$RUN_DIR" 2>/dev/null || not_written "cannot create the run folder ${RUN_DIR}"
LOG="${RUN_DIR}/events.jsonl"
# Defined here (not just before the poll loop, as before CON-76) so
# --wait-only — which never runs write_escalation_raised() or the discard
# check — can still reference it.
ANSWER_FILE="${RUN_DIR}/answer.json"

build_line() {
  printf '{"t":%s,"kind":%s,"project":%s,"ticket":%s,"role":%s%s%s}' \
    "$(now_ms)" \
    "$(json_string "$1")" \
    "$(json_string "$PROJECT")" \
    "$(json_string "$TICKET")" \
    "$(json_string "$ROLE")" \
    "$SESSION_FIELD" \
    "$FIELDS"
}

# --- CON-328: a review's round, findings and tree ----------------------------
# The rules are in lib/verdict-findings.cjs. A verdict it refuses, or a line over
# the cap, writes nothing: a cut line would lose the findings.
if [ "$KIND" = "verdict" ] && { [ "$ROLE" = "skeptic" ] || [ "$ROLE" = "evaluator" ]; }; then
  REVIEW_FIELDS="$(node "${SCRIPT_DIR}/lib/verdict-findings.cjs" emit "$ROOT" "$TICKET" "$ROLE" \
    "${HEAD_SHA:-${INFERRED_SHA:-}}" ${ARGS+"${ARGS[@]}"})" || not_written "the verdict was refused (reason above)"
  PLAIN_FIELDS="$FIELDS"
  FIELDS="${FIELDS}${REVIEW_FIELDS}"
  # CON-370: how the code review can refuse does not change, so a FAIL whose
  # fixcheck answers do not fit is recorded without them: nothing checked.
  VERDICT_FIELD=""
  ANSWERS=0
  UNANSWERED=()
  for kv in ${ARGS+"${ARGS[@]}"}; do
    case "$kv" in
      fixcheck=*) ANSWERS=1; continue ;;
      verdict=*) VERDICT_FIELD="${kv#verdict=}" ;;
    esac
    UNANSWERED+=("$kv")
  done
  if [ "$ROLE" = "evaluator" ] && [ "$VERDICT_FIELD" = "FAIL" ] && [ "$ANSWERS" = 1 ] \
    && [ "$(LC_ALL=C; line="$(build_line verdict)"; echo ${#line})" -gt "$MAX_LINE" ]; then
    echo "emit-event.sh: the line is over ${MAX_LINE} bytes with the fixcheck answers: recorded without them, no plan fix as checked" >&2
    REVIEW_FIELDS="$(node "${SCRIPT_DIR}/lib/verdict-findings.cjs" emit "$ROOT" "$TICKET" "$ROLE" \
      "${HEAD_SHA:-${INFERRED_SHA:-}}" ${UNANSWERED+"${UNANSWERED[@]}"})" || not_written "the verdict was refused (reason above)"
    FIELDS="${PLAIN_FIELDS}${REVIEW_FIELDS}"
  fi
  [ "$(LC_ALL=C; line="$(build_line verdict)"; echo ${#line})" -le "$MAX_LINE" ] \
    || not_written "the line is over ${MAX_LINE} bytes; give fewer or shorter finding paths or fix texts"
elif [ "$KIND" = "verdict" ]; then
  # CON-352: every other verdict records the worktree's state too. A measurement
  # that cannot be made is "not clean", never a refused event: the auditor's
  # terminal verdict must always be written.
  VERDICT_FIELD=""
  for kv in ${ARGS+"${ARGS[@]}"}; do
    case "$kv" in verdict=*) VERDICT_FIELD="${kv#verdict=}" ;; esac
  done
  CLEAN_FIELDS="$(node "${SCRIPT_DIR}/lib/verdict-findings.cjs" clean "$ROOT" "$TICKET" "$ROLE" "$VERDICT_FIELD" "$GATE_FIELD")" \
    || CLEAN_FIELDS=""
  [ -n "$CLEAN_FIELDS" ] || CLEAN_FIELDS=',"clean":false,"dirty":"not measured"'
  FIELDS="${FIELDS}${CLEAN_FIELDS}"
fi

# CON-309: every append of an escalation.raised line goes through here. For
# --await, which installs its kill handler before the raise (see on_kill), the
# phase says what a signal may do: `before` the line is in the log nothing
# is written; `writing`, around the append itself, the signal is only
# remembered (the handler decides nothing, so no moment between the append
# and the next assignment can be misread); from `raised` on the question is
# closed with its escalation.timeout. Without a phase (--raise-only, a plain
# event) this is a bare append.
AWAIT_PHASE=""
KILL_PENDING=0
append_raise() {
  local line="$1"
  [ -z "$AWAIT_PHASE" ] || AWAIT_PHASE=writing
  set_stale_answer_aside
  if ! printf '%s\n' "$line" >> "$LOG" 2>/dev/null; then
    restore_stale_answer
    [ -z "$AWAIT_PHASE" ] || AWAIT_PHASE=before
    return 1
  fi
  # Still `writing` for --await, so no kill lands between the line and this record.
  record_discarded_answer "$line"
  [ -n "$AWAIT_PHASE" ] || return 0
  # A raise line cut at the size limit carries no id; the call then has none.
  case "$line" in *"\"escalation_id\":\"${ESCALATION_ID:-}\""*) ;; *) ESCALATION_ID="" ;; esac
  AWAIT_PHASE=raised
  [ "$KILL_PENDING" -eq 1 ] && on_kill
  return 0
}

# An answer.json that predates a raise may belong to an earlier escalation (a
# --await killed after a human answered but before it consumed the answer).
# Acting on it would apply a stale approval to a question nobody meant to
# answer, so it is never consumed, and never dropped silently either:
# escalation.answer_discarded records that it existed.
#
# CON-320: it is moved aside immediately BEFORE the raise line is appended, once
# the line is already built (building it can take seconds). Once that line is
# visible anyone may answer it, so nothing removes answer.json after that.
#
# CON-76 design.md Decision 1a: this belongs to the *write* (--await and
# --raise-only, which set STALE_DISCARD), never to --wait-only's repeated poll
# nor to a plain event.
STALE_DISCARD=0
STALE_ASIDE=""
set_stale_answer_aside() {
  [ "$STALE_DISCARD" -eq 1 ] || return 0
  # CON-156 (cycle 2, finding 4): the malformed-content dedupe marker is scoped
  # to this run directory, not to one escalation. Left in place, the same
  # malformed file in a LATER escalation would warn zero times.
  rm -f "$ANSWER_FILE.malformed-warned" 2>/dev/null || true
  local aside="${RUN_DIR}/.answer-stale.$$"
  mv -f "$ANSWER_FILE" "$aside" 2>/dev/null && STALE_ASIDE="$aside"
  return 0
}

# The raise failed: put the file back, unless a newer answer.json has arrived.
restore_stale_answer() {
  [ -n "$STALE_ASIDE" ] || return 0
  mv -n "$STALE_ASIDE" "$ANSWER_FILE" 2>/dev/null || true
  STALE_ASIDE=""
}

# CON-188 task 3.4: attributable to the escalation that triggered the discard.
# CON-216: unless that raise line ($1) was cut and carries no id.
record_discarded_answer() {
  [ -n "$STALE_ASIDE" ] || return 0
  rm -f "$STALE_ASIDE" 2>/dev/null || true
  STALE_ASIDE=""
  FIELDS=""
  case "$1" in *"\"escalation_id\":\"${ESCALATION_ID:-}\""*) FIELDS=",\"escalation_id\":$(json_string "$ESCALATION_ID")" ;; esac
  write_line escalation.answer_discarded || true
}

# Build the line for KIND, enforce the byte cap, append it. Every event written
# by this script goes through here — the cap keeps each line under PIPE_BUF so
# concurrent O_APPEND writes from the orchestrator and a sub-agent can never
# interleave, and a per-call-site check is a guarantee waiting to be forgotten.
# LC_ALL=C makes ${#line} count bytes rather than characters, which is what
# PIPE_BUF actually cares about.
#
# Returns non-zero if the append failed. Callers decide what that means:
# ordinary telemetry ignores it (a lost event must never fail a delivery run),
# but --await must not wait on an escalation it could not record.
#
# CON-215: WRITE_CAPPED says the caller's fields were swapped for the marker, and
# WRITE_T the timestamp of the line just built. Only the plain write below reads
# them; the return value stays as it was, because `write_escalation_raised`
# counts a cut raise line as a raise (CON-216).
WRITE_CAPPED=0
WRITE_T=""
write_line() {
  local kind="$1" line
  WRITE_CAPPED=0
  line="$(build_line "$kind")"
  if [ "$(LC_ALL=C; echo ${#line})" -gt "$MAX_LINE" ]; then
    # Drop the caller's fields rather than emit a torn or invalid line.
    FIELDS=",\"truncated\":true"
    WRITE_CAPPED=1
    line="$(build_line "$kind")"
  fi
  WRITE_T="${line#*\"t\":}"
  WRITE_T="${WRITE_T%%,*}"
  if [ "$kind" = escalation.raised ]; then append_raise "$line"; return $?; fi
  # stderr is silenced BEFORE the append is opened, so a failed open prints
  # nothing of its own and the caller's reason is the only line.
  printf '%s\n' "$line" 2>/dev/null >> "$LOG" || return 1
  return 0
}

if [ "$AWAIT" -eq 0 ] && [ "$RAISE_ONLY" -eq 0 ] && [ "$WAIT_ONLY" -eq 0 ]; then
  write_line "$KIND" || not_written "could not append to ${LOG} (unwritable, or the disk is full)"
  if [ "$WRITE_CAPPED" -eq 1 ]; then
    echo "emit-event.sh: ${KIND} written WITHOUT its fields (over ${MAX_LINE} bytes): only a truncated marker is in the log; shorten the fields and emit again" >&2
    exit 1
  fi
  printf 'RECORDED kind=%s ticket=%s t=%s\n' "$KIND" "$TICKET" "$WRITE_T"
  exit 0
fi

# CON-188 design.md Decision 2: reads the LAST escalation.raised event logged
# for $TICKET and prints one field of it ("raised_at", "sub_questions", or
# "escalation_id"); empty if none is found. Re-derived fresh on every call —
# never cached — since the resolving process is frequently a different one
# than the raising process (--raise-only raises, `concertino answer` or a
# later --wait-only resolves), so there is no call-stack to thread the id
# through. Moved to top level (was previously defined only inside the
# --wait-only branch) so try_resolve() and the --await paths below can call it
# too, not just --wait-only's own poll loop.
read_raised_field() {
  node -e '
    try {
      const fs = require("fs");
      const raw = fs.readFileSync(process.argv[1], "utf8");
      const ticket = process.argv[2];
      const field = process.argv[3];
      let last = null;
      for (const line of raw.split("\n")) {
        if (!line.trim()) continue;
        let ev;
        try { ev = JSON.parse(line); } catch { continue; }
        if (ev && ev.kind === "escalation.raised" && ev.ticket === ticket) last = ev;
      }
      if (!last) { process.stdout.write(""); process.exit(0); }
      let v;
      if (field === "raised_at") v = last.t;
      else if (field === "escalation_id") v = last.escalation_id;
      else v = last.sub_questions;
      process.stdout.write(v == null ? "" : String(v));
    } catch (e) { process.stdout.write(""); }
  ' "$LOG" "$TICKET" "$1" 2>/dev/null
}

# escalation.raised's `context` field (if any) gets its own write path: an
# oversized context is what pays down the byte budget — truncated visibly and
# persisted via persist-evidence.sh — never `question`/`options`, and never
# silently. See design.md Decision 3 for the full sequence this implements.
write_escalation_raised() {
  local line
  line="$(build_line escalation.raised)"
  if [ "$(LC_ALL=C; echo ${#line})" -le "$MAX_LINE" ]; then
    append_raise "$line"
    return $?
  fi

  # design.md Decision 4: an oversized `sub_questions` payload must fail the
  # raise outright, never reaching either of the two lossy fallbacks below —
  # not the "no context to blame" branch just under this, and not the
  # binary-search truncation loop further down, which would otherwise let a
  # small, legitimately-truncatable `context` mask an oversized
  # `sub_questions` array sneaking through as `{"truncated":true}`. So this
  # check runs BEFORE either fallback, and is independent of whether `context`
  # is present: rebuild the candidate line from OTHER_FIELDS (which never
  # includes `context` by construction) and see whether it still doesn't fit
  # with `context` entirely out of the picture. If `sub_questions` (or some
  # other non-context field) is unfittable on its own, bail now — same exit-1
  # contract the pre-existing "no context to blame" branch already has.
  if [ -n "$SUB_QUESTIONS" ]; then
    local saved_fields="$FIELDS" no_context_line
    FIELDS="$OTHER_FIELDS"
    no_context_line="$(build_line escalation.raised)"
    FIELDS="$saved_fields"
    if [ "$(LC_ALL=C; echo ${#no_context_line})" -gt "$MAX_LINE" ]; then
      return 1
    fi
  fi

  # Too long, and there's no context to blame — this is the pre-existing
  # question/options-too-big case. Fall through to the same last-resort every
  # other event kind already uses.
  if [ -z "$CONTEXT" ]; then
    write_line escalation.raised
    return $?
  fi

  # Persist the full context BEFORE touching FIELDS, so a failed persist can't
  # leave FIELDS half-mutated. Named by raise time (not by kind/question) so
  # concurrent or successive escalations on the same ticket never collide or
  # overwrite each other's persisted context.
  #
  # Staged under ROOT (the main checkout), not mktemp's default /tmp:
  # persist-evidence.sh now requires SOURCE_PATH to be inside SOME git working
  # tree (it FAILs otherwise, by design — see persist-evidence.sh's header), and
  # a bare /tmp directory never is one. ROOT is guaranteed to be a real git
  # working tree — it was itself resolved via git above (`main_checkout()`) —
  # so anchoring the temp dir there keeps this call compliant regardless of
  # whether emit-event.sh is running from the main checkout or a worktree.
  local epoch tmp_dir src ref="" persist_out
  epoch="$(now_ms)"
  tmp_dir="$(mktemp -d "${ROOT}/.escalation-context-tmp.XXXXXX" 2>/dev/null)" || tmp_dir=""
  if [ -n "$tmp_dir" ]; then
    src="${tmp_dir}/escalation-context-${epoch}.txt"
    printf '%s' "$CONTEXT" > "$src" 2>/dev/null
    if persist_out="$("${SCRIPT_DIR}/persist-evidence.sh" "$TICKET" "$src" 2>/dev/null)"; then
      ref="${persist_out#READY ref=}"
    fi
    # Clean up the temp file regardless of outcome — the durable copy (if any)
    # is what matters now; leaving this behind would leak into /tmp on every
    # oversized escalation.
    rm -rf "$tmp_dir" 2>/dev/null || true
  fi

  local total
  total="$(printf '%s' "$CONTEXT" | LC_ALL=C wc -c | tr -d ' ')"

  # Binary search the largest byte-prefix of CONTEXT whose truncated line
  # (prefix + visible marker + context_truncated/[context_ref]) still fits.
  # Build-then-measure, per design.md's stated mitigation — JSON escaping and
  # the marker's own digit count make the exact budget non-obvious to compute
  # analytically, so evaluate the real candidate line instead of estimating.
  local lo=0 hi="$total" mid best_fields="" best_line=""
  while [ "$lo" -le "$hi" ]; do
    mid=$(( (lo + hi) / 2 ))
    local prefix marker candidate fields_try line_try actual_bytes
    # utf8_safe_prefix backs the candidate off to the last whole UTF-8
    # character before byte `mid` when `mid` would otherwise land inside a
    # multi-byte sequence — see design.md Decision 1. A no-op for any budget
    # that already lands on a character boundary (every ASCII candidate).
    prefix="$(printf '%s' "$CONTEXT" | utf8_safe_prefix "$mid")"
    # The marker reports the actual byte length of the (possibly backed-off)
    # prefix, never the requested `mid` — see design.md Decision 2. Otherwise
    # a back-off would make the marker overstate what is actually shown.
    actual_bytes="$(printf '%s' "$prefix" | LC_ALL=C wc -c | tr -d ' ')"
    if [ -n "$ref" ]; then
      marker=" … [truncated, ${actual_bytes} of ${total} bytes shown — full context: ${ref}]"
    else
      marker=" … [truncated, ${actual_bytes} of ${total} bytes shown]"
    fi
    candidate="${prefix}${marker}"
    fields_try="${OTHER_FIELDS},\"context\":$(json_value "$candidate"),\"context_truncated\":true"
    [ -n "$ref" ] && fields_try="${fields_try},\"context_ref\":$(json_string "$ref")"
    FIELDS="$fields_try"
    line_try="$(build_line escalation.raised)"
    if [ "$(LC_ALL=C; echo ${#line_try})" -le "$MAX_LINE" ]; then
      best_fields="$fields_try"
      best_line="$line_try"
      lo=$((mid + 1))
    else
      hi=$((mid - 1))
    fi
  done

  if [ -n "$best_line" ]; then
    FIELDS="$best_fields"
    append_raise "$best_line"
    return $?
  fi

  # Even an empty context (plus its own bookkeeping keys) doesn't fit — some
  # OTHER field (question/options) is itself pathologically large. This is
  # not expected to trigger for realistic escalations; fall through to the
  # same last-resort every other event kind already uses.
  FIELDS="$OTHER_FIELDS"
  write_line escalation.raised
  return $?
}

# CON-216 design.md Decision 7. The id an event of this call carries: a waiter
# that raised its own escalation uses its own id (empty when its raise line was
# cut at the size limit and so carries none); --wait-only has none of its own and
# keeps using the latest raise.
event_escalation_id() {
  if [ "${AWAIT_OWN:-0}" -eq 1 ]; then printf '%s' "${ESCALATION_ID:-}"; else read_raised_field escalation_id; fi
}

# With no argument: prints "<number of raises of this ticket in the log> <1 if
# the raise with this call's id is among them, else 0>". With "status": prints
# "newer" when a raise line later than this call's own exists, else "latest".
raise_info() {
  node -e '
    try {
      const fs = require("fs");
      const evs = fs.readFileSync(process.argv[1], "utf8").split("\n").filter((l) => l.trim()).map((l) => { try { return JSON.parse(l); } catch { return null; } });
      const raises = evs.filter((e) => e && e.kind === "escalation.raised" && e.ticket === process.argv[2]);
      const id = process.argv[3];
      const at = id ? raises.findIndex((e) => e.escalation_id === id) : -1;
      if (process.argv[5] === "status") {
        const n = Number(process.argv[4]);
        process.stdout.write(id && at >= 0 ? (at === raises.length - 1 ? "latest" : "newer") : (!id && raises.length > n ? "newer" : "latest"));
      } else process.stdout.write(raises.length + " " + (at >= 0 ? 1 : 0));
    } catch (e) { process.stdout.write("0 0"); }
  ' "$LOG" "$TICKET" "${ESCALATION_ID:-}" "${OWN_RAISE_N:-0}" "${1:-}" 2>/dev/null
}

# CON-309: from here on the call is recording an answer and will exit 0 by
# itself. --await ignores TERM/INT for that stretch (a reset to the default
# would let a kill land between the answer and its event); --wait-only has no
# handler and keeps its plain reset, so a kill there still leaves the question
# open for the next poll.
disarm_kill() {
  if [ "${AWAIT_OWN:-0}" -eq 1 ]; then trap '' TERM INT; else trap - TERM INT; fi
}

# CON-342: is this question's answer ($1, its id, or empty) already in the log?
# A form record closes nothing. Without an id, an answer without one after the
# latest raise counts. awk on raw lines, as log_state below.
answer_logged() {
  CK_ID="$1" CK_TICKET="$(json_string "$TICKET")" awk '
    BEGIN { id = ENVIRON["CK_ID"]; tk = "\"ticket\":" ENVIRON["CK_TICKET"]
            idpat = "\"escalation_id\":\"" id "\""; found = 0 }
    index($0, tk) == 0 { next }
    /"kind":"escalation\.raised"/ { if (id == "") found = 0; next }
    /"kind":"escalation\.answered"/ {
      if (index($0, "\"answer_source\":\"form-hook\"") > 0) next
      if (id != "" ? index($0, idpat) > 0 : index($0, "\"escalation_id\":") == 0) found = 1
    }
    END { exit found ? 0 : 1 }
  ' "$LOG" 2>/dev/null
}

# CON-342: what the poll does about the answered event of a stored answer.
# Prints `skip` (write none), `wait` (not resolved yet) or `write <channel>`.
# $1 the file read, $2 the answer file itself, $3 the id, $4 1 when this call
# may write. `concertino answer` writes its file before its event and marks it
# source=cli, so a marked file waits for that event until it is 30 seconds old
# (its own mtime, the same for every --wait-only process). RESOLVE_NOW=1, on a
# kill or the deadline, does not wait.
RESOLVE_NOW=0
event_plan() {
  if [ "$4" -ne 1 ] || answer_logged "$3"; then echo skip; return 0; fi
  local mark
  case "$(<"$1")" in
    *'"source":"cli"'*) ;;
    *) echo "write dashboard"; return 0 ;;
  esac
  mark="$(node -e '
    try {
      const fs = require("fs");
      const a = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
      if (a.source === "cli") {
        const channel = ["dashboard", "cli", "chat"].includes(a.channel) ? a.channel : "cli";
        const young = Date.now() - fs.statSync(process.argv[2]).mtimeMs < 30000;
        process.stdout.write(channel + (young ? " young" : " old"));
      }
    } catch {}
  ' "$1" "$2" 2>/dev/null)"
  # No result (node was killed) is read as young, never as a dashboard answer.
  case "$mark" in
    *" old") echo "write ${mark% *}" ;;
    *)
      mark="${mark% *}"
      if [ "$RESOLVE_NOW" -eq 1 ]; then echo "write ${mark:-cli}"; else echo wait; fi ;;
  esac
}

# Shared by --await's and --wait-only's poll loops (CON-76): checks
# ANSWER_FILE for a resolution matching MULTI_PART/TOTAL (both already set by
# the caller). On a genuine resolution: disarms any kill trap (a no-op when
# none is installed, as for --wait-only — see design.md Decision 1c), records
# escalation.answered, prints the answer(s) to stdout exactly as before this
# refactor, and returns 0. Returns 1 (no output, no write) when not yet
# resolved — the caller keeps polling.
try_resolve_from() {
  local read_file="$1" answer_path="$2" write_answered="$3"
  if [ "$MULTI_PART" -eq 1 ]; then
    # design.md Decision 2/spec.md: resolved ONLY when the file parses AND
    # `complete === true` — never on file-presence alone, and never by
    # independently re-deriving completeness from `subAnswers.length`. A
    # parseable file with `complete: false` (or missing/malformed) is treated
    # identically to the file not existing yet: keep polling.
    [ -f "$read_file" ] || return 1
    # CON-156: `complete === true` is necessary but not sufficient — it must
    # ALSO carry a `subAnswers` array whose length matches this escalation's
    # own `$TOTAL` (learned from the escalation.raised event, never from the
    # answer file itself). A `complete: true` file that fails this shape
    # check is malformed, not resolved — e.g. the single-question `{answer,
    # complete}` shape mistakenly used to answer a multi-part escalation.
    # `node` reports which of the three outcomes it found via a one-word
    # prefix on stdout (nothing at all still means "not resolved yet", the
    # pre-existing signal every other path here relies on):
    #   "OK:<json array>"     — well-formed, resolved
    #   "MALFORMED:<message>" — complete:true but the shape is wrong
    #
    # CON-179: each `subAnswers` entry may be either the bare legacy value
    # (a hand-edited or pre-CON-179 answer.json — see CON-151, where a
    # purely positional array let an off-by-one silently misattribute one
    # sub-question's answer to another) or `{question, value}`, written by
    # store.writeSubAnswer() whenever it knows the sub-question's own text.
    # When an entry carries `question`, it is checked against THIS
    # escalation's own currently-raised `sub_questions[index].question`
    # (passed in as argv[3], the same $SUB_QUESTIONS this call already
    # derived TOTAL from — never re-read from the answer file, which is
    # exactly the untrusted side of this check). A mismatch means the
    # answer file was written against a different, or differently-ordered,
    # raise of this escalation — reject it the same loud, non-destructive
    # way as every other malformed shape here, never silently misattribute
    # it. An entry with no `question` (the legacy shape) is not checked —
    # "files already on disk in the old shape still resolve" — there is no
    # provenance to validate.
    # CON-180 (cycle 2 review): the malformed-dedupe hash MUST be derived from
    # the exact same bytes the verdict below was computed from. The original
    # shape here read the file once (inside node, to build the verdict) and
    # then AGAIN via a separate bash-side `cksum "$ANSWER_FILE"` call — two
    # reads of a file this process does not hold any lock on, with the poll
    # loop's own writer (a human/dashboard/CLI answering) free to rewrite it
    # in the gap. A rewrite landing in that gap makes the hash describe
    # different content than the verdict it is meant to deduplicate,
    # defeating the marker and re-warning on content that, from this
    # process's own single point of view, never should have looked new. This
    # reproduces the CI dump (run 34593785095): the first escalation's two
    # `escalation.malformed` events, one poll apart, landed right around the
    # test's own `write_sub_answer` call. Fixed by hashing the raw buffer
    # node already read to build the verdict, inside the SAME node process,
    # and threading that hash out through the result string — no second read,
    # by anyone, of a file that can change out from under this check.
    local result reason sub_answers_json content_hash stored_hash
    result="$(node -e '
      const crypto = require("crypto");
      let raw;
      try {
        raw = require("fs").readFileSync(process.argv[1]);
      } catch { process.exit(0); /* not resolved yet -- keep polling */ }
      const rawHash = crypto.createHash("sha1").update(raw).digest("hex");
      try {
        const a = JSON.parse(raw.toString("utf8"));
        const total = Number(process.argv[2]);
        let subQuestions = [];
        try {
          const parsed = process.argv[3] ? JSON.parse(process.argv[3]) : [];
          if (Array.isArray(parsed)) subQuestions = parsed;
        } catch { /* no raised sub_questions to validate against */ }
        const entryValue = (e) => (e && typeof e === "object" && !Array.isArray(e) && "value" in e) ? e.value : e;
        const entryQuestion = (e) => (e && typeof e === "object" && !Array.isArray(e) && "question" in e) ? e.question : null;
        const malformed = (msg) => process.stdout.write("MALFORMED:" + rawHash + ":" + msg);
        if (a && a.complete === true) {
          const arr = a.subAnswers;
          if (!Array.isArray(arr)) {
            malformed("subAnswers is missing or not an array (expected an array of "
              + total + " answers, one per sub-question)");
          } else if (arr.length !== total) {
            malformed("subAnswers has " + arr.length + " entries, expected " + total
              + " (one per sub-question) — arity mismatch");
          } else if (arr.some((x) => entryValue(x) == null || entryValue(x) === "")) {
            // CON-156 (cycle 3, finding 2): `complete: true` asserts every
            // sub-question was answered — a null/empty slot inside an
            // otherwise-right-length array is the same class of lie as a
            // wrong-length array (a hand-edited or partially-clobbered
            // answer.json), and must be rejected the same way, not silently
            // resolved with an empty answer for that sub-question.
            const emptyAt = arr.map((x, i) => (entryValue(x) == null || entryValue(x) === "" ? i : -1)).filter((i) => i !== -1);
            malformed("subAnswers has a null/empty entry at index "
              + emptyAt.join(",") + " while complete=true (every slot must be filled)");
          } else {
            // CON-179: provenance check -- only for entries that carry a
            // question (the legacy bare-value shape has nothing to check).
            const mismatchAt = arr.map((x, i) => {
              const q = entryQuestion(x);
              if (q == null) return -1;
              const expected = subQuestions[i] && subQuestions[i].question;
              return (expected != null && q !== expected) ? i : -1;
            }).filter((i) => i !== -1);
            if (mismatchAt.length > 0) {
              malformed("sub-answer question text does not match the "
                + "currently-raised escalation at index " + mismatchAt.join(",")
                + " -- this answer.json may belong to a different or reordered escalation");
            } else {
              process.stdout.write("OK:" + JSON.stringify(arr.map(entryValue)));
            }
          }
        }
      } catch { /* not resolved yet — keep polling */ }
    ' "$read_file" "$TOTAL" "$SUB_QUESTIONS" 2>/dev/null)"
    case "$result" in
      OK:*)
        sub_answers_json="${result#OK:}"
        ;;
      MALFORMED:*)
        local payload="${result#MALFORMED:}"
        content_hash="${payload%%:*}"
        reason="${payload#*:}"
        # Non-destructive and self-correcting (preferred option in the
        # ticket): keep polling exactly as if nothing had been written yet —
        # never write escalation.answered for a malformed file. Guarded so a
        # human/agent sees this once per distinct malformed CONTENT, not once
        # per second of the poll loop, but re-warns if the file changes again
        # (e.g. a second, differently-wrong attempt).
        #
        # CON-156 (cycle 2, finding 2): the stderr line alone is not enough —
        # under --await, stderr is buffered inside the agent's own blocked
        # Bash call and never reaches anyone until that call returns (by
        # which point the escalation may already be long past due); under
        # --wait-only the marker file below means only the FIRST of many
        # short-lived polling processes ever prints it, so a human/dashboard
        # attached only after that first poll sees nothing. Recording a
        # dedicated, NON-TERMINAL `escalation.malformed` event fixes both: the
        # event log — and therefore the dashboard, which is always watching it
        # — carries the diagnostic regardless of which process happened to be
        # polling when the bad file landed. "Non-terminal" here means exactly
        # what it means for `escalation.answer_discarded` elsewhere in this
        # script: reducer.js must NOT treat it as clearing `run.escalation`
        # the way `escalation.answered`/`escalation.timeout` do (see
        # lib/ui/reducer.js's `escalation.malformed` case) — the escalation
        # stays open and NEEDS YOU, exactly as it should while its own
        # answer.json remains malformed.
        local warn_marker="$answer_path.malformed-warned"
        # CON-180 (cycle 2 fix): `content_hash` is now the sha1 of the exact
        # bytes node's verdict above was computed from (threaded through
        # `result`, split out above) — never a second, independent read of
        # $ANSWER_FILE. See the comment above the node invocation for why the
        # old two-read shape (verdict from one read, `cksum` from another)
        # was the actual CON-180 mechanism: a rewrite landing between the two
        # reads made the dedupe hash describe different content than the
        # verdict it was meant to deduplicate.
        #
        # `pid`/`poll_n` remain as CI diagnostics: they distinguish "one
        # process re-warned on consecutive polls" from "two processes polled
        # the same file" if a DIFFERENT extra-malformed symptom ever
        # resurfaces. Purely additive fields; never consulted by any control
        # flow here.
        stored_hash="$(cat "$warn_marker" 2>/dev/null || printf '%s' "<absent>")"
        MALFORMED_POLL_N=$(( ${MALFORMED_POLL_N:-0} + 1 ))
        if [ ! -f "$warn_marker" ] || [ "$stored_hash" != "$content_hash" ]; then
          echo "concertino: $answer_path is malformed and was NOT recorded as an answer — $reason" >&2
          # CON-188 task 3.4: read back rather than relying on any in-process
          # ESCALATION_ID — try_resolve() runs in both --await's own process
          # (which raised the escalation) and --wait-only's separate poll
          # process (which never raised it in this process at all).
          local resolve_id
          resolve_id="$(event_escalation_id)"
          FIELDS=",\"reason\":$(json_value "$reason")"
          FIELDS="${FIELDS},\"pid\":$$,\"poll_n\":$MALFORMED_POLL_N"
          FIELDS="${FIELDS},\"content_hash\":$(json_value "$content_hash"),\"stored_hash\":$(json_value "$stored_hash")"
          [ -n "$resolve_id" ] && FIELDS="${FIELDS},\"escalation_id\":$(json_string "$resolve_id")"
          write_line escalation.malformed || true
          printf '%s' "$content_hash" > "$warn_marker" 2>/dev/null || true
        fi
        return 1
        ;;
      *)
        return 1
        ;;
    esac
    local resolve_id plan
    resolve_id="$(event_escalation_id)"
    plan="$(event_plan "$read_file" "$answer_path" "$resolve_id" "$write_answered")"
    [ "$plan" != wait ] || return 1
    # Disarm before the final write — same reasoning as the single-question
    # path just below.
    disarm_kill
    # `sub_answers` mirrors the existing singular `answer` field — a
    # JSON-string-encoded value through the same generic mechanism
    # `sub_questions` itself uses (design.md Decision 5).
    FIELDS=",\"sub_answers\":$(json_value "$sub_answers_json"),\"resolution_channel\":\"${plan#write }\""
    [ -n "$resolve_id" ] && FIELDS="${FIELDS},\"escalation_id\":$(json_string "$resolve_id")"
    [ "$plan" = skip ] || write_line escalation.answered
    # One sub-answer per line, in sub-question order — the stdout contract
    # stays "read stdout, get the answer(s)" without inventing a second
    # output channel (design.md Decision 5).
    printf '%s' "$sub_answers_json" | node -e '
      let s = "";
      process.stdin.on("data", (d) => { s += d; });
      process.stdin.on("end", () => {
        let arr;
        try { arr = JSON.parse(s); } catch { arr = []; }
        for (const a of arr) process.stdout.write(String(a == null ? "" : a) + "\n");
      });
    ' || { [ "${AWAIT_OWN:-0}" -eq 1 ] && exit 1; }   # a real exit: a return would let a repeat record the answer twice
    return 0
  fi

  [ -f "$read_file" ] || return 1
  # CON-340 (driver-ruling-aware): a file marked source=driver was written by
  # `concertino rule`, which records the event itself. It resolves only once
  # that event is in the log (node exits 10), and is never recorded here.
  local answer resolve_id rc
  resolve_id="$(event_escalation_id)"
  answer="$(node -e '
    try {
      const fs = require("fs");
      const [file, log, id] = process.argv.slice(1);
      const a = JSON.parse(fs.readFileSync(file, "utf8"));
      const answer = String(a.answer == null ? "" : a.answer);
      if (a.source === "driver") {
        const logged = !!id && fs.readFileSync(log, "utf8").split("\n").some((l) => {
          try {
            const e = JSON.parse(l);
            return e.kind === "escalation.answered" && e.answer_source === "driver"
              && e.escalation_id === id && String(e.answer) === answer;
          } catch { return false; }
        });
        if (!logged) process.exit(0);
        process.exitCode = 10;
      }
      process.stdout.write(answer);
    } catch { process.stdout.write(""); }
  ' "$read_file" "$LOG" "$resolve_id" 2>/dev/null)"
  rc=$?
  [ -n "$answer" ] || return 1
  local plan=skip
  if [ "$rc" -ne 10 ]; then
    plan="$(event_plan "$read_file" "$answer_path" "$resolve_id" "$write_answered")"
    [ "$plan" != wait ] || return 1
  fi
  # Disarm before the final write: from here on we are exiting 0 with a real
  # answer, so a signal landing in this last stretch must not overwrite that
  # outcome with a spurious escalation.timeout.
  disarm_kill
  if [ "$rc" -eq 10 ]; then
    echo "concertino: this answer is a driver ruling (answer_source=driver), not the owner's" >&2
    printf '%s\n' "$answer"
    return 0
  fi
  # The channel is the dashboard's, or the marked file's. No answer_source: a
  # file is not the owner (CON-342).
  # $answer is free text a human typed at the escalation screen — unbounded by
  # construction, so this write needs the cap as much as any other.
  FIELDS=",\"answer\":$(json_value "$answer"),\"resolution_channel\":\"${plan#write }\""
  [ -n "$resolve_id" ] && FIELDS="${FIELDS},\"escalation_id\":$(json_string "$resolve_id")"
  [ "$plan" = skip ] || write_line escalation.answered
  printf '%s\n' "$answer"
  return 0
}


# --await's poll step. It resolves from answer.json only while its own raise is
# still the latest of the ticket: the file is copied FIRST and the check made
# second, because a newer raise's answer can only exist after that raise's line.
# Once a newer raise exists it reads its own answers/<id>.json instead; only
# `concertino answer` writes that file and it records escalation.answered itself,
# so nothing is written here. A waiter with no id of its own cannot be named a
# file, so it keeps waiting. --wait-only keeps reading answer.json (the latest).
try_resolve() {
  [ "${AWAIT_OWN:-0}" -eq 1 ] || { try_resolve_from "$ANSWER_FILE" "$ANSWER_FILE" 1; return $?; }
  local snap status rc own
  snap="${RUN_DIR}/.answer-snap.$$"
  cp "$ANSWER_FILE" "$snap" 2>/dev/null || snap=""
  status="$(raise_info status)"
  if [ "$status" = "latest" ]; then
    [ -n "$snap" ] || return 1
    try_resolve_from "$snap" "$ANSWER_FILE" 1; rc=$?
    rm -f "$snap"
    return $rc
  fi
  [ -z "$snap" ] || rm -f "$snap"
  [ -n "${ESCALATION_ID:-}" ] || return 1
  own="${RUN_DIR}/answers/${ESCALATION_ID}.json"
  try_resolve_from "$own" "$own" 0
}

# --- --wait-only: poll an already-raised escalation, bounded by this call's
# own short budget (CON-76 design.md Decisions 1b/1c/2/3) ------------------
if [ "$WAIT_ONLY" -eq 1 ]; then
  # design.md Decision 1b: default a missing/malformed max_wait_sec rather
  # than let arithmetic below fail on an empty or non-numeric value.
  case "$MAX_WAIT_SEC" in
    ''|*[!0-9]*) MAX_WAIT_SEC=25 ;;
  esac

  # read_raised_field() is defined at top level (above write_escalation_raised)
  # so it is shared with try_resolve()/the --await paths — see its definition
  # for the full rationale.
  RAISED_AT="$(read_raised_field raised_at)"
  # design.md Decision 1b: sub_questions/total detection reads from the same
  # already-logged escalation.raised event raised_at is read from — the same
  # source, never a separately-supplied total= argument.
  SUB_QUESTIONS="$(read_raised_field sub_questions)"

  MULTI_PART=0
  TOTAL=0
  if [ -n "$SUB_QUESTIONS" ]; then
    MULTI_PART=1
    TOTAL="$(printf '%s' "$SUB_QUESTIONS" | node -e '
      try {
        const arr = JSON.parse(require("fs").readFileSync(0, "utf8"));
        process.stdout.write(String(Array.isArray(arr) ? arr.length : 0));
      } catch { process.stdout.write("0"); }
    ' 2>/dev/null)"
    [ -z "$TOTAL" ] && TOTAL=0
  fi

  # design.md Decision 2: the REAL deadline is anchored to the persisted
  # raise time, not to this call's own start time — it survives being split
  # across many short --wait-only calls. Left unset (never reached) when no
  # escalation.raised event is found for this ticket at all — a caller error,
  # not a case this call can usefully treat as "timed out".
  TIMEOUT_MIN="${CONCERTINO_ESCALATION_TIMEOUT_MIN:-60}"
  if [ -n "$RAISED_AT" ]; then
    REAL_DEADLINE_MS=$(( RAISED_AT + TIMEOUT_MIN * 60 * 1000 ))
  fi

  # design.md Decision 1c: no on_kill trap here — a TERM/INT during this call
  # simply ends the process with no event written, leaving the escalation
  # exactly as open as it was before this poll attempt.

  # CON-320: the budget is checked AFTER the poll. Whole-second timestamps mean
  # a second boundary can pass before a first check, and a call that never polls
  # would report a stored answer as still open.
  CALL_DEADLINE=$(( $(date +%s) + MAX_WAIT_SEC ))
  while :; do
    if try_resolve; then
      exit 0
    fi
    if [ -n "$RAISED_AT" ] && [ "$(now_ms)" -ge "$REAL_DEADLINE_MS" ]; then
      # The escalation's own real deadline — not this call's max_wait_sec —
      # has been reached: terminal, exactly as --await's own timeout is.
      # CON-188 task 3.3: escalation_id only, NO resolution_channel — a
      # timeout is the absence of a resolution channel (design.md Decision 4).
      # CON-342: a stored `concertino answer` file is an answer, not a
      # timeout, and a logged answer needs no closing event.
      RESOLVE_NOW=1
      if try_resolve; then exit 0; fi
      FIELDS=""
      RESOLVE_ID="$(read_raised_field escalation_id)"
      [ -n "$RESOLVE_ID" ] && FIELDS=",\"escalation_id\":$(json_string "$RESOLVE_ID")"
      answer_logged "$RESOLVE_ID" || write_line escalation.timeout || true
      exit 1
    fi
    sleep 1
    [ "$(date +%s)" -lt "$CALL_DEADLINE" ] || break
  done

  # This call's own short budget elapsed first — still open, neither resolved
  # nor timed out. No discard, no write. The caller calls --wait-only again.
  exit 2
fi

# CON-309: --await's kill handler. A harness-imposed call timeout (Claude
# Code's Bash tool defaults to 120000ms — well inside this script's own default
# wait) kills the process with SIGTERM (Ctrl-C sends SIGINT), not by letting the
# deadline elapse. The handler is installed BEFORE the question is written, so
# no kill can leave an escalation.raised in the log with nothing to say the wait
# ended; AWAIT_PHASE (see append_raise) says what is true at that moment.
#
# Exit directly rather than clearing the trap and re-raising the signal: a
# script that reaches this point is, by construction, running as the
# backgrounded half of `--await` (the caller invoked it as a blocking foreground
# call, but under job-control-off — the normal case for a non-interactive
# script — bash auto-ignores INT/QUIT for async jobs at spawn). `trap - INT`
# would revert to exactly that inherited SIG_IGN, so a self-sent `kill -s INT
# "$$"` silently no-ops and the process sails on to its 60-minute default
# deadline instead of dying — the trap would then have recorded
# escalation.timeout while the process itself kept running, which is worse
# than doing nothing. A plain `exit` has no such failure mode.
on_kill() {
  case "${AWAIT_PHASE:-}" in
    before)  exit 1 ;;                       # nothing is in the log: write nothing
    writing) KILL_PENDING=1; return 0 ;;     # append_raise acts on it once the line is in
  esac
  close_unanswered
}

# CON-309: prints "closed" when the log already holds an escalation.answered or
# escalation.timeout for this call's question, else "open". Done with awk, not
# node: an inherited ignore of TERM/INT (the `trap ''` in close_unanswered)
# survives awk but not node, and a check that dies must never read as "open".
# This script writes every event, so kind and id are flat fields and a quote
# inside a text is escaped: matching the raw line is safe. A raise without an id
# is its own raise number (OWN_RAISE_N), or the latest one without an id while
# that is not set yet; an event without an id that follows it closes it.
log_state() {
  CK_ID="${ESCALATION_ID:-}" CK_TICKET="$(json_string "$TICKET")" CK_N="${OWN_RAISE_N:-0}" awk '
    BEGIN { id = ENVIRON["CK_ID"]; tk = "\"ticket\":" ENVIRON["CK_TICKET"]; n = ENVIRON["CK_N"] + 0
            idpat = "\"escalation_id\":\"" id "\""; none = "\"escalation_id\":"; closed = 0; track = 0; seen = 0 }
    index($0, tk) == 0 { next }
    /"kind":"escalation\.raised"/ {
      seen++
      if (id == "") track = (n > 0) ? (seen == n) : (index($0, none) == 0)
      if (id == "" && track) closed = 0          # a closing event of an earlier question does not count
      next
    }
    /"kind":"escalation\.(answered|timeout)"/ {
      if (index($0, "\"answer_source\":\"form-hook\"") > 0) next   # CON-335: a record closes nothing
      if (id != "") { if (index($0, idpat) > 0) closed = 1 }
      else if (track && index($0, none) == 0) closed = 1
    }
    END { print closed ? "closed" : "open" }
  ' "$LOG" 2>/dev/null
}

# CON-309: closes a question that got no answer, for the kill handler and for
# the deadline. Exactly one terminal event per question:
#  1. ignore further signals, so two signals give one timeout (awk, grep, cp and
#     sleep keep that ignore; node does not, so no step may read a dead node as
#     "no answer");
#  2. an answer or timeout already in the log: write nothing;
#  3. once polling has begun, a complete stored answer is recorded as the answer
#     (try_resolve returns 1 both for "none" and for a dead node, so it is
#     repeated while an answer file exists);
#  4. otherwise one escalation.timeout.
close_unanswered() {
  trap '' TERM INT
  local state="" n=0
  while [ "$n" -lt 3 ]; do
    state="$(log_state)"
    case "$state" in closed|open) break ;; esac
    n=$((n + 1))
  done
  if [ "$state" = closed ]; then rm -f "${RUN_DIR}/.answer-snap.$$" 2>/dev/null; exit 1; fi
  if [ "${AWAIT_PHASE:-}" = waiting ]; then
    RESOLVE_NOW=1   # CON-342
    n=0
    while :; do
      if try_resolve; then exit 0; fi
      n=$((n + 1))
      [ "$n" -lt 3 ] || break
      [ -f "$ANSWER_FILE" ] || [ -f "${RUN_DIR}/answers/${ESCALATION_ID:-_}.json" ] || break
    done
  fi
  rm -f "${RUN_DIR}/.answer-snap.$$" 2>/dev/null
  # CON-188 task 3.3: ESCALATION_ID is already set (this is the same process
  # that raised the escalation), empty when its raise line was cut.
  FIELDS=""
  [ -n "${ESCALATION_ID:-}" ] && FIELDS=",\"escalation_id\":$(json_string "$ESCALATION_ID")"
  write_line escalation.timeout || true
  exit 1
}

# An escalation always lands in the log as `escalation.raised`, whatever kind
# the caller passed, so the reducer has one thing to look for. Relabelling
# before the write is deliberate: the longer kind string has to be inside the
# byte cap, not sneaked past it afterwards.
#
# CON-188 design.md Decision 1: generate the escalation_id here, once per
# raise — this point is reached exactly once per --await/--raise-only call
# (the WAIT_ONLY branch above always exits before here), so it is the one
# moment every escalation passes through exactly once, in both modes.
# Folded into both FIELDS and OTHER_FIELDS (like sub_questions above) so it
# survives write_escalation_raised()'s oversized-line rebuild paths, which
# rebuild the line from OTHER_FIELDS.
ESCALATION_ID="${TICKET}-$(now_ms)-$(random_hex)"
FIELDS="${FIELDS},\"escalation_id\":$(json_string "$ESCALATION_ID")"
OTHER_FIELDS="${OTHER_FIELDS},\"escalation_id\":$(json_string "$ESCALATION_ID")"

# If that write fails there is nothing for a human to answer — the dashboard
# will never show the escalation, so polling for an answer would block for the
# full timeout on a question nobody was asked. Bail immediately instead and let
# the caller fall back to presenting the escalation in chat, exactly as it does
# on timeout.
if [ "$AWAIT" -eq 1 ]; then
  AWAIT_PHASE=before
  trap on_kill TERM INT
fi
STALE_DISCARD=1
if ! write_escalation_raised; then
  exit 1
fi
# CON-216: a raise line cut at the size limit carries no id. Then this call has
# no id of its own: its events carry none (the reducer treats an event without
# an id as being about the escalation on screen). OWN_RAISE_N marks which raise
# line is its own.
read -r OWN_RAISE_N OWN_ID_LOGGED <<< "$(raise_info)"
[ "${OWN_ID_LOGGED:-0}" = "1" ] || ESCALATION_ID=""

# --- --raise-only: write escalation.raised (above) and return immediately -
if [ "$RAISE_ONLY" -eq 1 ]; then
  if [ "$ANSWER_VIA" = form ]; then
    if [ -n "$ESCALATION_ID" ]; then
      printf 'ESCALATION %s\n' "$ESCALATION_ID"
    else
      echo "emit-event.sh: the raise was cut at ${MAX_LINE} bytes and carries no id; shorten it and raise again" >&2
    fi
  fi
  exit 0
fi

# --- --await from here down: unchanged behavior ----------------------------
AWAIT_OWN=1

# design.md Decision 1/2: when raised with `sub_questions`, --await is in
# multi-part mode. Learn `total` (the sub-question count) up front, before
# entering the poll loop, so the completeness check below never has to
# re-derive it from `answer.json` itself (a stale/mismatched `total` inside
# that file is exactly the kind of divergence the explicit `complete` field —
# not `subAnswers.length` — is meant to catch structurally). A malformed
# `sub_questions` value degrades to `total=0`, which simply never matches any
# real `answer.json`'s `complete:true` and so never resolves — the caller
# already gets nothing usable from a malformed payload either way.
MULTI_PART=0
TOTAL=0
if [ -n "$SUB_QUESTIONS" ]; then
  MULTI_PART=1
  TOTAL="$(printf '%s' "$SUB_QUESTIONS" | node -e '
    try {
      const arr = JSON.parse(require("fs").readFileSync(0, "utf8"));
      process.stdout.write(String(Array.isArray(arr) ? arr.length : 0));
    } catch { process.stdout.write("0"); }
  ' 2>/dev/null)"
  [ -z "$TOTAL" ] && TOTAL=0
fi

# --- blocking escalation ---------------------------------------------------
# Poll for the answer file the dashboard writes. This is the whole control
# plane: no keystroke injection, no detecting when a harness is at a prompt.
TIMEOUT_MIN="${CONCERTINO_ESCALATION_TIMEOUT_MIN:-60}"
DEADLINE=$(( $(date +%s) + TIMEOUT_MIN * 60 ))
# From here a kill takes a stored answer first (see close_unanswered).
AWAIT_PHASE=waiting

while [ "$(date +%s)" -lt "$DEADLINE" ]; do
  if try_resolve; then
    exit 0
  fi
  sleep 1
done

# Timed out: tell the log, and exit non-zero so the caller falls back to its
# own escalation path (printing the question to chat). The dashboard is an
# accelerator for escalations — never a new way for a run to hang.
# close_unanswered ignores further signals first, so this last stretch cannot
# race a kill into writing escalation.timeout twice, and writes nothing when the
# log already holds an answer to this question.
close_unanswered
