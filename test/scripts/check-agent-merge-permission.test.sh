#!/usr/bin/env bash
# Shell tests for scripts/concertino/check-agent-merge-permission.sh (CON-88
# agent-merge-permission-preflight): the deterministic PASS/FAIL check for
# the Claude Code permission grant `agentMerge.enabled: true` requires.
#
# All git/settings-file state is a throwaway scratch repo, never this
# checkout's own — mirrors check-merge-readiness.test.sh's `new_repo`-style
# isolation and its `ok/bad/check/has` helper shape.
set -uo pipefail

# CON-181: scope every mktemp/mktemp -d call in this file to a scratch
# TMPDIR removed on exit -- see test/scripts/lib/tmp-scratch.sh.
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"
trap con181_cleanup_scratch EXIT

export NO_COLOR=1
unset FORCE_COLOR

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
# CONCERTINO_TEST_SCRIPTS_DIR points at another copy of core/scripts (mutation runs).
SCRIPTS_DIR="${CONCERTINO_TEST_SCRIPTS_DIR:-$ROOT/core/scripts}"
SCRIPT="$SCRIPTS_DIR/check-agent-merge-permission.sh"
PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); echo "  ok   $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  FAIL $1"; echo "       $2"; }
check(){ if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected [$3] got [$2]"; fi; }
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/assert.sh" || exit 1
has()  { assert_has "$@"; }
lacks(){ assert_lacks "$@"; }

echo "check-agent-merge-permission.sh (CON-88 agent-merge-permission-preflight, CON-236 merge script rule and deny check)"

# CON-236: the script reads the user's settings.json too. Tests use a scratch
# HOME and no CLAUDE_CONFIG_DIR, so the real settings of whoever runs this are
# never read.
export HOME="$(mktemp -d)"
unset CLAUDE_CONFIG_DIR

new_repo() {
  local d; d="$(mktemp -d)"
  git -C "$d" init -q -b main
  git -C "$d" -c user.email=t@t.test -c user.name=t commit -q --allow-empty -m init
  printf '%s' "$d"
}

write_settings() {
  # $1 = repo, $2.. = raw JSON body to write verbatim to .claude/settings.json
  local repo="$1"; shift
  mkdir -p "$repo/.claude"
  printf '%s' "$1" > "$repo/.claude/settings.json"
}

run_check() {
  # $1 = worktree path ; result on stdout, stderr captured to $ERR
  ERR="$(mktemp)"
  OUT="$("$SCRIPT" "$1" 2>"$ERR")"
  RC=$?
}

BOTH_RULES='{"permissions":{"allow":["Bash(gh pr merge:*)","Task(concertino-auditor)"]}}'
ALL_RULES='{"permissions":{"allow":["Bash(gh pr merge:*)","Task(concertino-auditor)","Bash(scripts/concertino/merge-pr.sh:*)"]}}'
ONE_RULE='{"permissions":{"allow":["Bash(gh pr merge:*)"]}}'

# --- both rules present ------------------------------------------------------
REPO="$(new_repo)"
write_settings "$REPO" "$ALL_RULES"
run_check "$REPO"
check "1.1 all rules present exits zero" "$RC" "0"
check "1.2 all rules present prints PASS" "$OUT" "PASS"
rm -rf "$REPO" "$ERR"

# --- one rule missing --------------------------------------------------------
REPO="$(new_repo)"
write_settings "$REPO" "$ONE_RULE"
run_check "$REPO"
check "2.1 one rule missing fails (non-zero exit)" "$([ "$RC" -ne 0 ] && echo nonzero || echo zero)" "nonzero"
has "2.2 one rule missing names the specific missing rule" "missing permission rule: Task(concertino-auditor)" "$ERR"
rm -rf "$REPO" "$ERR"

# --- both rules missing (empty allow) ----------------------------------------
REPO="$(new_repo)"
write_settings "$REPO" '{"permissions":{"allow":[]}}'
run_check "$REPO"
check "3.1 both rules missing fails (non-zero exit)" "$([ "$RC" -ne 0 ] && echo nonzero || echo zero)" "nonzero"
has "3.2 names Bash(gh pr merge:*) as missing" "missing permission rule: Bash(gh pr merge:*)" "$ERR"
has "3.3 names Task(concertino-auditor) as missing" "missing permission rule: Task(concertino-auditor)" "$ERR"
rm -rf "$REPO" "$ERR"

# --- settings.json missing entirely ------------------------------------------
REPO="$(new_repo)"
run_check "$REPO"
check "4.1 missing settings.json fails (non-zero exit)" "$([ "$RC" -ne 0 ] && echo nonzero || echo zero)" "nonzero"
has "4.2 missing settings.json names the reason, not a generic message" "no .claude/settings.json found" "$ERR"
rm -rf "$REPO" "$ERR"

# --- settings.json is not valid JSON -----------------------------------------
REPO="$(new_repo)"
mkdir -p "$REPO/.claude"
printf 'not valid json at all' > "$REPO/.claude/settings.json"
run_check "$REPO"
check "5.1 invalid JSON fails (non-zero exit)" "$([ "$RC" -ne 0 ] && echo nonzero || echo zero)" "nonzero"
has "5.2 invalid JSON names the parse failure" "not valid JSON" "$ERR"
rm -rf "$REPO" "$ERR"

# --- main checkout cannot be resolved ----------------------------------------
NOTAREPO="$(mktemp -d)"
run_check "$NOTAREPO"
check "6.1 not a git repo fails (non-zero exit)" "$([ "$RC" -ne 0 ] && echo nonzero || echo zero)" "nonzero"
has "6.2 not a git repo names the resolution failure" "could not resolve main checkout" "$ERR"
rm -rf "$NOTAREPO" "$ERR"

# --- invoked from a real worktree whose MAIN checkout carries the grant -----
# The load-bearing scenario this whole script exists for: a worktree has no
# .claude/ of its own (gitignored, never copied by setup-worktree.sh), but
# the check must still PASS because it resolves and reads the main
# checkout's settings.json, never the worktree's own.
REPO="$(new_repo)"
write_settings "$REPO" "$ALL_RULES"
WT="$(mktemp -d)"
rmdir "$WT"
git -C "$REPO" worktree add -q -b agent-merge-check-branch "$WT" >/dev/null 2>&1
if [ ! -d "$WT/.claude" ]; then
  ok "7.1 worktree itself has no .claude/ (setup precondition holds)"
else
  bad "7.1 worktree itself has no .claude/ (setup precondition holds)" "found $WT/.claude — test setup is wrong"
fi
run_check "$WT"
check "7.2 checked from a worktree, main checkout's grant passes" "$RC" "0"
check "7.3 checked from a worktree, prints PASS" "$OUT" "PASS"
git -C "$REPO" worktree remove -f "$WT" >/dev/null 2>&1
rm -rf "$REPO" "$WT" "$ERR" 2>/dev/null

# ===========================================================================
# CON-236: the merge script rule is required, and a deny or ask rule that
# covers `gh pr merge` refuses (Claude Code cannot apply such a rule to a
# command that runs inside a script). User settings come from a scratch HOME.
# ===========================================================================
THREE_RULES='"Bash(gh pr merge:*)","Task(concertino-auditor)","Bash(scripts/concertino/merge-pr.sh:*)"'
failed() { [ "$RC" -ne 0 ] && echo nonzero || echo zero; }

REPO="$(new_repo)"
write_settings "$REPO" "{\"permissions\":{\"allow\":[${THREE_RULES}]}}"
run_check "$REPO"
check "8.1 all three rules present passes" "$RC" "0"
rm -rf "$REPO" "$ERR"

REPO="$(new_repo)"
write_settings "$REPO" "$BOTH_RULES"
run_check "$REPO"
check "8.2 the two older rules without the merge script rule fail" "$(failed)" "nonzero"
has "8.3 names the merge script rule" "missing permission rule: Bash(scripts/concertino/merge-pr.sh:*)" "$ERR"
rm -rf "$REPO" "$ERR"

REPO="$(new_repo)"
write_settings "$REPO" "{\"permissions\":{\"allow\":[${THREE_RULES}],\"deny\":[\"Bash(gh pr merge:*)\"]}}"
run_check "$REPO"
check "8.4 a deny rule on gh pr merge fails although every allow rule is there" "$(failed)" "nonzero"
has "8.5 names the deny rule" "Bash(gh pr merge:*)" "$ERR"
has "8.6 names the file" ".claude/settings.json" "$ERR"
check "8.7 prints no PASS" "$OUT" ""
rm -rf "$REPO" "$ERR"

REPO="$(new_repo)"
write_settings "$REPO" "{\"permissions\":{\"allow\":[${THREE_RULES}],\"ask\":[\"Bash(gh pr merge:*)\"]}}"
run_check "$REPO"
check "8.8 an ask rule on gh pr merge fails" "$(failed)" "nonzero"
rm -rf "$REPO" "$ERR"

REPO="$(new_repo)"
write_settings "$REPO" "{\"permissions\":{\"allow\":[${THREE_RULES}],\"deny\":[\"Bash(git push:*)\"]}}"
run_check "$REPO"
check "8.9 a deny rule for another command does not refuse" "$RC" "0"
rm -rf "$REPO" "$ERR"

# --- a deny or ask rule in each of the four files, and its control -----------
# Each location is tried with a covering rule (must refuse) and with a rule for
# another command (must pass), so a refusal can only come from the rule.
CFGDIR="$(mktemp -d)"
place_rule() { # $1 = location, $2 = repo, $3 = list, $4 = rule
  local body="{\"permissions\":{\"$3\":[\"$4\"]}}"
  case "$1" in
    project)  write_settings "$2" "{\"permissions\":{\"allow\":[${THREE_RULES}],\"$3\":[\"$4\"]}}" ;;
    local)    printf '%s' "$body" > "$2/.claude/settings.local.json" ;;
    user)     mkdir -p "$HOME/.claude"; printf '%s' "$body" > "$HOME/.claude/settings.json" ;;
    cfgdir)   printf '%s' "$body" > "$CFGDIR/settings.json"; export CLAUDE_CONFIG_DIR="$CFGDIR" ;;
  esac
}
clear_places() { rm -rf "$HOME/.claude" "$CFGDIR/settings.json"; unset CLAUDE_CONFIG_DIR; }
for loc in project local user cfgdir; do
  for list in deny ask; do
    REPO="$(new_repo)"; write_settings "$REPO" "{\"permissions\":{\"allow\":[${THREE_RULES}]}}"
    place_rule "$loc" "$REPO" "$list" "Bash(gh pr merge:*)"
    run_check "$REPO"
    check "9.$loc.$list a $list rule in the $loc file refuses" "$(failed)" "nonzero"
    has "9.$loc.$list.a names the $list rule" "has a $list rule that covers gh pr merge: Bash(gh pr merge:*)" "$ERR"
    rm -rf "$REPO" "$ERR"; clear_places
    REPO="$(new_repo)"; write_settings "$REPO" "{\"permissions\":{\"allow\":[${THREE_RULES}]}}"
    place_rule "$loc" "$REPO" "$list" "Bash(git push:*)"
    run_check "$REPO"
    check "9.$loc.$list.c control: the same file with a rule for another command passes" "$RC" "0"
    rm -rf "$REPO" "$ERR"; clear_places
  done
done

# an unparseable settings file is a failure, in each place it can be
for loc in local user cfgdir; do
  REPO="$(new_repo)"; write_settings "$REPO" "{\"permissions\":{\"allow\":[${THREE_RULES}]}}"
  mkdir -p "$REPO/.claude"
  case "$loc" in
    local)  printf 'not json' > "$REPO/.claude/settings.local.json" ;;
    user)   mkdir -p "$HOME/.claude"; printf 'not json' > "$HOME/.claude/settings.json" ;;
    cfgdir) printf 'not json' > "$CFGDIR/settings.json"; export CLAUDE_CONFIG_DIR="$CFGDIR" ;;
  esac
  run_check "$REPO"
  check "10.$loc an unparseable $loc settings file refuses" "$(failed)" "nonzero"
  has "10.$loc.a says it cannot be parsed" "cannot be parsed as JSON" "$ERR"
  has "10.$loc.b says the owner decides, not sync" "the owner decides" "$ERR"
  lacks_sync() { assert_lacks "$1" 'run `concertino sync`' "$ERR"; }
  lacks_sync "10.$loc.c does not advise running sync"
  rm -rf "$REPO" "$ERR"; clear_places
done

# --- the merge script rule in settings.local.json, config on and off ----------
LOCAL_RULE='{"permissions":{"allow":["Bash(scripts/concertino/merge-pr.sh:*)"]}}'
REPO="$(new_repo)"
write_settings "$REPO" "$BOTH_RULES"
printf '%s' '{"agentMerge":{"enabled":false}}' > "$REPO/concertino.config.json"
printf '%s' "$LOCAL_RULE" > "$REPO/.claude/settings.local.json"
run_check "$REPO"
check "11.1 config off, the two older rules in settings.json and the merge rule in settings.local.json: passes" "$RC" "0"
rm -f "$REPO/.claude/settings.local.json"
run_check "$REPO"
check "11.2 the same without the local file fails (the rule only comes from there)" "$(failed)" "nonzero"
has "11.3 names the merge script rule" "missing permission rule: Bash(scripts/concertino/merge-pr.sh:*)" "$ERR"
has "11.4 config off: says to add it by hand in settings.local.json" "may go in .claude/settings.local.json" "$ERR"
if grep -qF 'run `concertino sync`' "$ERR"; then bad "11.5 config off: does not advise running sync" "advised sync"; else ok "11.5 config off: does not advise running sync"; fi
rm -rf "$REPO" "$ERR"

REPO="$(new_repo)"
write_settings "$REPO" "$BOTH_RULES"
printf '%s' '{"agentMerge":{"enabled":true}}' > "$REPO/concertino.config.json"
run_check "$REPO"
check "11.6 config on, merge rule missing: fails" "$(failed)" "nonzero"
has "11.7 config on: the fix is concertino sync" 'run `concertino sync` in the main checkout' "$ERR"
rm -rf "$REPO" "$ERR"

# the other two rules are not accepted from the local file
REPO="$(new_repo)"
write_settings "$REPO" '{"permissions":{"allow":[]}}'
printf '%s' "{\"permissions\":{\"allow\":[${THREE_RULES}]}}" > "$REPO/.claude/settings.local.json"
run_check "$REPO"
check "11.8 the two older rules in settings.local.json only do not count" "$(failed)" "nonzero"
has "11.9 names the owner's grant as missing" "missing permission rule: Bash(gh pr merge:*)" "$ERR"
rm -rf "$REPO" "$ERR"

# a missing settings.json says which fix applies
REPO="$(new_repo)"
printf '%s' '{"agentMerge":{"enabled":true}}' > "$REPO/concertino.config.json"
run_check "$REPO"
has "11.10 missing settings.json, config on: the fix is concertino sync" 'run `concertino sync` in the main checkout' "$ERR"
rm -rf "$REPO" "$ERR"

# a narrow rule that starts with gh pr merge still counts: a script's command
# cannot be put in front of an ask prompt, so refusing is the safe side
for narrow in 'Bash(gh pr merge 12 --squash)' 'Bash(gh pr merge --squash --match-head-commit abc)'; do
  for list in deny ask; do
    REPO="$(new_repo)"
    write_settings "$REPO" "{\"permissions\":{\"allow\":[${THREE_RULES}],\"${list}\":[\"${narrow}\"]}}"
    run_check "$REPO"
    check "12.$list a $list rule '$narrow' refuses" "$(failed)" "nonzero"
    rm -rf "$REPO" "$ERR"
  done
done

# no config file, or one that cannot be read, counts as agent-merge off: sync is
# not promised, so it is not advised
REPO="$(new_repo)"
write_settings "$REPO" "$BOTH_RULES"
run_check "$REPO"
check "13.1 no config file, merge rule missing: fails" "$(failed)" "nonzero"
if grep -qF 'run `concertino sync`' "$ERR"; then bad "13.2 no config file: sync is not advised" "advised sync"; else ok "13.2 no config file: sync is not advised"; fi
has "13.3 no config file: says to add it by hand" "may go in .claude/settings.local.json" "$ERR"
rm -rf "$REPO" "$ERR"

REPO="$(new_repo)"
write_settings "$REPO" "$BOTH_RULES"
printf '%s' '{ not json' > "$REPO/concertino.config.json"
run_check "$REPO"
check "13.4 unreadable config, merge rule missing: fails" "$(failed)" "nonzero"
if grep -qF 'run `concertino sync`' "$ERR"; then bad "13.5 unreadable config: sync is not advised" "advised sync"; else ok "13.5 unreadable config: sync is not advised"; fi
rm -rf "$REPO" "$ERR"

# --- CON-323: --stack ---------------------------------------------------------
FOUR_RULES="${THREE_RULES},\"Bash(scripts/concertino/merge-stack.sh:*)\""
run_stack() { ERR="$(mktemp)"; OUT="$("$SCRIPT" "$1" --stack 2>"$ERR")"; RC=$?; }

REPO="$(new_repo)"
write_settings "$REPO" "$ALL_RULES"
printf '%s' '{"agentMerge":{"enabled":true,"stacks":true}}' > "$REPO/concertino.config.json"
run_stack "$REPO"
check "14.1 --stack without the merge-stack.sh rule fails" "$(failed)" "nonzero"
has "14.2 names it" "missing permission rule: Bash(scripts/concertino/merge-stack.sh:*)" "$ERR"
has "14.3 stacks on: the fix is concertino sync" 'run `concertino sync` in the main checkout' "$ERR"
run_check "$REPO"
check "14.4 control: without --stack the same repo passes" "$RC" "0"
write_settings "$REPO" "{\"permissions\":{\"allow\":[${FOUR_RULES}]}}"
run_stack "$REPO"
check "14.5 with the rule it passes" "$RC" "0"
printf '%s' '{"permissions":{"allow":["Bash(scripts/concertino/merge-stack.sh:*)"]}}' > "$REPO/.claude/settings.local.json"
write_settings "$REPO" "$ALL_RULES"
run_stack "$REPO"
check "14.6 the rule may sit in settings.local.json" "$RC" "0"
rm -f "$REPO/.claude/settings.local.json"
for rule in 'Bash(gh stack merge:*)' 'Bash(gh stack merge 3 --squash)' 'Bash(gh api:*)' 'Bash(gh api -X PUT:*)' 'Bash(gh api -X PUT repos/o/r/pulls/9/merge-async)'; do
  for list in deny ask; do
    write_settings "$REPO" "{\"permissions\":{\"allow\":[${FOUR_RULES}],\"${list}\":[\"${rule}\"]}}"
    run_stack "$REPO"
    check "14.7 a $list rule '$rule' refuses with --stack" "$(failed)" "nonzero"
    run_check "$REPO"
    check "14.8 and changes nothing without it" "$RC" "0"
  done
done
write_settings "$REPO" "{\"permissions\":{\"allow\":[${FOUR_RULES}],\"deny\":[\"Bash(gh api repos:*)\",\"Bash(gh stack view:*)\"]}}"
run_stack "$REPO"
check "14.9 control: deny rules that cover neither pass" "$RC" "0"
rm -rf "$REPO" "$ERR"

echo "  $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
