# shellcheck shell=bash
# CON-323: the scratch world of the PR-stack suites (stack.test.sh and
# merge-stack.test.sh). `gh` is lib/stack-gh-stub.js on PATH; git is real, in
# scratch repositories under a scratch TMPDIR. Nothing here reaches GitHub, and
# HOME is a scratch directory so no real user settings are read.
#
# CONCERTINO_TEST_SCRIPTS_DIR (optional) points at another copy of
# core/scripts, which is how mutation runs test a damaged copy.

export NO_COLOR=1
unset FORCE_COLOR GH_REPO GH_HOST CLAUDE_CONFIG_DIR CONCERTINO_PROVIDER
export HOME="$(mktemp -d)"
export CLAUDECODE=1
export CONCERTINO_CI_WAIT_TIMEOUT_SEC=0
export CONCERTINO_CI_POLL_INTERVAL_SEC=1
export CONCERTINO_CI_REGISTER_TIMEOUT_SEC=0
export CONCERTINO_FETCH_RETRY_SEC=0
export CONCERTINO_STACK_LINK_DELAY_SEC=0
export CONCERTINO_STACK_POLL_SEC=0
export CONCERTINO_STACK_MERGE_MIN_WAIT_SEC=1
export CONCERTINO_MERGE_STATE_WAIT_SEC=0
export CONCERTINO_MERGE_RECHECK_TIMEOUT_SEC=0
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t.test GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t.test

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
SCRIPTS="${CONCERTINO_TEST_SCRIPTS_DIR:-$ROOT/core/scripts}"
. "$ROOT/test/scripts/lib/assert.sh" || exit 1
. "$ROOT/core/scripts/lib/now-ms.sh" || exit 1

PASS=0; FAIL=0
ok()    { PASS=$((PASS+1)); echo "  ok   $1"; }
bad()   { FAIL=$((FAIL+1)); echo "  FAIL $1"; echo "       $2"; }
check() { if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected [$3] got [$2]"; fi; }
has()   { assert_str_has "$1" "$2" "$3"; }
lacks() { assert_str_lacks "$1" "$2" "$3"; }

STUB_BIN="$(mktemp -d)"
printf '#!/usr/bin/env bash\nexec node %q "$@"\n' "$ROOT/test/scripts/lib/stack-gh-stub.js" > "$STUB_BIN/gh"
chmod +x "$STUB_BIN/gh"
export PATH="$STUB_BIN:$PATH"

# A copy of the scripts as a render, once; each world copies it.
RENDER="$(mktemp -d)"
cp -R "$SCRIPTS/." "$RENDER/"
printf '{"rendered":[]}\n' > "$RENDER/.instrumentation-manifest.json"
cat > "$RENDER/speeds.json" <<'JSON'
{ "budgets": { "executionCycles": 3, "skepticDesignRounds": 3, "skepticFinalRounds": 2, "debugAttempts": 2 },
  "speeds": { "default": { "budgets": {}, "roleTiers": { "orchestrator": "standard", "executor": "standard", "evaluator": "standard", "skeptic": "standard", "auditor": "standard" } } },
  "modelTiers": { "claude-code": { "cheap": "haiku", "standard": "sonnet", "capable": "opus" } },
  "models": { "claude-code": {} } }
JSON

RULES='"Bash(gh pr merge:*)","Task(concertino-auditor)","Bash(scripts/concertino/merge-pr.sh:*)","Bash(scripts/concertino/merge-stack.sh:*)"'

# mk_world: ORIGIN, SEED (a second clone that moves main), MAIN (the main
# checkout, with the scripts in scripts/concertino), GHD (the stub's state).
mk_world() {
  W="$(mktemp -d)"
  ORIGIN="$W/origin.git"; git init -q --bare -b main "$ORIGIN"
  SEED="$W/seed"; git init -q -b main "$SEED"
  printf 'l1\nl2\nl3\nl4\nl5\nl6\nl7\nl8\nl9\n' > "$SEED/shared.txt"
  git -C "$SEED" add shared.txt
  git -C "$SEED" commit -q -m "main: init"
  git -C "$SEED" remote add origin "$ORIGIN"; git -C "$SEED" push -q origin main
  MAIN="$W/main"; git clone -q "$ORIGIN" "$MAIN" 2>/dev/null
  printf '.concertino/\n.claude/\n/scripts/\n/lib\nconcertino.config.json\n' >> "$MAIN/.git/info/exclude"
  mkdir -p "$MAIN/scripts" "$MAIN/.claude" "$MAIN/.concertino/runs"
  cp -R "$RENDER" "$MAIN/scripts/concertino"
  ln -s "$ROOT/lib" "$MAIN/lib"
  RUNS="$MAIN/.concertino/runs"
  S="$MAIN/scripts/concertino"
  config '{"enabled":true,"stacks":true}'
  printf '{"permissions":{"allow":[%s]}}' "$RULES" > "$MAIN/.claude/settings.json"
  GHD="$W/gh"; mkdir -p "$GHD"
  export GH_MOCK_DIR="$GHD" GH_MOCK_ORIGIN="$ORIGIN"
}

# config <agentMerge JSON> [ci JSON]
config() {
  printf '{"specProvider":{"kind":"openspec"},"agentMerge":%s,"ci":%s}' "$1" "${2:-{\}}" > "$MAIN/concertino.config.json"
}

wt_of() { printf '%s' "$MAIN/.concertino/worktrees/$1"; }
branch_of() { printf 'feature/work/%s' "$1"; }

# emit <id> <json body without braces>: one raw event line
emit() { mkdir -p "$RUNS/$1"; printf '{"t":%s,%s}\n' "$(now_ms)" "$2" >> "$RUNS/$1/events.jsonl"; }

# owner <id> <option> [head]: the owner's verified form answer (CON-339), about
# the run's worktree HEAD unless told otherwise. HOME is a scratch directory.
OWNER_ANSWER="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../support" && pwd)/verified-answer.js"
owner() { node "$OWNER_ANSWER" "$MAIN" "$1" "$2" "$2,halt" "${3:-}"; }

# verdict <id> <role> <gate or ""> <verdict> <head> <report>
verdict() {
  local gate=""
  [ -n "$3" ] && gate=",\"gate\":\"$3\""
  emit "$1" "\"kind\":\"verdict\",\"role\":\"$2\"$gate,\"verdict\":\"$4\",\"head_sha\":\"$5\",\"ref\":\"$6\",\"clean\":true"
}

# mk_member <T> <file> <content> [no-eval|no-design]: a ticket's run, with its
# design CONFIRM and evaluator PASS at its head.
mk_member() {
  local t="$1" file="$2" content="$3" skip="${4:-}" wt rep head
  wt="$(wt_of "$t")"
  git -C "$MAIN" worktree add -q -b "$(branch_of "$t")" "$wt" origin/main 2>/dev/null
  mkdir -p "$wt/$(dirname "$file")" "$wt/openspec/changes/archive/x-$t"
  printf '%s\n' "$content" > "$wt/$file"
  echo "ticket $t" > "$wt/openspec/changes/archive/x-$t/ticket.md"
  git -C "$wt" add -A
  git -C "$wt" commit -q -m "$t: work" -m "Co-Authored-By: Helper <h@h.test>" --author="Author $t <a@a.test>"
  head="$(git -C "$wt" rev-parse HEAD)"
  rep="$RUNS/$t/evidence"; mkdir -p "$rep"
  echo design > "$rep/skeptic-design-1.md"; echo evaluation > "$rep/evaluation-1.md"
  emit "$t" "\"kind\":\"run.start\",\"ticket\":\"$t\",\"branch\":\"$(branch_of "$t")\",\"worktree\":\"$wt\",\"harness\":\"claude-code\""
  [ "$skip" = no-design ] || verdict "$t" skeptic design CONFIRM "$head" "$rep/skeptic-design-1.md"
  [ "$skip" = no-eval ] || verdict "$t" evaluator "" PASS "$head" "$rep/evaluation-1.md"
}

# fix_member <T> <file> <content> [pass]: one more commit on the member
fix_member() {
  local wt head; wt="$(wt_of "$1")"
  printf '%s\n' "$3" > "$wt/$2"
  git -C "$wt" add -A; git -C "$wt" commit -q -m "$1: fix"
  head="$(git -C "$wt" rev-parse HEAD)"
  [ "${4:-}" = pass ] && verdict "$1" evaluator "" PASS "$head" "$RUNS/$1/evidence/evaluation-1.md"
  return 0
}

# run <cwd> <command...>: sets OUT, ERR (text), RC
run() {
  local cwd="$1" errf; shift
  errf="$(mktemp)"
  OUT="$(cd "$cwd" && "$@" 2>"$errf")"
  RC=$?
  ERR="$(cat "$errf")"
  rm -f "$errf"
}
stack() { run "$MAIN" "$S/stack.sh" "$@"; }
offer() { # <T> [true|false]
  printf 'Body of %s\n' "$1" > "$W/body-$1.md"
  stack offer "$1" "${2:-true}" "$1: the change" "$W/body-$1.md"
}
swt() { printf '%s' "$MAIN/.concertino/worktrees/stack/$1/work"; }
ready() { run "$(swt "$1")" "$S/check-stack-readiness.sh" "$@"; }
record_of() { ls "$RUNS/$1"/attempt-*.json | sort -V | tail -n 1; }
rec() { jq -r "$2" "$(record_of "$1")"; }
heads() { rec "$1" '[.members[].commit] | join(",")'; }
merge() { run "$(swt "$1")" "$S/merge-stack.sh" "$1" "${2:-$(heads "$1")}"; }

# reviews <STACK> [ticket...]: the stack's evaluator PASS and final CONFIRM at
# its head, each report with a section per ticket (default: every member).
reviews() {
  local id="$1" t n head rev f
  shift
  [ "$#" -gt 0 ] || set -- $(rec "$id" '.members[].ticket')
  head="$(git -C "$(swt "$id")" rev-parse HEAD)"
  rev="$RUNS/$id/review"
  for f in evaluation skeptic-final; do
    n="$("$S/next-report-number.sh" "$rev" "$f" | sed -n 's/.*path=//p')"
    { echo "# report"; for t in "$@"; do printf '\n### Ticket %s\n\nmet\n' "$t"; done; } > "$n"
    case "$f" in
      evaluation) verdict "$id" evaluator "" PASS "$head" "$n" ;;
      *) verdict "$id" skeptic final CONFIRM "$head" "$n" ;;
    esac
  done
}

# Two offered members, built, reviewed and opened: STACK-1.
ready_world() {
  mk_world
  mk_member CON-1 one.txt "one"; mk_member CON-2 two.txt "two"
  offer CON-1; offer CON-2
  stack build CON-1 CON-2
  reviews STACK-1
  stack open STACK-1
  [ "$RC" = 0 ] || echo "  (ready_world: open failed: $ERR)"
}

# another change lands on main; OTHER is its commit
move_base() {
  local f="other-$RANDOM.txt"
  git -C "$SEED" pull -q origin main 2>/dev/null
  echo other > "$SEED/$f"; git -C "$SEED" add "$f"
  git -C "$SEED" commit -q -m "main: other pr landed"
  git -C "$SEED" push -q origin main
  OTHER="$(git -C "$SEED" rev-parse HEAD)"
}
origin_main() { git --git-dir="$ORIGIN" rev-parse refs/heads/main; }
origin_ref() { git --git-dir="$ORIGIN" rev-parse --verify --quiet "refs/heads/$1" || echo absent; }

calls() { al_or_absent "$GHD" "$GHD/calls.log" 0 al_grep_count "$GHD/calls.log" -e "${1:-.}"; }
merge_calls() { calls '^api -X PUT .*merge-async'; }
pr_creates() { calls '^pr create'; }
events_of() { al_grep_count "$RUNS/$1/events.jsonl" -e "\"kind\":\"$2\""; }
# gh_state <jq filter>: change what "GitHub" holds
gh_state() { jq "$@" "$GHD/state.json" > "$GHD/state.json.new" && mv "$GHD/state.json.new" "$GHD/state.json"; }
# a human merges from the web page, up to PR <n>
web_merge() {
  local out uuid sha
  sha="$(jq -r --arg n "$1" '.prs[$n].headRefName' "$GHD/state.json")"
  sha="$(origin_ref "$sha")"
  out="$(printf '{"merge_method":"squash","merge_action":"direct_merge","sha":"%s"}' "$sha" | gh api -X PUT "repos/{owner}/{repo}/pulls/$1/merge-async" --input -)"
  uuid="$(printf '%s' "$out" | jq -r '.details.uuid')"
  gh api "repos/{owner}/{repo}/pulls/$1/merge-async/$uuid" >/dev/null
}
hook() { printf '%s|%s|%s\n' "$1" "$2" "$3" >> "$GHD/hooks.txt"; }
done_world() { rm -rf "$W"; }
