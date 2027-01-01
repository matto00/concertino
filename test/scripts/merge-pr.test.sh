#!/usr/bin/env bash
# Shell tests for core/scripts/merge-pr.sh (CON-236, CON-231): the auditor's
# last step, which runs every readiness check, checks once more that the head
# contains the current base, and merges pinned to the audited head.
#
# `gh` is a stub on PATH that logs every call to $GH_MOCK_DIR/calls.log. It can
# run a hook before a chosen call (to move the base at that moment), and its
# `pr merge` performs a true squash, merge or rebase into a scratch origin.
# Git is real, in scratch repos under a scratch TMPDIR. Nothing here reaches
# GitHub, and HOME is a scratch directory so no real user settings are read.
#
# Every refusal asserts ZERO `pr merge` calls in the log, and has a control:
# the same world with the one condition fixed does merge.
#
# CONCERTINO_TEST_SCRIPTS_DIR (optional) points at another copy of
# core/scripts, which is how mutation runs test a damaged copy.
set -uo pipefail

. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"
trap con181_cleanup_scratch EXIT

export NO_COLOR=1
unset FORCE_COLOR GH_REPO GH_HOST CLAUDE_CONFIG_DIR
export HOME="$(mktemp -d)"
# CI has no CLAUDECODE and this machine does: every case sets it explicitly.
export CLAUDECODE=1
export CONCERTINO_CI_WAIT_TIMEOUT_SEC=0
export CONCERTINO_CI_POLL_INTERVAL_SEC=1
export CONCERTINO_CI_REGISTER_TIMEOUT_SEC=0
export CONCERTINO_MERGE_RECHECK_TIMEOUT_SEC=0
export CONCERTINO_MERGE_RECHECK_INTERVAL_SEC=1
export CONCERTINO_FETCH_RETRY_SEC=0
export CONCERTINO_MERGE_STATE_WAIT_SEC=0
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t.test GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t.test

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SCRIPTS="${CONCERTINO_TEST_SCRIPTS_DIR:-$ROOT/core/scripts}"
MP="$SCRIPTS/merge-pr.sh"
REAL_GIT="$(command -v git)"
PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); echo "  ok   $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  FAIL $1"; echo "       $2"; }
check(){ if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected [$3] got [$2]"; fi; }
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/assert.sh" || exit 1
has()  { assert_has "$@"; }
lacks(){ assert_lacks "$@"; }

echo "merge-pr.sh (CON-236 base containment and one merge script)"

T=TEST-1
BRANCH=feature

# --- the gh stub -------------------------------------------------------------
MOCKBIN="$(mktemp -d)"
cat > "$MOCKBIN/gh" <<'EOF'
#!/usr/bin/env bash
# CON-321: real gh 2.108+ writes this note to stderr on every `pr view`, even
# on success. Mirror it, so every case below proves stderr never reaches the
# JSON the scripts parse.
if [ "$1" = "pr" ] && [ "$2" = "view" ]; then
  echo "hint: if you need to wait for this pull request to be reviewed, merged, or closed before continuing, use this instead of polling:" >&2
  echo "    gh event listen --resource https://github.com/o/r/pull/1 --event com.github.pull_request.state.changed.v1" >&2
fi
# Stub gh. State lives in $GH_MOCK_DIR; the scratch "GitHub" is $GH_MOCK_ORIGIN.
D="$GH_MOCK_DIR"
echo "$*" >> "$D/calls.log"
echo "GH_REPO=${GH_REPO:-} GH_HOST=${GH_HOST:-}" >> "$D/env.log"
n="$(grep -cxF -- "$*" "$D/calls.log")"
# hooks.txt lines: <exact args>|<nth occurrence>|<script run before answering>
if [ -f "$D/hooks.txt" ]; then
  while IFS='|' read -r pat nth script; do
    if [ "$pat" = "$*" ] && [ "$n" = "$nth" ]; then bash "$script" >/dev/null 2>&1; fi
  done < "$D/hooks.txt"
fi
if [ "${1:-}" = "pr" ] && [ "${2:-}" = "view" ]; then
  if [ -f "$D/fail-view" ]; then echo "gh: $(cat "$D/fail-view")" >&2; exit 1; fi
  # state-reads: one line per read of the state after the merge command
  # (REAL, OPEN, CLOSED or FAIL); the last line repeats
  if [ -f "$D/state-reads" ] && [ "$*" = "pr view 7 --json state,mergeCommit,headRefOid" ]; then
    total="$(wc -l < "$D/state-reads" | tr -d ' ')"; k="$n"; [ "$k" -gt "$total" ] && k="$total"
    case "$(sed -n "${k}p" "$D/state-reads")" in
      FAIL)   echo "gh: state read failed" >&2; exit 1 ;;
      OPEN)   jq '.state = "OPEN" | .mergeCommit = null' "$D/pr.json"; exit 0 ;;
      CLOSED) jq '.state = "CLOSED" | .mergeCommit = null' "$D/pr.json"; exit 0 ;;
    esac
  fi
  if [ -f "$D/hide-merge-commit" ]; then jq '.mergeCommit = null' "$D/pr.json"; else cat "$D/pr.json"; fi
  exit 0
fi
if [ "${1:-}" = "pr" ] && [ "${2:-}" = "merge" ]; then
  method=""; match=""
  for ((i = 1; i <= $#; i++)); do
    a="${!i}"
    case "$a" in
      --squash|--merge|--rebase) method="${a#--}" ;;
      --match-head-commit) j=$((i + 1)); match="${!j}" ;;
    esac
  done
  if [ -f "$D/merge-fail" ]; then echo "gh: $(cat "$D/merge-fail")" >&2; exit 1; fi
  if [ -f "$D/queue" ]; then exit 0; fi
  branch="$(jq -r .headRefName "$D/pr.json")"
  tip="$(git --git-dir="$GH_MOCK_ORIGIN" rev-parse "refs/heads/$branch")"
  if [ -n "$match" ] && [ "$match" != "$tip" ]; then
    echo "gh: Head branch was modified. Review and try the merge again." >&2
    exit 1
  fi
  W="$(mktemp -d)"
  git clone -q "$GH_MOCK_ORIGIN" "$W" 2>/dev/null
  cd "$W" || exit 1
  git checkout -q main
  case "$method" in
    squash) git merge -q --squash "origin/$branch" >/dev/null 2>&1 && git commit -q -m "squash of the PR" ;;
    merge)  git merge -q --no-ff "origin/$branch" -m "merge of the PR" >/dev/null 2>&1 ;;
    rebase) git checkout -q -b replay "origin/$branch" && git rebase -q origin/main >/dev/null 2>&1 \
              && git checkout -q main && git merge -q --ff-only replay >/dev/null 2>&1 ;;
    *) echo "gh: no method" >&2; exit 1 ;;
  esac
  if [ $? -ne 0 ]; then echo "gh: merge conflict in the stub" >&2; exit 1; fi
  git push -q origin main
  landed="$(git rev-parse HEAD)"
  jq --arg c "$landed" '.state = "MERGED" | .mergeCommit = {oid: $c}' "$D/pr.json" > "$D/pr.json.new" && mv "$D/pr.json.new" "$D/pr.json"
  # gh failing after the merge went through
  if [ -f "$D/exit-after-merge" ]; then echo "gh: network error after merging" >&2; exit 1; fi
  exit 0
fi
echo "stub gh: unhandled: $*" >&2
exit 1
EOF
chmod +x "$MOCKBIN/gh"

# A git wrapper, used only by the cases that need it: fails or intercepts the
# Nth fetch of the explicit base refspec (the containment check's own fetch).
GITWRAP="$(mktemp -d)"
cat > "$GITWRAP/git" <<EOF
#!/usr/bin/env bash
REAL="$REAL_GIT"
case "\$*" in
  *"+refs/heads/main:refs/remotes/origin/main"*)
    f="\$GH_MOCK_DIR/fetchcount"; n=0; [ -f "\$f" ] && n="\$(cat "\$f")"; n=\$((n+1)); echo "\$n" > "\$f"
    if [ -f "\$GH_MOCK_DIR/fetch-fail" ] && grep -qx "\$n" "\$GH_MOCK_DIR/fetch-fail"; then
      echo "fatal: cannot lock ref 'refs/remotes/origin/main': stub" >&2; exit 1
    fi
    if [ -f "\$GH_MOCK_DIR/fetch-hook" ] && [ "\$(cat "\$GH_MOCK_DIR/fetch-hook-at")" = "\$n" ]; then bash "\$GH_MOCK_DIR/fetch-hook"; fi
    ;;
  *"merge-base --is-ancestor"*)
    # a git error (not "no": exit 128) on the ancestry test
    if [ -f "\$GH_MOCK_DIR/ancestor-fail" ]; then echo "fatal: stub: ancestry unreadable" >&2; exit 128; fi
    ;;
esac
exec "\$REAL" "\$@"
EOF
chmod +x "$GITWRAP/git"

# --- one world: a scratch GitHub, a main checkout, a run's worktree ------------
# mk_world <method> [harness]
# Sets W ORIGIN SEED MAIN WT GHD HS. The PR is open, green, mergeable.
mk_world() {
  local method="${1:-squash}" harness="${2-claude-code}"
  W="$(mktemp -d)"
  ORIGIN="$W/origin.git"; git init -q --bare -b main "$ORIGIN"
  SEED="$W/seed"; git init -q -b main "$SEED"
  printf 'l1\nl2\nl3\nl4\nl5\n' > "$SEED/shared.txt"; git -C "$SEED" add shared.txt
  git -C "$SEED" commit -q -m "main: init"
  git -C "$SEED" remote add origin "$ORIGIN"; git -C "$SEED" push -q origin main
  MAIN="$W/main"; git clone -q "$ORIGIN" "$MAIN"
  WT="$W/wt"; git -C "$MAIN" worktree add -q -b "$BRANCH" "$WT" 2>/dev/null
  echo "feature one" > "$WT/feature.txt"; git -C "$WT" add feature.txt
  git -C "$WT" commit -q -m "feature: own work one"
  git -C "$WT" push -q origin "$BRANCH"
  HS="$(git -C "$WT" rev-parse HEAD)"
  mkdir -p "$MAIN/.claude" "$MAIN/.concertino/runs/$T"
  printf '{"specProvider":{"kind":"openspec"},"agentMerge":{"enabled":true,"mergeMethod":"%s"}}' "$method" > "$MAIN/concertino.config.json"
  printf '%s' '{"permissions":{"allow":["Bash(gh pr merge:*)","Task(concertino-auditor)","Bash(scripts/concertino/merge-pr.sh:*)"]}}' > "$MAIN/.claude/settings.json"
  write_events "$HS" "$harness"
  GHD="$W/gh"; mkdir -p "$GHD"
  export GH_MOCK_DIR="$GHD" GH_MOCK_ORIGIN="$ORIGIN"
  write_pr "$HS"
}

# the run record and the three gates' verdicts, reviewed at head $1, each with
# a report in the run's record (CON-185)
write_events() {
  local head="$1" harness="${2-claude-code}" hfield="" rep="$MAIN/.concertino/runs/$T/evidence/openspec/changes/x"
  [ -n "$harness" ] && hfield=",\"harness\":\"${harness}\""
  mkdir -p "$rep"
  echo design > "$rep/skeptic-design-1.md"; echo evaluation > "$rep/evaluation-1.md"; echo final > "$rep/skeptic-final-1.md"
  {
    printf '{"t":1,"kind":"run.start","ticket":"%s","branch":"%s","worktree":"%s"%s}\n' "$T" "$BRANCH" "$WT" "$hfield"
    printf '{"t":2,"kind":"verdict","role":"skeptic","gate":"design","verdict":"CONFIRM","head_sha":"%s","ref":"%s","clean":true}\n' "$head" "$rep/skeptic-design-1.md"
    printf '{"t":3,"kind":"verdict","role":"evaluator","verdict":"PASS","head_sha":"%s","ref":"%s","clean":true}\n' "$head" "$rep/evaluation-1.md"
    printf '{"t":4,"kind":"verdict","role":"skeptic","gate":"final","verdict":"CONFIRM","head_sha":"%s","ref":"%s","clean":true}\n' "$head" "$rep/skeptic-final-1.md"
  } > "$MAIN/.concertino/runs/$T/events.jsonl"
}

# the PR as GitHub reports it, with its head at $1
write_pr() {
  printf '{"number":7,"state":"OPEN","headRefOid":"%s","headRefName":"%s","baseRefName":"main","isCrossRepository":false,"isDraft":false,"mergeable":"MERGEABLE","mergeStateStatus":"CLEAN","reviewDecision":null,"mergeCommit":null,"statusCheckRollup":[{"name":"build","conclusion":"SUCCESS"}]}' "$1" "$BRANCH" > "$GHD/pr.json"
}
pr_set() { jq "$1" "$GHD/pr.json" > "$GHD/pr.json.new" && mv "$GHD/pr.json.new" "$GHD/pr.json"; }

# another change lands on main
move_base() {
  local f="other-$RANDOM.txt"
  echo "other" > "$SEED/$f"; git -C "$SEED" add "$f"
  git -C "$SEED" commit -q -m "main: other pr landed"
  git -C "$SEED" push -q origin main
  OTHER="$(git -C "$SEED" rev-parse HEAD)"
}
# a hook script that does move_base, leaving a marker so a test can tell it ran
mk_move_hook() {
  cat > "$W/hook-move.sh" <<EOF
#!/usr/bin/env bash
echo "other" > "$SEED/hooked-\$RANDOM.txt"
git -C "$SEED" add -A >/dev/null
git -C "$SEED" commit -q -m "main: other pr landed (during the run)"
git -C "$SEED" push -q origin main
git -C "$SEED" rev-parse HEAD > "$W/hook-fired"
EOF
}
hook_on() { printf '%s|%s|%s\n' "$1" "$2" "$3" >> "$GHD/hooks.txt"; }

run_mp() {
  ERR="$(mktemp)"
  OUT="$(cd "${MP_CWD:-$WT}" && PATH="${EXTRA_PATH:+$EXTRA_PATH:}$MOCKBIN:$PATH" "$MP" "$@" 2>"$ERR")"
  RC=$?
}
merge_calls() { al_or_absent "${GHD:-}" "${GHD:-}/calls.log" 0 al_grep_count "${GHD:-}/calls.log" -e '^pr merge'; }
all_calls() { al_or_absent "${GHD:-}" "${GHD:-}/calls.log" 0 al_file_lines "${GHD:-}/calls.log"; }
done_world() { git -C "$MAIN" worktree prune >/dev/null 2>&1; rm -rf "$W" "$ERR"; }
origin_main() { git --git-dir="$ORIGIN" rev-parse refs/heads/main; }

# a refusal: exit code, no merge call, main of origin untouched
refused() { # <label> <expected rc>
  check "$1 exits $2" "$RC" "$2"
  check "$1 made no merge call" "$(merge_calls)" "0"
  check "$1 left origin's main alone" "$(origin_main)" "$MAIN_BEFORE"
}
MAIN_BEFORE=""
snap() { MAIN_BEFORE="$(origin_main)"; }

# =============================================================================
# the happy path, for each method: merged for real, pinned, no forbidden flag
# =============================================================================
for method in squash merge rebase; do
  mk_world "$method"; snap
  run_mp "$T" "$HS"
  check "H.$method exits 0" "$RC" "0"
  check "H.$method made exactly one merge call" "$(merge_calls)" "1"
  has "H.$method uses --$method" "pr merge 7 --$method --match-head-commit $HS" "$GHD/calls.log"
  lacks "H.$method never --auto" "--auto" "$GHD/calls.log"
  lacks "H.$method never --admin" "--admin" "$GHD/calls.log"
  lacks "H.$method never --delete-branch" "--delete-branch" "$GHD/calls.log"
  check "H.$method reports MERGED on stdout" "$(printf '%s\n' "$OUT" | grep -c '^MERGED pr=7 commit=')" "1"
  check "H.$method names the method" "$(printf '%s\n' "$OUT" | grep -c "method=$method\$")" "1"
  check "H.$method reports no race when the base did not move" "$(printf '%s\n' "$OUT" | grep -c 'RACED\|RACE-CHECK')" "0"
  check "H.$method really landed the same tree as the audited head" "$(git --git-dir="$ORIGIN" rev-parse refs/heads/main^{tree})" "$(git -C "$WT" rev-parse "$HS^{tree}")"
  # order, from the stub's log: the merge call is the only one of its kind, it
  # comes after every readiness read, and only state reads follow it
  MERGE_LINE="$(grep -n '^pr merge' "$GHD/calls.log" | head -1 | cut -d: -f1)"
  check "H.$method the call just before the merge is a readiness read" "$(sed -n "$((MERGE_LINE - 1))p" "$GHD/calls.log" | grep -c '^pr view')" "1"
  check "H.$method only state reads follow the merge" "$(sed -n "$((MERGE_LINE + 1)),\$p" "$GHD/calls.log" | grep -vc '^pr view 7 --json state')" "0"
  check "H.$method every status-check read came before the merge" "$(sed -n "$((MERGE_LINE + 1)),\$p" "$GHD/calls.log" | grep -c 'statusCheckRollup')" "0"
  done_world
done

# =============================================================================
# A4/A2: the base moves after readiness, before the last check. No merge.
# =============================================================================
mk_world squash; snap
mk_move_hook
# readiness's LAST query (mergeability, read after the CI wait): the base moves
# there, so a last check that ran before the readiness wait would miss it
hook_on "pr view $BRANCH --json mergeable,mergeStateStatus,reviewDecision,headRefOid" 1 "$W/hook-move.sh"
run_mp "$T" "$HS"
check "A2.0 the hook ran (the base really moved mid-run)" "$([ -f "$W/hook-fired" ] && echo fired || echo not-fired)" "fired"
check "A2.1 base moved after readiness: exit 6" "$RC" "6"
check "A2.2 no merge call" "$(merge_calls)" "0"
has "A2.3 names BASE-MOVED" "BASE-MOVED" "$ERR"
has "A2.4 names the missing commit" "$(cat "$W/hook-fired")" "$ERR"
has "A2.5 says what to do" "rebase needed" "$ERR"
check "A2.6 the branch was not touched" "$(git -C "$WT" rev-parse HEAD)" "$HS"
done_world

# the same world, base not moved: merges (the one condition fixed)
mk_world squash; snap
mk_move_hook
printf '#!/usr/bin/env bash\ntrue\n' > "$W/hook-noop.sh"
hook_on "pr view $BRANCH --json mergeable,mergeStateStatus,reviewDecision,headRefOid" 1 "$W/hook-noop.sh"
run_mp "$T" "$HS"
check "A2.7 control: with no move the same run merges" "$(merge_calls)" "1"
done_world

# the exact moment of the last check, via the git wrapper: the base moves just
# before the SECOND explicit fetch (readiness's was the first)
mk_world squash; snap
mk_move_hook
cp "$W/hook-move.sh" "$GHD/fetch-hook"; echo 2 > "$GHD/fetch-hook-at"
EXTRA_PATH="$GITWRAP" run_mp "$T" "$HS"
check "A4.1 base moved just before the last fetch: exit 6" "$RC" "6"
check "A4.2 no merge call" "$(merge_calls)" "0"
check "A4.3 the last fetch is the second explicit fetch" "$(cat "$GHD/fetchcount")" "2"
check "A4.4 the CI read came before that refusal (the last check ran after readiness)" "$([ "$(grep -c 'statusCheckRollup' "$GHD/calls.log")" -ge 1 ] && echo yes || echo no)" "yes"
done_world

# a fetch failure at the last check is not a pass; one collision is retried
mk_world squash; snap
echo 2 > "$GHD/fetch-fail"
EXTRA_PATH="$GITWRAP" run_mp "$T" "$HS"
check "F.1 one failed fetch is retried and the run merges" "$(merge_calls)" "1"
done_world
mk_world squash; snap
printf '2\n3\n' > "$GHD/fetch-fail"
EXTRA_PATH="$GITWRAP" run_mp "$T" "$HS"
refused "F.2 a fetch that fails twice at the last check" 1
has "F.3 says the fetch failed" "could not fetch" "$ERR"
done_world

# =============================================================================
# skeptic-final-1 CR 3 and note 1
# =============================================================================
# An error from git's ancestry test is never a pass (exit 128, not 0 or 1)
mk_world squash; snap
touch "$GHD/ancestor-fail"
EXTRA_PATH="$GITWRAP" run_mp "$T" "$HS"
refused "Y1 git cannot answer the ancestry question" 1
lacks "Y1.1 never says BASE-MOVED for an error" "BASE-MOVED" "$ERR"
done_world
mk_world squash; snap
EXTRA_PATH="$GITWRAP" run_mp "$T" "$HS"
check "Y1.2 control: the same wrapper without the failure merges" "$(merge_calls)" "1"
done_world

# Several run.start events for one ticket: the LAST one is the run's
mk_world squash; snap
{
  printf '{"t":0,"kind":"run.start","ticket":"%s","branch":"older-branch","worktree":"%s/elsewhere","harness":"claude-code"}\n' "$T" "$W"
  cat "$MAIN/.concertino/runs/$T/events.jsonl"
} > "$MAIN/.concertino/runs/$T/events.new" && mv "$MAIN/.concertino/runs/$T/events.new" "$MAIN/.concertino/runs/$T/events.jsonl"
run_mp "$T" "$HS"
check "Y2 an older run.start for another worktree and branch is ignored: merges" "$(merge_calls)" "1"
done_world

# Note 1: the PR merged while the last check ran (the base moved by its own
# landing): the state is read once more before exit 6, and a merged PR is
# reported as merged
mk_world squash; snap
mk_move_hook
cat > "$W/hook-move-merged.sh" <<HEOF
#!/usr/bin/env bash
bash "$W/hook-move.sh"
TIP="\$(git --git-dir="$ORIGIN" rev-parse refs/heads/main)"
jq --arg c "\$TIP" '.state = "MERGED" | .mergeCommit = {oid: \$c}' "$GHD/pr.json" > "$GHD/pr.json.new" && mv "$GHD/pr.json.new" "$GHD/pr.json"
HEOF
hook_on "pr view $BRANCH --json mergeable,mergeStateStatus,reviewDecision,headRefOid" 1 "$W/hook-move-merged.sh"
run_mp "$T" "$HS"
check "Y3 merged by someone else while the last check ran: exit 0, not 6" "$RC" "0"
check "Y3.1 reports MERGED" "$(printf '%s\n' "$OUT" | grep -c '^MERGED pr=7')" "1"
check "Y3.2 no merge call from this run" "$(merge_calls)" "0"
done_world

# =============================================================================
# evaluation-4 CR 1: a PR merged at a head nobody audited is never reported as
# a merge of the audited head, on any path that reads the state
# =============================================================================
# hook-steal.sh: someone pushes an unaudited commit to the PR branch and the PR
# is merged at that head (the PR as GitHub then reports it)
mk_steal_hook() {
  cat > "$W/hook-steal.sh" <<HEOF
#!/usr/bin/env bash
C="\$(mktemp -d)"; git clone -q "$ORIGIN" "\$C" 2>/dev/null
git -C "\$C" checkout -q "$BRANCH"
echo unaudited > "\$C/unaudited.txt"; git -C "\$C" add unaudited.txt
git -C "\$C" -c user.email=t@t.test -c user.name=t commit -q -m "feature: unaudited commit"
git -C "\$C" push -q origin "$BRANCH"
NEW="\$(git -C "\$C" rev-parse HEAD)"
jq --arg c "\$NEW" '.state = "MERGED" | .headRefOid = \$c | .mergeCommit = {oid: \$c}' "$GHD/pr.json" > "$GHD/pr.json.new" && mv "$GHD/pr.json.new" "$GHD/pr.json"
HEOF
}
unaudited_refused() { # <label>
  check "$1 exit 1" "$RC" "1"
  has "$1.1 says it merged at another head" "not at the audited head" "$ERR"
  check "$1.2 no MERGED line" "$(al_grep_count_str "$OUT" -e '^MERGED')" "0"
  check "$1.3 no RACED line" "$(al_grep_count_str "$OUT" -e '^RACED')" "0"
}
# Z1: after readiness, before the last fetch (the base moves too)
mk_world squash; snap
mk_move_hook; mk_steal_hook
printf '#!/usr/bin/env bash\nbash "%s/hook-move.sh"\nbash "%s/hook-steal.sh"\n' "$W" "$W" > "$W/hook-both.sh"
hook_on "pr view 7 --json baseRefName" 1 "$W/hook-both.sh"
run_mp "$T" "$HS"
unaudited_refused "Z1 merged at an unaudited head before the last check"
check "Z1.4 no merge call from this run" "$(merge_calls)" "0"
done_world
# Z2: during our own merge command (GitHub refuses ours: the head moved)
mk_world squash; snap
mk_steal_hook
hook_on "pr merge 7 --squash --match-head-commit $HS" 1 "$W/hook-steal.sh"
run_mp "$T" "$HS"
unaudited_refused "Z2 merged at an unaudited head during the merge command"
done_world
# Z4: the loop after the merge command says OPEN; only the read after the
# fetch shows the merged PR (the base moved too)
mk_world squash; snap
mk_move_hook; mk_steal_hook
echo "boom" > "$GHD/merge-fail"
printf '#!/usr/bin/env bash\nbash "%s/hook-move.sh"\nbash "%s/hook-steal.sh"\n' "$W" "$W" > "$W/hook-both.sh"
hook_on "pr merge 7 --squash --match-head-commit $HS" 1 "$W/hook-both.sh"
printf 'OPEN\nOPEN\nOPEN\nOPEN\nREAL\n' > "$GHD/state-reads"
run_mp "$T" "$HS"
unaudited_refused "Z4 merged at an unaudited head, seen only after the fetch"
done_world
# Z5: a MERGED answer with no head at all is refused too (each reading path)
mk_world squash; snap
printf '#!/usr/bin/env bash\njq ".state = \\"MERGED\\" | del(.headRefOid)" "%s/pr.json" > "%s/pr.json.new" && mv "%s/pr.json.new" "%s/pr.json"\n' "$GHD" "$GHD" "$GHD" "$GHD" > "$W/hook-nohead.sh"
hook_on "pr merge 7 --squash --match-head-commit $HS" 1 "$W/hook-nohead.sh"
run_mp "$T" "$HS"
unaudited_refused "Z5 merged, no head in gh's answer, after the merge command"
has "Z5.4 says the head is unknown" "an unknown head" "$ERR"
done_world
mk_world squash; snap
mk_move_hook
printf '#!/usr/bin/env bash\nbash "%s/hook-move.sh"\njq ".state = \\"MERGED\\" | del(.headRefOid)" "%s/pr.json" > "%s/pr.json.new" && mv "%s/pr.json.new" "%s/pr.json"\n' "$W" "$GHD" "$GHD" "$GHD" "$GHD" > "$W/hook-nohead2.sh"
hook_on "pr view 7 --json baseRefName" 1 "$W/hook-nohead2.sh"
run_mp "$T" "$HS"
unaudited_refused "Z5b merged, no head in gh's answer, at the last check"
done_world
# Z6: controls: merged at the audited head is reported (Y3 above, the second
# call below), and the structure: one place prints MERGED, one `exit 0`
mk_world squash; snap
run_mp "$T" "$HS"; run_mp "$T" "$HS"
check "Z6 control: a second call with the head matching reports MERGED" "$(printf '%s\n' "$OUT" | grep -c '^MERGED pr=7')" "1"
done_world
check "Z7 exactly one line prints MERGED pr=" "$(grep -c 'echo "MERGED pr=' "$MP")" "1"
check "Z7.1 exactly one exit 0" "$(grep -cE '^[[:space:]]*exit 0\b' "$MP")" "1"

# =============================================================================
# readiness conditions: each passes through with its own code, no merge call
# =============================================================================
mk_world squash
move_base; snap
run_mp "$T" "$HS"
refused "R.1 a base that moved before the audit" 6
has "R.1.1 names the commit" "$OTHER" "$ERR"
# control for R.1: the branch with the base merged in merges
git -C "$WT" fetch -q origin main; git -C "$WT" merge -q --no-edit origin/main
NEW="$(git -C "$WT" rev-parse HEAD)"; git -C "$WT" push -q origin "$BRANCH"; write_pr "$NEW"
run_mp "$T" "$NEW"
check "R.1.2 control: the same branch with the base merged in merges" "$(merge_calls)" "1"
done_world

mk_world squash; snap
pr_set '.statusCheckRollup = [{"name":"build","conclusion":"FAILURE"}]'
run_mp "$T" "$HS"
refused "R.2 red CI" 1
has "R.2.1 names the failed check" "CI failed: build" "$ERR"
pr_set '.statusCheckRollup = [{"name":"build","conclusion":"SUCCESS"}]'
run_mp "$T" "$HS"
check "R.2.2 control: green CI merges" "$(merge_calls)" "1"
done_world

mk_world squash; snap
pr_set '.statusCheckRollup = [{"name":"build","status":"IN_PROGRESS","conclusion":""}]'
run_mp "$T" "$HS"
refused "R.3 CI still running" 3
has "R.3.1 says PENDING" "PENDING" "$ERR"
done_world

mk_world squash; snap
pr_set '.headRefOid = "1111111111111111111111111111111111111111"'
run_mp "$T" "$HS"
refused "R.4 CI and PR for another commit" 1
done_world

mk_world squash; snap
pr_set '.mergeStateStatus = "BEHIND"'
run_mp "$T" "$HS"
refused "R.5 GitHub says BEHIND" 1
has "R.5.1 names the status" "not mergeable: BEHIND" "$ERR"
pr_set '.mergeStateStatus = "DIRTY"'
run_mp "$T" "$HS"
refused "R.5.2 GitHub says DIRTY" 1
done_world

mk_world squash; snap
printf '{"t":1,"kind":"run.start","ticket":"%s","branch":"%s","worktree":"%s","harness":"claude-code"}\n' "$T" "$BRANCH" "$WT" > "$MAIN/.concertino/runs/$T/events.jsonl"
run_mp "$T" "$HS"
refused "R.6 no evaluator or skeptic verdict" 1
done_world

# stale review: the lane's own file changed after review (B4, the refusal half)
mk_world squash; snap
echo "late fix" >> "$WT/feature.txt"; git -C "$WT" commit -q -am "feature: late fix"
git -C "$WT" push -q origin "$BRANCH"
NEW="$(git -C "$WT" rev-parse HEAD)"; write_pr "$NEW"
run_mp "$T" "$NEW"
refused "R.7 a lane file changed after review" 4
has "R.7.1 says STALE" "STALE" "$ERR"
write_events "$NEW"
run_mp "$T" "$NEW"
check "R.7.2 control: fresh verdicts at the new head merge" "$(merge_calls)" "1"
done_world

# B4 with a real base merge: files the lane did not touch keep the verdicts
mk_world squash; snap
move_base
git -C "$WT" fetch -q origin main; git -C "$WT" merge -q --no-edit origin/main
git -C "$WT" push -q origin "$BRANCH"
NEW="$(git -C "$WT" rev-parse HEAD)"; write_pr "$NEW"
run_mp "$T" "$NEW"
check "B4.1 a base merge that touches none of the lane's files keeps the verdicts: exit 0" "$RC" "0"
check "B4.2 and merges" "$(merge_calls)" "1"
done_world
# ... and a base merge that changes a file the lane changed does not
mk_world squash
sed -i '1s/.*/lane edit/' "$WT/shared.txt"; git -C "$WT" commit -q -am "feature: edits shared"
git -C "$WT" push -q origin "$BRANCH"
REVIEWED="$(git -C "$WT" rev-parse HEAD)"; write_events "$REVIEWED"; write_pr "$REVIEWED"
sed -i '5s/.*/base edit/' "$SEED/shared.txt"
git -C "$SEED" commit -q -am "main: edits shared"; git -C "$SEED" push -q origin main
git -C "$WT" fetch -q origin main; git -C "$WT" merge -q --no-edit origin/main
git -C "$WT" push -q origin "$BRANCH"
NEW="$(git -C "$WT" rev-parse HEAD)"; write_pr "$NEW"
snap
run_mp "$T" "$NEW"
refused "B4.4 a base merge that changes a file the lane also changed" 4
has "B4.5 names it stale" "STALE" "$ERR"
write_events "$NEW"
run_mp "$T" "$NEW"
check "B4.6 control: fresh verdicts at that head merge" "$(merge_calls)" "1"
done_world

# protected path
mk_world squash; snap
printf '{"specProvider":{"kind":"openspec"},"agentMerge":{"enabled":true,"mergeMethod":"squash","protectedPaths":["feature.txt"]}}' > "$MAIN/concertino.config.json"
run_mp "$T" "$HS"
refused "R.8 a protected path" 5
has "R.8.1 names it" "PROTECTED feature.txt" "$ERR"
printf '{"specProvider":{"kind":"openspec"},"agentMerge":{"enabled":true,"mergeMethod":"squash","protectedPaths":["docs/**"]}}' > "$MAIN/concertino.config.json"
run_mp "$T" "$HS"
check "R.8.2 control: an unrelated protected glob merges" "$(merge_calls)" "1"
done_world

# the head moved since the audit
mk_world squash; snap
echo "two" > "$WT/two.txt"; git -C "$WT" add two.txt; git -C "$WT" commit -q -m "feature: two"
git -C "$WT" push -q origin "$BRANCH"
NEW="$(git -C "$WT" rev-parse HEAD)"; write_pr "$NEW"; write_events "$NEW"
run_mp "$T" "$HS"
refused "M.1 the audited head is not the branch head" 1
has "M.1.1 says the head moved" "moved since the audit" "$ERR"
run_mp "$T" "$NEW"
check "M.1.2 control: the audited head being the branch head merges" "$(merge_calls)" "1"
done_world

# =============================================================================
# the pull request itself
# =============================================================================
mk_world squash; snap
pr_set '.state = "CLOSED"'
run_mp "$T" "$HS"; refused "P.1 a closed pull request" 1
done_world
mk_world squash; snap
pr_set '.isDraft = true'
run_mp "$T" "$HS"; refused "P.2 a draft" 1
pr_set '.isDraft = false'
run_mp "$T" "$HS"; check "P.2.1 control: not a draft merges" "$(merge_calls)" "1"
done_world
mk_world squash; snap
pr_set '.isCrossRepository = true'
run_mp "$T" "$HS"; refused "P.3 a pull request from a fork" 1
done_world
mk_world squash; snap
pr_set '.headRefName = "some-other-branch"'
run_mp "$T" "$HS"; refused "P.4 a pull request for another branch" 1
done_world
mk_world squash; snap
echo "authentication failed" > "$GHD/fail-view"
run_mp "$T" "$HS"; refused "P.5 gh cannot be queried" 1
has "P.5.1 worded as an environmental failure" "could not query" "$ERR"
done_world

# =============================================================================
# P5: it acts only on its own run
# =============================================================================
mk_world squash; snap
run_mp "$T"; refused "S.1 one argument" 1
check "S.1.1 and made no gh call" "$(all_calls)" "0"
run_mp "$T" "$HS" extra; refused "S.2 a third argument" 1
check "S.2.1 and made no gh call" "$(all_calls)" "0"
run_mp "$T" "--auto"; refused "S.3 a flag as the head" 1
run_mp "$T" "${HS:0:12}"; refused "S.4 a shortened SHA" 1
run_mp "$T" "$(printf '%s' "$HS" | tr a-f A-F)"; refused "S.5 an uppercase SHA" 1
run_mp "../../etc" "$HS"; refused "S.6 a ticket id that is a path" 1
run_mp "$T" "$HS" "--delete-branch"; refused "S.7 --delete-branch as an argument" 1
check "S.7.1 none of those made a gh call" "$(all_calls)" "0"
run_mp "$T" "$HS"; check "S.8 control: the plain call merges" "$(merge_calls)" "1"
done_world

# not this run's worktree: the main checkout, an unrelated directory, another run's worktree
mk_world squash; snap
MP_CWD="$MAIN" run_mp "$T" "$HS"; refused "S.9 run from the main checkout" 1
has "S.9.1 says it is not the run's worktree" "not run $T's worktree" "$ERR"
MP_CWD="$HOME" run_mp "$T" "$HS"; refused "S.10 run from an unrelated directory" 1
OTHERWT="$W/wt-other"; git -C "$MAIN" worktree add -q -b other-branch "$OTHERWT" 2>/dev/null
MP_CWD="$OTHERWT" run_mp "$T" "$HS"; refused "S.11 run from another worktree of the repo" 1
# another run's ticket, named from this worktree
mkdir -p "$MAIN/.concertino/runs/TEST-2"
printf '{"t":1,"kind":"run.start","ticket":"TEST-2","branch":"other-branch","worktree":"%s","harness":"claude-code"}\n' "$OTHERWT" > "$MAIN/.concertino/runs/TEST-2/events.jsonl"
run_mp TEST-2 "$HS"; refused "S.12 another run's ticket from this worktree" 1
run_mp TEST-9 "$HS"; refused "S.13 a ticket with no record" 1
# wrong branch checked out in the run's worktree
git -C "$WT" checkout -q -b wrong-branch
run_mp "$T" "$HS"; refused "S.14 the worktree is on another branch" 1
git -C "$WT" checkout -q "$BRANCH"
run_mp "$T" "$HS"; check "S.15 control: back on the run's branch it merges" "$(merge_calls)" "1"
done_world
# a symlinked checkout path is not refused
mk_world squash; snap
ln -s "$WT" "$W/wt-link"
MP_CWD="$W/wt-link" run_mp "$T" "$HS"
check "S.16 a symlinked path to the run's worktree merges" "$(merge_calls)" "1"
done_world

# GH_REPO and GH_HOST in the environment never reach gh
mk_world squash; snap
GH_REPO=evil/repo GH_HOST=evil.example run_mp "$T" "$HS"
check "S.17 the call still merges" "$(merge_calls)" "1"
check "S.18 gh never saw GH_REPO or GH_HOST" "$(grep -vc '^GH_REPO= GH_HOST=$' "$GHD/env.log")" "0"
done_world

# =============================================================================
# P3: the permission check, which runs whatever harness an old log records
# =============================================================================
deny_world() { # <harness> ; a deny rule on gh pr merge
  mk_world squash "$1"; snap
  printf '%s' '{"permissions":{"allow":["Bash(gh pr merge:*)","Task(concertino-auditor)","Bash(scripts/concertino/merge-pr.sh:*)"],"deny":["Bash(gh pr merge:*)"]}}' > "$MAIN/.claude/settings.json"
}
deny_world claude-code
run_mp "$T" "$HS"; refused "D.1 a deny rule on gh pr merge, claude-code run" 1
has "D.1.1 names the rule" "deny rule that covers gh pr merge" "$ERR"
done_world
deny_world codex
CLAUDECODE=1 run_mp "$T" "$HS"; refused "D.2 a deny rule, run recorded as codex but inside Claude Code" 1
done_world
deny_world unknown
run_mp "$T" "$HS"; refused "D.3 a deny rule, harness recorded as unknown" 1
done_world
deny_world ""
run_mp "$T" "$HS"; refused "D.4 a deny rule, no harness field in the record" 1
done_world
deny_world opencode
CLAUDECODE=1 run_mp "$T" "$HS"; refused "D.5 a deny rule, run recorded as opencode but inside Claude Code" 1
done_world
# control: the same world with the deny rule gone merges
mk_world squash codex; snap
CLAUDECODE=1 run_mp "$T" "$HS"; check "D.6 control: an old log's harness=codex with the grant merges" "$(merge_calls)" "1"
done_world
deny_world codex
ERR="$(mktemp)"; OUT="$(cd "$WT" && env -u CLAUDECODE PATH="$MOCKBIN:$PATH" "$MP" "$T" "$HS" 2>"$ERR")"; RC=$?
check "D.7 an old log's harness=codex no longer skips the permission check" "$(merge_calls):$RC" "0:1"
done_world
mk_world squash claude-code; snap
printf '%s' '{"permissions":{"allow":["Bash(gh pr merge:*)","Task(concertino-auditor)"]}}' > "$MAIN/.claude/settings.json"
run_mp "$T" "$HS"; refused "D.8 the merge script rule missing" 1
has "D.8.1 names the rule" "missing permission rule: Bash(scripts/concertino/merge-pr.sh:*)" "$ERR"
done_world

# =============================================================================
# the merge command's outcome is read from GitHub, not from its exit code
# =============================================================================
mk_world squash; snap
echo "boom" > "$GHD/merge-fail"
run_mp "$T" "$HS"
check "O.1 a failing merge command with the PR still open fails" "$RC" "1"
check "O.1.1 one merge call was made" "$(merge_calls)" "1"
has "O.1.2 carries gh's message" "boom" "$ERR"
check "O.1.3 origin's main is unchanged" "$(origin_main)" "$MAIN_BEFORE"
done_world

mk_world squash; snap
touch "$GHD/queue"
run_mp "$T" "$HS"
check "O.2 success without merging (a queue) fails" "$RC" "1"
has "O.2.1 says not merged now but may merge later" "can still merge later" "$ERR"
done_world

mk_world squash; snap
touch "$GHD/exit-after-merge"
run_mp "$T" "$HS"
check "O.3 gh failing after the merge went through still reports MERGED" "$RC" "0"
check "O.3.1 on stdout" "$(printf '%s\n' "$OUT" | grep -c '^MERGED pr=7')" "1"
done_world

# GitHub's own refusal of a head that changed: --match-head-commit is not decoration
mk_world squash; snap
SOMEONE="$(mktemp -d)"; git clone -q "$ORIGIN" "$SOMEONE"; git -C "$SOMEONE" checkout -q "$BRANCH"
echo "pushed by someone else" > "$SOMEONE/else.txt"; git -C "$SOMEONE" add else.txt; git -C "$SOMEONE" commit -q -m "someone else pushes to the branch"
git -C "$SOMEONE" push -q origin "$BRANCH"
run_mp "$T" "$HS"
check "O.4 GitHub refuses a merge whose pinned head is no longer the branch tip: exit 1" "$RC" "1"
check "O.4.1 the merge call was pinned to the audited head" "$(grep -c "match-head-commit $HS" "$GHD/calls.log")" "1"
check "O.4.2 origin's main is unchanged" "$(origin_main)" "$MAIN_BEFORE"
has "O.4.3 carries GitHub's reason" "Head branch was modified" "$ERR"
done_world

# a second call after the merge: reported, no second merge command
mk_world squash; snap
run_mp "$T" "$HS"
check "O.5 first call merges" "$(merge_calls)" "1"
FIRST_OUT="$OUT"
run_mp "$T" "$HS"
check "O.5.1 a second call exits 0" "$RC" "0"
check "O.5.2 and runs no second merge command" "$(merge_calls)" "1"
check "O.5.3 and reports the same merge commit" "$(printf '%s\n' "$OUT" | grep '^MERGED' | sed 's/ base=.*//')" "$(printf '%s\n' "$FIRST_OUT" | grep '^MERGED' | sed 's/ base=.*//')"
check "O.5.4 with the same base the first call checked" "$(printf '%s\n' "$OUT" | grep -o 'base=[0-9a-f]*')" "$(printf '%s\n' "$FIRST_OUT" | grep -o 'base=[0-9a-f]*')"
done_world

mk_world squash; snap
run_mp "$T" "$HS"
pr_set '.headRefOid = "2222222222222222222222222222222222222222"'
run_mp "$T" "$HS"
check "O.6 merged at another head: exit 1" "$RC" "1"
check "O.6.1 no second merge command" "$(merge_calls)" "1"
has "O.6.2 says so" "already merged at" "$ERR"
done_world

# =============================================================================
# CON-236 cycle 2: a merge that happened is never reported as not merged, and a
# late change of the PR's base is refused
# =============================================================================
# X1: the merge goes through, gh exits 1, the first state read says OPEN and the
# later reads fail: the answer is "may have merged", never BASE-MOVED
mk_world squash; snap
touch "$GHD/exit-after-merge"; printf 'OPEN\nFAIL\n' > "$GHD/state-reads"
run_mp "$T" "$HS"
check "X1 failed command, merged, last reads failing: exit 1 (never 6)" "$RC" "1"
check "X1.1 one merge call" "$(merge_calls)" "1"
has "X1.2 says it may have merged" "may have merged" "$ERR"
lacks "X1.3 never says BASE-MOVED" "BASE-MOVED" "$ERR"
done_world
# X2: the command exited 0, the first read says OPEN, the later reads fail
mk_world squash; snap
printf 'OPEN\nFAIL\n' > "$GHD/state-reads"
run_mp "$T" "$HS"
check "X2 command exit 0, last reads failing: exit 1" "$RC" "1"
has "X2.1 says the state could not be read" "could not query PR state" "$ERR"
lacks "X2.2 does not claim it is still OPEN" "still OPEN" "$ERR"
done_world
# X3: the merge went through, gh exits 1, every read still says OPEN (GitHub lag)
mk_world squash; snap
touch "$GHD/exit-after-merge"; printf 'OPEN\n' > "$GHD/state-reads"
run_mp "$T" "$HS"
check "X3 failed command, merged, reads lagging at OPEN: exit 1 (never 6)" "$RC" "1"
has "X3.1 says it may have merged" "may have merged" "$ERR"
lacks "X3.2 never says BASE-MOVED" "BASE-MOVED" "$ERR"
done_world
# X3c: our commit lands, then another commit lands after it, gh exits 1 and every
# read says OPEN: the newest missing commit is not ours, but ours is in the list
mk_world squash; snap
touch "$GHD/exit-after-merge"; printf 'OPEN\n' > "$GHD/state-reads"
cat > "$W/hook-after.sh" <<EOF
#!/usr/bin/env bash
C="\$(mktemp -d)"; git clone -q "$ORIGIN" "\$C"
echo later > "\$C/later.txt"; git -C "\$C" add later.txt
git -C "\$C" commit -q -m "main: lands after the PR"; git -C "\$C" push -q origin main
EOF
hook_on "pr view 7 --json state,mergeCommit,headRefOid" 1 "$W/hook-after.sh"
run_mp "$T" "$HS"
check "X3c another commit landed after ours: exit 1 (never 6)" "$RC" "1"
has "X3c.1 says it may have merged" "may have merged" "$ERR"
done_world
# X6: the command failed, the base really moved at that moment, the PR is open: 6
mk_world squash; snap
echo "boom" > "$GHD/merge-fail"
mk_move_hook
hook_on "pr merge 7 --squash --match-head-commit $HS" 1 "$W/hook-move.sh"
run_mp "$T" "$HS"
check "X6 failed command and a base that really moved, PR open: exit 6" "$RC" "6"
has "X6.1 names the missing commit" "$(cat "$W/hook-fired")" "$ERR"
has "X6.2 says the merge command was run and failed" "gh pr merge was run and failed; check that none of these commits is this pull request's own" "$ERR"
done_world
# X7: the PR is CLOSED after the command: a failure, never a merge
mk_world squash; snap
echo "boom" > "$GHD/merge-fail"
printf '#!/usr/bin/env bash\njq ".state = \\"CLOSED\\"" "%s/pr.json" > "%s/pr.json.new" && mv "%s/pr.json.new" "%s/pr.json"\n' "$GHD" "$GHD" "$GHD" "$GHD" > "$W/hook-close.sh"
hook_on "pr merge 7 --squash --match-head-commit $HS" 1 "$W/hook-close.sh"
run_mp "$T" "$HS"
check "X7 PR closed after the command: exit 1" "$RC" "1"
has "X7.1 says CLOSED" "CLOSED" "$ERR"
check "X7.2 prints no MERGED line" "$(printf '%s\n' "$OUT" | grep -c '^MERGED')" "0"
done_world

# X8: merged, gh exits 1, the reads in the loop say OPEN, and the read after the
# fetch cannot be made: not confirmed, so exit 1 and never BASE-MOVED
mk_world squash; snap
touch "$GHD/exit-after-merge"; printf 'OPEN\nOPEN\nOPEN\nOPEN\nFAIL\n' > "$GHD/state-reads"
run_mp "$T" "$HS"
check "X8 the state after the fetch cannot be read: exit 1" "$RC" "1"
has "X8.1 says the state could not be confirmed" "could not be confirmed" "$ERR"
lacks "X8.2 never says BASE-MOVED" "BASE-MOVED" "$ERR"
done_world
# X9: the same, but the read after the fetch finally says MERGED: reported as merged
mk_world squash; snap
touch "$GHD/exit-after-merge"; printf 'OPEN\nOPEN\nOPEN\nOPEN\nREAL\n' > "$GHD/state-reads"
run_mp "$T" "$HS"
check "X9 the read after the fetch says MERGED: exit 0" "$RC" "0"
check "X9.1 reported as MERGED" "$(printf '%s\n' "$OUT" | grep -c '^MERGED pr=7')" "1"
done_world

# X4: a missing fork or draft field refuses (a default would read as "fine")
for field in isCrossRepository isDraft; do
  mk_world squash; snap
  pr_set "del(.$field)"
  run_mp "$T" "$HS"; refused "X4 a PR answer without $field" 1
  has "X4.1 says the field is missing, not that the PR is a fork or draft" "$field is missing" "$ERR"
  done_world
done

# X5: the PR's base changes after readiness, before the last check
mk_world squash; snap
printf '#!/usr/bin/env bash\njq ".baseRefName = \\"release\\"" "%s/pr.json" > "%s/pr.json.new" && mv "%s/pr.json.new" "%s/pr.json"\n' "$GHD" "$GHD" "$GHD" "$GHD" > "$W/hook-rebase.sh"
hook_on "pr view 7 --json baseRefName" 1 "$W/hook-rebase.sh"
run_mp "$T" "$HS"
refused "X5 the PR was pointed at another base during readiness" 1
has "X5.1 says the base changed" "base branch changed" "$ERR"
done_world
mk_world squash; snap
printf '#!/usr/bin/env bash\necho "network down" > "%s/fail-view"\n' "$GHD" > "$W/hook-failview.sh"
hook_on "pr view 7 --json baseRefName" 1 "$W/hook-failview.sh"
run_mp "$T" "$HS"
refused "X5.2 the base name cannot be read again" 1
has "X5.2.1 worded as a gh query failure (an environmental BLOCKER)" "could not query the pull request's base branch via gh" "$ERR"
done_world
mk_world squash; snap
printf '#!/usr/bin/env bash\ntrue\n' > "$W/hook-noop.sh"
hook_on "pr view 7 --json baseRefName" 1 "$W/hook-noop.sh"
run_mp "$T" "$HS"
check "X5.3 control: an unchanged base merges" "$(merge_calls)" "1"
check "X5.4 and the base name was read again before the merge" "$(grep -c '^pr view 7 --json baseRefName' "$GHD/calls.log")" "1"
done_world

# =============================================================================
# R1: a base that moves DURING the merge call is reported, per method
# =============================================================================
for method in squash merge rebase; do
  mk_world "$method"; snap
  # a second commit on the branch, so a rebase replays two
  echo "feature two" > "$WT/feature2.txt"; git -C "$WT" add feature2.txt; git -C "$WT" commit -q -m "feature: own work two"
  git -C "$WT" push -q origin "$BRANCH"
  HS="$(git -C "$WT" rev-parse HEAD)"; write_pr "$HS"; write_events "$HS"
  mk_move_hook
  hook_on "pr merge 7 --$method --match-head-commit $HS" 1 "$W/hook-move.sh"
  run_mp "$T" "$HS"
  check "RACE.$method.0 the hook ran" "$([ -f "$W/hook-fired" ] && echo fired || echo not-fired)" "fired"
  check "RACE.$method.1 the merge is reported, exit 0" "$RC" "0"
  check "RACE.$method.2 reported as MERGED" "$(printf '%s\n' "$OUT" | grep -c '^MERGED pr=7')" "1"
  check "RACE.$method.3 the race is reported" "$(printf '%s\n' "$OUT" | grep -c '^RACED ')" "1"
  OTHER_SHA="$(cat "$W/hook-fired")"
  check "RACE.$method.4 the other commit is listed" "$(printf '%s\n' "$OUT" | grep -c "^$OTHER_SHA main: other pr landed")" "1"
  check "RACE.$method.5 none of the PR's own commits is listed (one)" "$(printf '%s\n' "$OUT" | grep -c 'feature: own work one')" "0"
  check "RACE.$method.6 none of the PR's own commits is listed (two)" "$(printf '%s\n' "$OUT" | grep -c 'feature: own work two')" "0"
  check "RACE.$method.7 nor the squash or merge commit itself" "$(printf '%s\n' "$OUT" | grep -c 'squash of the PR\|merge of the PR')" "0"
  check "RACE.$method.8 the other commit really is on origin's main" "$(git --git-dir="$ORIGIN" merge-base --is-ancestor "$OTHER_SHA" refs/heads/main && echo yes || echo no)" "yes"
  done_world
done

# the comparison cannot be made (GitHub gave no merge commit): reported, exit 0
mk_world squash; snap
touch "$GHD/hide-merge-commit"
run_mp "$T" "$HS"
check "RACE.U.1 merged, exit 0" "$RC" "0"
check "RACE.U.2 says the race check is unknown" "$(printf '%s\n' "$OUT" | grep -c '^RACE-CHECK unknown')" "1"
check "RACE.U.3 and does not claim a race" "$(printf '%s\n' "$OUT" | grep -c '^RACED')" "0"
done_world

# =============================================================================
# the consuming-repo layout: scripts copied with no lib/config.js above them
# =============================================================================
mk_world squash; snap
DEPLOY="$W/deploy/scripts/concertino"; mkdir -p "$DEPLOY/lib"
for f in merge-pr.sh check-merge-readiness.sh check-agent-merge-permission.sh check-gate-verdicts.sh; do cp "$SCRIPTS/$f" "$DEPLOY/$f"; done
for f in auditor-lease.sh pr-reconcile.sh ci-gate.sh ci-rollup.cjs merge-settings.cjs gate-verdicts.cjs verdict-repeats.cjs plan-fixes.cjs answer-verify.cjs answer-policy.json spec-review.cjs git-child-env.sh protected-paths.sh stack-run.sh ticket-id.sh ticket-id.cjs; do cp "$SCRIPTS/lib/$f" "$DEPLOY/lib/$f"; done
chmod +x "$DEPLOY"/*.sh
check "L.0 no lib/config.js above the copied scripts" "$([ -e "$W/deploy/lib/config.js" ] && echo present || echo absent)" "absent"
ERR="$(mktemp)"; OUT="$(cd "$WT" && PATH="$MOCKBIN:$PATH" "$DEPLOY/merge-pr.sh" "$T" "$HS" 2>"$ERR")"; RC=$?
check "L.1 the copied scripts merge" "$RC" "0"
check "L.2 with one merge call" "$(merge_calls)" "1"
done_world

echo "  $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
