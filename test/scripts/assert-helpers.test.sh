#!/usr/bin/env bash
# CON-217: every assertion, counting and search helper in the shell suites must
# tell "no match" from "could not look". This runs the REAL definitions, cut out
# of their files, against a missing input and against broken commands.
#
# Run: bash test/scripts/assert-helpers.test.sh
# ASSERT_HELPERS_SRC=<dir> takes the definitions from another copy of
# test/scripts (for example the pre-CON-217 one, to see this fail).
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SRC="${ASSERT_HELPERS_SRC:-$HERE}"
. "$HERE/lib/tmp-scratch.sh"
trap con181_cleanup_scratch EXIT
. "$HERE/lib/assert.sh"

PASS=0; FAIL=0
ok()  { PASS=$((PASS+1)); echo "  ok   $1"; }
bad() { FAIL=$((FAIL+1)); echo "  FAIL $1"; echo "       $2"; }

echo "assert-helpers (CON-217): a search that cannot run is a failure"

WORK="$(mktemp -d)"
REC="$WORK/records"
ERRS="$WORK/stderr"
GONE="$WORK/never-created"
printf 'alpha\nneedle\nneedle\n' > "$WORK/file"

# Commands that exist on PATH and fail.
BROKEN="$WORK/broken"
mkdir "$BROKEN"
for c in grep cat wc find git node pgrep; do
  printf '#!/bin/sh\necho "stubbed %s failure" >&2\nexit 2\n' "$c" > "$BROKEN/$c"
  chmod +x "$BROKEN/$c"
done

# def <file> <name>: the helper's definition, one-line or multi-line.
def() {
  awk -v n="$2" '
    !f && $0 ~ ("^[ \t]*" n "[ \t]*\\(\\)[ \t]*\\{") {
      match($0, /^[ \t]*/); ind = substr($0, 1, RLENGTH); f = 1; print
      if ($0 ~ /\}[ \t]*(#.*)?$/) exit
      next
    }
    f { print; if ($0 == ind "}") exit }' "$SRC/$1"
}

# defs <file> <name...>; a name that is not there is itself a failure.
defs() {
  local f="$1" n d out=""; shift
  for n in "$@"; do
    d="$(def "$f" "$n")"
    [ -n "$d" ] || { echo "echo 'no definition of $n in $f' >&2; exit 97"; return; }
    out="$out$d"$'\n'
  done
  printf '%s' "$out"
}

# run <definitions> <setup> <call> [broken]: in a fresh subshell. Sets OUT (the
# call's stdout) and leaves ok/bad records in $REC.
run() {
  : > "$REC"
  OUT="$( (
    ok()    { echo "PASS $1" >> "$REC"; }
    bad()   { echo "FAIL $1 :: ${2:-}" | tr '\n' ' ' >> "$REC"; echo >> "$REC"; }
    check() { if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected [$3] got [$2]"; fi; }
    eval "$1"
    eval "$2"
    [ -z "${4:-}" ] || PATH="$BROKEN:$PATH"
    eval "$3"
  ) 2> "$ERRS" )"
}
records() { local r; r="$(< "$REC")"; printf '%s' "$r"; }
has_record() { [[ $'\n'"$(records)" == *$'\n'"$1 "* ]]; }
mentions() { [[ "$(records)$(< "$ERRS")" == *"$1"* ]]; }

# --- assertion helpers -------------------------------------------------------
# refuses <desc> <text the failure must carry>: a failure, and no pass.
refuses() {
  if has_record FAIL && ! has_record PASS && mentions "could not search" && mentions "$2"; then
    ok "$1"
  else
    bad "$1" "records: [$(records)]"
  fi
}
works() { # <desc> <PASS|FAIL>
  if has_record "$2"; then ok "$1"; else bad "$1" "records: [$(records)] stderr: $(< "$ERRS")"; fi
}

file_assert() { # <file> <name> <pos|neg>
  local d want=PASS unwanted=FAIL; d="$(defs "$1" "$2")"
  [ "$3" = pos ] || { want=FAIL; unwanted=PASS; }
  run "$d" "" "$2 label needle '$WORK/file'";  works "$1 $2: present needle" "$want"
  run "$d" "" "$2 label absent '$WORK/file'";  works "$1 $2: absent needle" "$unwanted"
  run "$d" "" "$2 label needle '$GONE'";       refuses "$1 $2: missing file" "$GONE"
  run "$d" "" "$2 label needle '$WORK/file'" broken
  refuses "$1 $2: broken grep" "stubbed grep failure"
}

# <file> <name> <pos|neg> <args, with %H for the haystack and %N the needle>
str_assert() {
  local d want=PASS unwanted=FAIL call; d="$(defs "$1" "$2")"
  [ "$3" = pos ] || { want=FAIL; unwanted=PASS; }
  call="$2 $4"
  call="${call//%H/\"\$HAY\"}"
  run "$d" "HAY='a needle b'; N=needle" "${call//%N/\"\$N\"}"; works "$1 $2: present needle" "$want"
  run "$d" "HAY='a needle b'; N=absent" "${call//%N/\"\$N\"}"; works "$1 $2: absent needle" "$unwanted"
  run "$d" "HAY='a needle b'; N=needle" "${call//%N/\"\$N\"}" broken
  refuses "$1 $2: broken grep" "stubbed grep failure"
}

# Every has / hasnt / lacks definition in the suites, so a new copy is covered
# or this fails. String-haystack ones are named here; the rest take a file.
STRING_FORMS=" assert-cwd.test.sh:has check-constraints-carryover.test.sh:has
  check-gate-chain-change.test.sh:has check-gate-chain-change.test.sh:lacks
  check-gate-verdicts.test.sh:has check-gate-verdicts.test.sh:lacks
  check-pr-mergeable.test.sh:has check-pr-mergeable.test.sh:lacks
  premise-validation-demonstration.test.sh:has
  resolve-review-base.test.sh:has resolve-review-base.test.sh:lacks
  resolve-speed.test.sh:has test-gate-in-isolation.test.sh:has standalone-triage-render.test.sh:lacks "
# These match with `case`, a builtin that cannot fail to run. Their input still
# can be unread; follow-up-policy-render's hasnt is exercised for that below.
CASE_FORMS=" follow-up-policy.test.sh:has follow-up-policy-render.test.sh:has follow-up-policy-render.test.sh:hasnt "

file_forms=0
for path in "$SRC"/*.test.sh; do
  f="${path##*/}"
  [ "$f" = assert-helpers.test.sh ] && continue
  while read -r name; do
    [ -n "$name" ] || continue
    case "$CASE_FORMS" in *" $f:$name "*) continue ;; esac
    case "$STRING_FORMS" in *[[:space:]]"$f:$name"[[:space:]]*) continue ;; esac
    kind=neg; [ "$name" = has ] && kind=pos
    file_assert "$f" "$name" "$kind"; file_forms=$((file_forms+1))
  done <<<"$(sed -nE 's/^[[:space:]]*(has|hasnt|lacks|lacks_in)[[:space:]]*\(\).*/\1/p' "$path")"
done
if [ "$file_forms" -ge 30 ]; then ok "discovered $file_forms file-form assertion helpers"
else bad "discovered the file-form assertion helpers" "only $file_forms"; fi

str_assert assert-cwd.test.sh has pos "label %N %H"
for f in check-constraints-carryover check-gate-chain-change check-gate-verdicts check-pr-mergeable \
         premise-validation-demonstration resolve-review-base resolve-speed test-gate-in-isolation; do
  str_assert "$f.test.sh" has pos "label %H %N"
done
for f in check-gate-chain-change check-gate-verdicts check-pr-mergeable resolve-review-base standalone-triage-render; do
  str_assert "$f.test.sh" lacks neg "label %H %N"
done
str_assert harness-identity.test.sh has_str pos "label %H %N"

d="$(defs resolve-review-base.test.sh is_sha)"
run "$d" "" "is_sha label $(printf '%040d' 0)"; works "is_sha: a SHA" PASS
run "$d" "" "is_sha label nope"; works "is_sha: not a SHA" FAIL
run "$d" "" "is_sha label $(printf '%040d' 0)" broken; refuses "is_sha: broken grep" "stubbed grep failure"

d="$(defs check-agent-merge-permission.test.sh lacks_sync)"
run "$d" "ERR='$WORK/file'" "lacks_sync label"; works "lacks_sync: quiet stderr file" PASS
run "$d" "ERR='$GONE'" "lacks_sync label"; refuses "lacks_sync: missing file" "$GONE"
run "$d" "ERR='$WORK/file'" "lacks_sync label" broken; refuses "lacks_sync: broken grep" "stubbed grep failure"

# --- counting and value helpers ----------------------------------------------
# A failed answer is the token: no number, no empty string, and new each time.
unknown() { # <desc> <definitions> <setup> <call> [broken]
  local first
  run "$2" "$3" "$4" "${5:-}"; first="$OUT"
  run "$2" "$3" "$4" "${5:-}"
  if [[ "$first" == *'#uncountable#'* && "$OUT" == *'#uncountable#'* && "$first" != "$OUT" ]]; then
    ok "$1"
  else
    bad "$1" "got [$first] then [$OUT]"
  fi
}
answers() { # <desc> <definitions> <setup> <call> <expected output>
  run "$2" "$3" "$4"
  if [ "$OUT" = "$5" ]; then ok "$1"; else bad "$1" "expected [$5] got [$OUT]; $(< "$ERRS")"; fi
}

# Fixture: a repo root with a log in it, and the other fixture directories.
FX="$WORK/fx"
mkdir -p "$FX/.concertino/runs/T-1" "$FX/empty"
LOG="$FX/.concertino/runs/T-1/events.jsonl"
printf '{"kind":"escalation.raised","escalation_id":"e1"}\n{"kind":"escalation.timeout"}\n' > "$LOG"
printf 'pr merge 1\napi x\n' > "$FX/calls.log"
printf 'note: backend oops\n^pr merge never\n' > "$FX/err.txt"
printf '\n\n' > "$FX/marks"
GLOBALS="REPO='$FX'; GHD='$FX'; GH_MOCK_DIR='$FX'; STUBS='$FX'; STUB_NODE_LOG='$FX/marks'; LOG='$LOG'"
NOGLOBALS="REPO='$GONE'; GHD='$GONE'; GH_MOCK_DIR='$GONE'; STUBS='$GONE'; STUB_NODE_LOG='$GONE/marks'"

# Strict counters: the input must exist.
d="$(defs agent-merge-permission-render.test.sh count_substr)"
answers "count_substr counts occurrences" "$d" "" "count_substr needle '$WORK/file'" 2
unknown "count_substr: missing file" "$d" "" "count_substr needle '$GONE'"
unknown "count_substr: broken grep" "$d" "" "count_substr needle '$WORK/file'" broken
d="$(defs watch-smoke.test.sh esc_count)"
answers "esc_count counts occurrences" "$d" "" "esc_count needle '$WORK/file'" 2
unknown "esc_count: missing file" "$d" "" "esc_count needle '$GONE'"
unknown "esc_count: broken grep" "$d" "" "esc_count needle '$WORK/file'" broken
d="$(defs check-gate-verdicts.test.sh count_lines)"
answers "count_lines counts lines" "$d" "" "count_lines \$'a\nFAIL x' '^FAIL '" 1
unknown "count_lines: broken grep" "$d" "" "count_lines 'a' 'a'" broken
for n in reused errs; do
  d="$(defs start-servers-freshness.test.sh "$n")"
  unknown "$n: missing err.txt" "$d" "$NOGLOBALS" "$n backend"
  unknown "$n: broken grep" "$d" "$GLOBALS" "$n backend" broken
done

# Or-absent counters: 0 only for "nothing written" under a real fixture dir.
# or_absent_case <file> <name> <call, $F = the counted path> <existing path> <count> <deps...>
or_absent_case() {
  local f="$1" name="$2" call="$3" path="$4" want="$5" d; shift 5
  d="$(defs "$f" "$@" "$name")"
  unknown "$f $name: fixture directory does not exist" "$d" "$NOGLOBALS; F='$GONE/log'" "$call"
  answers "$f $name: nothing written yet" "$d" \
    "REPO='$FX/empty'; F=\"\$REPO/sub/log\"; GHD=\"\$REPO\"; GH_MOCK_DIR=\"\$REPO\"; STUBS=\"\$REPO\"; STUB_NODE_LOG=\"\$REPO/marks\"" "$call" 0
  answers "$f $name: counts what is there" "$d" "$GLOBALS; F='$path'" "$call" "$want"
  unknown "$f $name: broken command" "$d" "$GLOBALS; F='$path'" "$call" broken
}
or_absent_case check-merge-readiness.test.sh merge_calls "merge_calls" "" 1
or_absent_case merge-pr.test.sh merge_calls "merge_calls" "" 1
or_absent_case merge-pr.test.sh all_calls "all_calls" "" 2
or_absent_case now-ms.test.sh node_calls "node_calls" "" 2
or_absent_case escalation-kill-window.test.sh count 'count "$F" escalation.raised' "$LOG" 1
or_absent_case escalation-waiter-target.test.sh COUNT_KIND 'COUNT_KIND "$F" escalation.raised' "$LOG" 1
or_absent_case report-cost.test.sh event_count 'event_count "$F"' "$LOG" 2
or_absent_case lib/wait-bounded.sh poll_count 'poll_count "$F"' "$FX/marks" 2

d="$(defs report-cost.test.sh event_count)"
unknown "event_count: path outside the fixture directory" "$d" "$GLOBALS" "event_count '$WORK/elsewhere'"
d="$(defs lib/wait-bounded.sh poll_count)"
unknown "poll_count: REPO unset" "$d" "unset REPO" "poll_count /polls"

d="$(defs emit-event.test.sh log_lines)"
answers "log_lines counts the log" "$d" "" "log_lines '$FX'" 2
answers "log_lines: nothing written yet" "$d" "" "log_lines '$FX/empty'" 0
unknown "log_lines: fixture directory does not exist" "$d" "" "log_lines '$GONE'"
unknown "log_lines: broken find" "$d" "" "log_lines '$FX'" broken

d="$(defs escalation-kill-window.test.sh count _tally_present tally)"
answers "tally composes three counts" "$d" "$GLOBALS" 'tally "$LOG"' "1/1/0"
answers "tally: nothing written yet" "$d" "REPO='$FX/empty'" 'tally "$REPO/x/events.jsonl"' "0/0/0"
unknown "tally: fixture directory does not exist" "$d" "$NOGLOBALS" "tally '$GONE/events.jsonl'"
unknown "tally: broken grep" "$d" "$GLOBALS" 'tally "$LOG"' broken
d="$(defs escalation-kill-window.test.sh valid_lines)"
printf '{}\n' > "$FX/good.jsonl"
answers "valid_lines: complete lines" "$d" "$GLOBALS" "valid_lines '$FX/good.jsonl'" ok
answers "valid_lines: nothing written yet" "$d" "REPO='$FX/empty'" 'valid_lines "$REPO/x/events.jsonl"' ok
unknown "valid_lines: fixture directory does not exist" "$d" "$NOGLOBALS" "valid_lines '$GONE/events.jsonl'"
unknown "valid_lines: broken node" "$d" "$GLOBALS" "valid_lines '$FX/good.jsonl'" broken

# Values whose empty (or "no") answer is what some assertion expects.
d="$(defs escalation-kill-window.test.sh ids_of)"
answers "ids_of finds the id" "$d" "" "ids_of '$LOG'" e1
answers "ids_of: no match is empty" "$d" "" "ids_of '$WORK/file'" ""
unknown "ids_of: missing file" "$d" "" "ids_of '$GONE'"
unknown "ids_of: broken grep" "$d" "" "ids_of '$LOG'" broken
d="$(defs escalation-kill-window.test.sh anchor)"
answers "anchor finds the line" "$d" "EMIT_SCRIPT='$WORK/file'" "anchor '^alpha'" 1
unknown "anchor: missing file" "$d" "EMIT_SCRIPT='$GONE'" "anchor x"
unknown "anchor: broken grep" "$d" "EMIT_SCRIPT='$WORK/file'" "anchor x" broken
d="$(defs ticket-pattern.test.sh extract)"
answers "extract: no match is empty" "$d" "" "extract '$WORK/file'" ""
unknown "extract: missing file" "$d" "" "extract '$GONE'"
unknown "extract: broken grep" "$d" "" "extract '$WORK/file'" broken
d="$(defs cleanup.test.sh branch_in)"
unknown "branch_in: not a repository" "$d" "" "branch_in '$GONE' main"
d="$(defs cleanup.test.sh repo_state)"
unknown "repo_state: broken git" "$d" "" "repo_state '$FX'" broken
d="$(defs harness-identity.test.sh harness_of)"
answers "harness_of: no log yet" "$d" "" "harness_of '$FX/empty' T-1" ""
unknown "harness_of: no such repo" "$d" "" "harness_of '$GONE' T-1"
unknown "harness_of: broken node" "$d" "" "harness_of '$FX' T-1" broken
d="$(defs instrumentation-digest.test.sh events_of)"
answers "events_of: no log yet" "$d" "" "events_of '$FX/empty' T-1 schema.change" ""
unknown "events_of: no such repo" "$d" "" "events_of '$GONE' T-1 x"
unknown "events_of: broken node" "$d" "" "events_of '$FX' T-1 x" broken
d="$(defs instrumentation-digest.test.sh field_of)"
unknown "field_of: not an event" "$d" "" "field_of '' digest"
d="$(defs report-cost.test.sh json_field)"
unknown "json_field: missing file" "$d" "" "json_field '$GONE' role"
unknown "json_field: broken node" "$d" "" "json_field '$LOG' role" broken
d="$(defs follow-up-policy-render.test.sh manifest_has)"
unknown "manifest_has: no manifest" "$d" "" "manifest_has '$GONE' x"
d="$(defs lib/wait-bounded.sh capture_children)"
unknown "capture_children: broken pgrep" "$d" "" "capture_children $$" broken
d="$(defs lib/wait-bounded.sh children_alive assert_children_dead)"
run "$d" "" "assert_children_dead label '#uncountable#1#'"; works "assert_children_dead: children not captured" FAIL

# Pids: "no" is often what a check expects, so a pid that was never read must
# give neither "no" nor an empty string that equals another empty one.
PIDS="$WORK/pids"; mkdir "$PIDS"
printf '4242\n' > "$PIDS/backend.pid"; : > "$PIDS/empty.pid"
d="$(defs start-servers-freshness.test.sh pid_of)"
answers "pid_of reads the recorded pid" "$d" "PIDS_DIR='$PIDS'" "pid_of backend" 4242
unknown "pid_of: missing pid file" "$d" "PIDS_DIR='$GONE'" "pid_of backend"
unknown "pid_of: no pid in the file" "$d" "PIDS_DIR='$PIDS'" "pid_of empty"
for who in start-servers-freshness.test.sh:alive stop-servers.test.sh:alive escalation-waiter-target.test.sh:ALIVE; do
  d="$(defs "${who%:*}" "${who##*:}")"; n="${who##*:}"
  answers "$who: a running pid" "$d" "" "$n $$" yes
  unknown "$who: empty pid" "$d" "" "$n ''"
  unknown "$who: not a pid" "$d" "" "$n '#uncountable#1#'"
done
d="$(defs start-servers-freshness.test.sh pid_of alive)"
run "$d" "PIDS_DIR='$GONE'" 'B1="$(pid_of backend)"; check same "$(pid_of backend)" "$B1"; check gone "$(alive "$B1")" no'
if [[ "$(records)" == "FAIL same "*"FAIL gone "* ]] && ! has_record PASS; then
  ok "unread pid satisfies neither 'same pid' nor 'old pid gone'"
else
  bad "unread pid satisfies neither 'same pid' nor 'old pid gone'" "$(records)"
fi

# Composite assertion helpers.
d="$(defs openspec-validate-cmd.test.sh markers_balanced)"
for pair in "$GONE:" "$WORK/file:broken"; do
  run "$d" "" "markers_balanced '${pair%:*}'; echo \$?" "${pair##*:}"
  if [ "$OUT" = 2 ]; then ok "markers_balanced: could not count is not a verdict (${pair##*/})"
  else bad "markers_balanced: could not count is not a verdict (${pair##*/})" "status [$OUT]"; fi
done
d="$(defs follow-up-policy.test.sh nothing_left)"
run "$d" "" "nothing_left label '$GONE' T-1"
if has_record FAIL && [[ "$(records)" != *"PASS label: no branch"* ]]; then ok "nothing_left: not a repository"
else bad "nothing_left: not a repository" "$(records)"; fi
d="$(defs rendered-scripts-drift.test.sh run_drift_check)"
run "$d" "render_tree() { :; }" "run_drift_check '$GONE' '$FX'; echo \$?"
if [[ "$OUT" == *"could not list"*1 ]]; then ok "run_drift_check: cannot list core"
else bad "run_drift_check: cannot list core" "[$OUT]"; fi

# --- negative checks over text that was never read ----------------------------
# follow-up-policy-render: the helper, then each real call site over a tree that
# is not there. An empty string and the token are both "not read".
d="$(defs follow-up-policy-render.test.sh hasnt)"
run "$d" "" "hasnt label 'some text' needle"; works "follow-up hasnt: absent needle" PASS
run "$d" "" "hasnt label 'a needle' needle"; works "follow-up hasnt: present needle" FAIL
for bad_input in "" "#uncountable#1#"; do
  run "$d" "" "hasnt label '$bad_input' needle"
  refuses "follow-up hasnt: unread input [$bad_input]" "label"
done

# A tree where only one of the three globbed harness directories has a file.
PARTIAL="$WORK/partial"
mkdir -p "$PARTIAL/.claude/agents"; echo text > "$PARTIAL/.claude/agents/a.md"
F_SRC="$SRC/follow-up-policy-render.test.sh"
# site <desc> <tree> <pattern that picks the line(s) out of the suite>
site() {
  local lines; lines="$(sed -nE "/$3/p" "$F_SRC")"
  if [ -z "$lines" ]; then bad "follow-up site: $1" "no line matches $3"; return; fi
  run "$d" "A='$2'; S='$2'; provider=github; label=0" "$lines"
  if has_record FAIL && ! has_record PASS; then ok "follow-up site: $1"
  else bad "follow-up site: $1" "records: [$(records)]"; fi
}
site "no save_issue in the hook matcher" "$GONE" '^ *hasnt .*no save_issue in the hook matcher'
site "no block token left (nothing to read)" "$GONE" '^ *hasnt .*no block token is left'
site "no block token left (a glob matches nothing)" "$PARTIAL" '^ *hasnt .*no block token is left'
site "matcher is unchanged" "$GONE" '^ *SETTINGS=|^ *hasnt .*matcher is unchanged'
site "the matcher is back" "$GONE" '^ *hasnt .*the matcher is back'
site "orchestrator no longer names the policy" "$GONE" '^ *hasnt .*no longer names the policy'

# standalone-triage-render: the extractor, the renderer, then the whole suite
# with a `node` that renders nothing, so every negative check has no input.
d="$(defs standalone-triage-render.test.sh extract_standalone_bullet)"
printf -- '- **`standalone`** here\n   more\n' > "$WORK/bullet.md"
answers "extract_standalone_bullet prints the bullet" "$d" "" "extract_standalone_bullet '$WORK/bullet.md'" \
  "$(printf -- '- **`standalone`** here\n   more')"
unknown "extract_standalone_bullet: missing file" "$d" "" "extract_standalone_bullet '$GONE'"
unknown "extract_standalone_bullet: no such bullet" "$d" "" "extract_standalone_bullet '$WORK/file'"
d="$(defs standalone-triage-render.test.sh extract_standalone_bullet render_with_label)"
unknown "render_with_label: sync fails" "$d" "ROOT='$GONE'" "render_with_label linear ''" broken

for status in 0 1; do
  STUB="$WORK/node$status"; mkdir -p "$STUB"
  printf '#!/bin/sh\nexit %s\n' "$status" > "$STUB/node"; chmod +x "$STUB/node"
  suite="$(PATH="$STUB:$PATH" bash "$SRC/standalone-triage-render.test.sh" 2>&1)"
  for label in "label: linear with no followUpLabel emits no label instruction" \
               "label: linear with no followUpLabel emits no relation instruction" \
               "label: local with no followUpLabel emits no label instruction" \
               "local: does not name the unexecutable Linear MCP call" \
               "github: names no Linear MCP tool" \
               "local: standalone bullet renders"; do
    if [[ "$suite" == *"FAIL $label"* && "$suite" != *"ok   $label"* ]]; then
      ok "standalone, node exits $status: '$label' fails"
    else
      bad "standalone, node exits $status: '$label' fails" "it did not"
    fi
  done
done

# --- the guard: helpers delegate, and no new one-line counter appears ---------
# Composite helpers are listed with the simple ones: none may search by hand.
GUARDED="
agent-merge-permission-render.test.sh:count_substr check-agent-merge-permission.test.sh:lacks_sync
check-gate-verdicts.test.sh:count_lines check-merge-readiness.test.sh:merge_calls
cleanup.test.sh:branch_in cleanup.test.sh:repo_state emit-event.test.sh:log_lines emit-event.test.sh:nw
escalation-kill-window.test.sh:anchor escalation-kill-window.test.sh:count escalation-kill-window.test.sh:ids_of
escalation-kill-window.test.sh:tally escalation-kill-window.test.sh:valid_lines
escalation-waiter-target.test.sh:COUNT_KIND follow-up-policy-render.test.sh:manifest_has
follow-up-policy.test.sh:nothing_left harness-identity.test.sh:harness_of harness-identity.test.sh:has_str
instrumentation-digest.test.sh:events_of instrumentation-digest.test.sh:field_of
lib/wait-bounded.sh:assert_children_dead lib/wait-bounded.sh:capture_children lib/wait-bounded.sh:poll_count
merge-pr.test.sh:all_calls merge-pr.test.sh:merge_calls merge-pr.test.sh:unaudited_refused
now-ms.test.sh:node_calls openspec-validate-cmd.test.sh:markers_balanced persist-evidence.test.sh:redact_case
prior-reports.test.sh:expect_fail rendered-scripts-drift.test.sh:run_drift_check report-cost.test.sh:event_count
report-cost.test.sh:json_field resolve-review-base.test.sh:is_sha start-servers-freshness.test.sh:errs
start-servers-freshness.test.sh:pid_of start-servers-freshness.test.sh:alive stop-servers.test.sh:alive
escalation-waiter-target.test.sh:ALIVE
standalone-triage-render.test.sh:extract_standalone_bullet standalone-triage-render.test.sh:render_with_label
start-servers-freshness.test.sh:reused ticket-pattern.test.sh:extract watch-smoke.test.sh:esc_count
"
DIRECT='(^|[^A-Za-z0-9_-])(grep|cat|wc|find)([[:space:]]|$)|2>[[:space:]]*/dev/null'
offenders=""
for entry in $GUARDED $(for path in "$SRC"/*.test.sh; do
    f="${path##*/}"; [ "$f" = assert-helpers.test.sh ] && continue
    sed -nE "s/^[[:space:]]*(has|hasnt|lacks|lacks_in)[[:space:]]*\(\).*/$f:\1/p" "$path"
  done); do
  body="$(def "${entry%:*}" "${entry##*:}" | sed -E 's/(^|[[:space:]])#.*$//')"
  if [ -z "$body" ]; then offenders="$offenders $entry(missing)"
  elif [[ "$body" =~ $DIRECT ]]; then offenders="$offenders $entry"
  fi
done
if [ -z "$offenders" ]; then ok "no assertion or counting helper searches or discards stderr itself"
else bad "no assertion or counting helper searches or discards stderr itself" "$offenders"; fi

# Exempt: a wait predicate, where a failed probe reads as "not yet" and ends in
# wait_until's timeout failure, never in a pass.
EXEMPT=" lib/wait-bounded.sh:_log_has "
offenders=""
for path in "$SRC"/*.test.sh "$SRC"/lib/*.sh; do
  f="${path#"$SRC"/}"
  case "$f" in assert-helpers.test.sh|lib/assert.sh) continue ;; esac
  while read -r name; do
    [ -n "$name" ] || continue
    case "$EXEMPT" in *" $f:$name "*) continue ;; esac
    offenders="$offenders $f:$name"
  done <<<"$(sed -nE '/^[[:space:]]*[A-Za-z_][A-Za-z0-9_]*[[:space:]]*\(\)[[:space:]]*\{.*\}/{
      /(^|[^A-Za-z0-9_])(wc[[:space:]]|grep[[:space:]]+-[A-Za-z]*c)/s/^[[:space:]]*([A-Za-z_][A-Za-z0-9_]*).*/\1/p
    }' "$path")"
done
if [ -z "$offenders" ]; then ok "no one-line function outside the library counts with wc or grep -c"
else bad "no one-line function outside the library counts with wc or grep -c" "$offenders"; fi

echo "  $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
