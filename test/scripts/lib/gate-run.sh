#!/usr/bin/env bash
# Shared fixture for tests that need a recorded run: a scratch main checkout
# with a bare origin, a linked worktree on a branch, and the run's event log
# with verdicts that point at real report files. Source it after tmp-scratch.sh.
#
#   gv_repo                      -> prints a new main checkout (config, origin, one commit on main)
#   gv_worktree  <repo> <branch> -> prints a linked worktree with one code commit, pushed
#   gv_start     <repo> <ticket> <branch> <worktree>   appends a run.start
#   gv_report    <repo> <ticket> <name>                writes a report, prints its path
#   gv_verdict   <repo> <ticket> <role> <gate> <verdict> <sha> [ref]
#                  ref: a path, "auto" (default, a fresh report), or "none" (no ref field)
#   gv_answer    <repo> <ticket> <answer>              appends an escalation.answered
#                  (a log line only: since CON-339 it clears no gate)
#   gv_answer_sub <repo> <ticket> <json array>        a multi-part escalation.answered
#   gv_verified  <repo> <ticket> <option> [head]       the owner's verified form answer:
#                  a raise, its registration, record and transcript (in a
#                  temporary CLAUDE_CONFIG_DIR). head: what it was about
#                  (default: the run's worktree HEAD)
#   gv_full_run  <repo> <ticket> <branch> <worktree>   run.start plus the three verdicts at HEAD
#   gv_log       <repo> <ticket>                       prints the log path

CLAUDE_CONFIG_DIR="$(mktemp -d)"
export CLAUDE_CONFIG_DIR
GV_SUPPORT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../support" && pwd)"

gv_verified() { # <repo> <ticket> <option> [head]
  node "$GV_SUPPORT/verified-answer.js" "$1" "$2" "$3" "$3,halt" "${4:-}"
}

gv_log() { printf '%s/.concertino/runs/%s/events.jsonl' "$1" "$2"; }

gv_append() { # <repo> <ticket> <json>
  mkdir -p "$1/.concertino/runs/$2"
  printf '%s\n' "$3" >> "$(gv_log "$1" "$2")"
}

gv_repo() {
  local s
  s="$(mktemp -d)"
  git init -q --bare -b main "$s/origin.git"
  git init -q -b main "$s/main"
  git -C "$s/main" -c user.email=t@t.test -c user.name=t commit -q --allow-empty -m init
  git -C "$s/main" remote add origin "$s/origin.git"
  git -C "$s/main" push -q origin main
  printf '{"specProvider":{"kind":"openspec"}}\n' > "$s/main/concertino.config.json"
  printf '%s' "$s/main"
}

gv_worktree() { # <repo> <branch>
  local repo="$1" branch="$2" wt
  wt="$(mktemp -d)/wt"
  git -C "$repo" worktree add -q -b "$branch" "$wt" main
  mkdir -p "$wt/src"
  echo code > "$wt/src/a.txt"
  git -C "$wt" add src/a.txt
  git -C "$wt" -c user.email=t@t.test -c user.name=t commit -q -m "code"
  git -C "$wt" push -q origin "$branch"
  printf '%s' "$wt"
}

gv_start() { # <repo> <ticket> <branch> <worktree>
  gv_append "$1" "$2" "$(jq -nc --arg t "$2" --arg b "$3" --arg w "$4" \
    '{t:1,kind:"run.start",ticket:$t,role:"script",branch:$b,worktree:$w}')"
}

gv_report() { # <repo> <ticket> <name>
  local p="$1/.concertino/runs/$2/evidence/openspec/changes/x/$3"
  mkdir -p "$(dirname "$p")"
  printf 'report %s\n' "$3" > "$p"
  printf '%s' "$p"
}

GV_SEQ=0
gv_verdict() { # <repo> <ticket> <role> <gate> <verdict> <sha> [ref] [clean]
  # clean (CON-352): true (default), false, or none (no record, as an old emitter).
  local repo="$1" ticket="$2" role="$3" gate="$4" verdict="$5" sha="$6" ref="${7:-auto}" clean="${8:-true}"
  GV_SEQ=$((GV_SEQ + 1))
  [ "$ref" = auto ] && ref="$(gv_report "$repo" "$ticket" "$role-$gate-$GV_SEQ.md")"
  [ "$ref" = none ] && ref=""
  gv_append "$repo" "$ticket" "$(jq -nc --arg t "$ticket" --arg r "$role" --arg g "$gate" \
    --arg v "$verdict" --arg s "$sha" --arg f "$ref" --arg c "$clean" --argjson n "$GV_SEQ" \
    '{t:(10+$n),kind:"verdict",ticket:$t,role:$r,verdict:$v,head_sha:$s}
     + (if $c == "none" then {} elif $c == "false" then {clean:false,dirty:"src/a.txt"} else {clean:true} end)
     + (if $g == "" then {} else {gate:$g} end)
     + (if $f == "" then {} else {ref:$f} end)')"
}

gv_answer() { # <repo> <ticket> <answer>
  GV_SEQ=$((GV_SEQ + 1))
  gv_append "$1" "$2" "$(jq -nc --arg t "$2" --arg a "$3" --argjson n "$GV_SEQ" \
    '{t:(10+$n),kind:"escalation.answered",ticket:$t,role:"script",answer:$a}')"
}

# gv_answer_sub <repo> <ticket> <sub_answers>: a multi-part answer, stored as
# emit-event.sh stores it (the JSON array written out as a string); pass a raw JSON
# array as 4th argument "array" to store it as a real array instead.
gv_answer_sub() {
  GV_SEQ=$((GV_SEQ + 1))
  local how="${4:-string}" arg=--arg
  [ "$how" = array ] && arg=--argjson
  gv_append "$1" "$2" "$(jq -nc --arg t "$2" $arg a "$3" --argjson n "$GV_SEQ" \
    '{t:(10+$n),kind:"escalation.answered",ticket:$t,role:"script",sub_answers:$a,answer_source:"human"}')"
}

gv_full_run() { # <repo> <ticket> <branch> <worktree>
  local head
  head="$(git -C "$4" rev-parse HEAD)"
  gv_start "$1" "$2" "$3" "$4"
  gv_verdict "$1" "$2" skeptic design CONFIRM "$head"
  gv_verdict "$1" "$2" evaluator "" PASS "$head"
  gv_verdict "$1" "$2" skeptic final CONFIRM "$head"
}
