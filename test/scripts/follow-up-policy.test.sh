#!/usr/bin/env bash
# CON-295: setup-worktree.sh refuses a parked ticket, end to end, and nothing is
# left behind. Every case drives the real `concertino sync` into a scratch
# consumer repo and then the repo's own rendered setup-worktree.sh. Linear is
# answered by an https stand-in and GitHub by a gh stand-in, so no tracker is
# reached. A local-files project has no policy (not supported yet): its setup is
# checked to be unchanged.
# Run: bash test/scripts/follow-up-policy.test.sh
set -uo pipefail

. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"
trap con181_cleanup_scratch EXIT

export NO_COLOR=1
unset FORCE_COLOR

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
. "$ROOT/test/scripts/lib/follow-up-fixture.sh"
. "$ROOT/test/scripts/lib/assert.sh" || exit 1
PASS=0; FAIL=0
ok()    { PASS=$((PASS+1)); echo "  ok   $1"; }
bad()   { FAIL=$((FAIL+1)); echo "  FAIL $1"; echo "       $2"; }
check() { if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected [$3] got [$2]"; fi; }
has()   { case "$2" in *"$3"*) ok "$1" ;; *) bad "$1" "[$3] not in: $2" ;; esac; }

echo "follow-up-policy: setup-worktree.sh (CON-295)"

# --- nothing is left behind, and the other ways a lookup can end ----------------
nothing_left() { # <label> <repo> <ticket>
  check "$1: no branch" "$(al_output_lines git -C "$2" branch --list 'feature/*')" "0"
  check "$1: no worktree" "$(al_output_lines git -C "$2" worktree list)" "1"
  check "$1: no event log" "$([ -e "$2/.concertino/runs/$3" ] && echo yes || echo no)" "no"
}

# A policy-off project is not restricted: a ticket with the parked label is accepted.
# The local-files project (no policy is supported there) and a github one.
for kind in local github; do
  OFF="$(fu_consumer "$kind" "")"
  id=CON-5; [ "$kind" = github ] && id=GH-5   # CON-308: a GitHub project takes issue ids alone
  fu_ticket "$OFF" "$id" 4 '[Follow-up, parked]'
  check "policy off ($kind): no policy file is rendered" "$([ -e "$OFF/scripts/concertino/follow-up-policy.json" ] && echo yes || echo no)" "no"
  fu_setup "$OFF" "$id" "feature/x/$id"
  check "policy off ($kind): a ticket with the parked label is accepted" "$?" "0"
  has "policy off ($kind): READY is printed" "$FU_OUT" "READY worktree="
  check "policy off ($kind): no dispatch text in the output" "$(printf '%s%s' "$FU_OUT" "$FU_ERR" | grep -c 'follow-up-policy')" "0"
done

# triage-followup.sh in a local-files project without the policy: small work with no overlap
# is `standalone`, as on base (no policy file, so no fold-in rule).
OFF="$(fu_consumer local "")"
OUT="$("$OFF/scripts/concertino/triage-followup.sh" description="rename a helper" files=zz-not-touched.js ac_relevant=no effort=small worktree="$OFF" base=main 2>&1)"
check "local, no policy: triage exits 0" "$?" "0"
check "local, no policy: small work with no overlap is standalone" "$(printf '%s' "$OUT" | grep -c 'recommendation:.*standalone')" "1"

# Linear, with the https stand-in: parked is refused; a failed lookup is refused; the label gone is accepted.
LIN="$(fu_consumer linear)"
STUB="$(mktemp -d)"
export CON295_HTTPS_STUB="$STUB/https.json" CON295_HTTPS_LOG="$STUB/https.log"
export NODE_OPTIONS="--require $ROOT/test/support/stub-https.cjs"
KEY="lin_api_INVENTED_9d8c7b6a5f4e"
answer() { printf '{"body":{"data":{"issue":{"identifier":"CON-5","priority":4,"parent":null,"labels":{"nodes":[%s],"pageInfo":{"hasNextPage":false}}},"issueLabels":{"nodes":[{"name":"parked"}]}}}}' "$1" > "$CON295_HTTPS_STUB"; }
answer '{"name":"Follow-up"},{"name":"parked"}'
LINEAR_API_KEY="$KEY" fu_setup "$LIN" CON-5 feature/x/CON-5
RC=$?
check "linear parked: setup exits non-zero" "$([ "$RC" -ne 0 ] && echo nonzero || echo "$RC")" "nonzero"
has "linear parked: says parked" "$FU_ERR" 'carries the label "parked"'
nothing_left "linear parked" "$LIN" CON-5
check "linear parked: the key is not in the output" "$(printf '%s%s' "$FU_ERR" "$FU_OUT" | grep -c "$KEY")" "0"

printf '{"status":500,"raw":"oops"}' > "$CON295_HTTPS_STUB"
LINEAR_API_KEY="$KEY" fu_setup "$LIN" CON-5 feature/x/CON-5
RC=$?
check "linear lookup fails (HTTP 500): setup exits non-zero" "$([ "$RC" -ne 0 ] && echo nonzero || echo "$RC")" "nonzero"
has "linear lookup fails: says the labels could not be read" "$FU_ERR" "could not read its labels"
nothing_left "linear lookup fails" "$LIN" CON-5

answer '{"name":"Follow-up"}'
env -u LINEAR_API_KEY bash -c '. "$0/test/scripts/lib/follow-up-fixture.sh"; fu_setup "$1" CON-5 feature/x/CON-5; echo "$?" > "$2/rc"; printf "%s" "$FU_ERR" > "$2/err"' "$ROOT" "$LIN" "$STUB"
check "linear without a key: setup exits non-zero" "$([ "$(cat "$STUB/rc")" -ne 0 ] && echo nonzero || echo zero)" "nonzero"
has "linear without a key: says so" "$(cat "$STUB/err")" "LINEAR_API_KEY is not set"
nothing_left "linear without a key" "$LIN" CON-5

LINEAR_API_KEY="$KEY" fu_setup "$LIN" CON-5 feature/x/CON-5
check "linear label gone: the same ticket is accepted" "$?" "0"
has "linear label gone: READY is printed" "$FU_OUT" "READY worktree="
unset NODE_OPTIONS CON295_HTTPS_STUB CON295_HTTPS_LOG

# GitHub, with the gh stand-in first on PATH, and GH_REPO set by the caller.
GHP="$(fu_consumer github)"
GHD="$(mktemp -d)"; mkdir -p "$GHD/bin"; cp "$ROOT/test/support/stub-gh.sh" "$GHD/bin/gh"; chmod +x "$GHD/bin/gh"
export CON295_GH_DIR="$GHD"
printf '{"number":5,"labels":[{"name":"parked"}]}' > "$GHD/out"; printf '0' > "$GHD/rc"
OLDPATH="$PATH"; export PATH="$GHD/bin:$PATH"
GH_REPO=someone/else fu_setup "$GHP" GH-5 feature/x/GH-5
RC=$?
check "github parked: setup exits non-zero, GH_REPO set by the caller or not" "$([ "$RC" -ne 0 ] && echo nonzero || echo "$RC")" "nonzero"
has "github parked: says parked" "$FU_ERR" 'carries the label "parked"'
nothing_left "github parked" "$GHP" GH-5
check "github parked: gh saw no GH_REPO" "$(grep -c '^GH_REPO=<unset>' "$GHD/log")" "1"
# git exports GIT_DIR into hooks. gh finds its repository through git, so it would read
# another repository's ticket 5. The stub answers "not parked" for that other repository.
printf '{"number":5,"labels":[]}' > "$GHD/out-redirected"
OTHER="$(mktemp -d)"; git init -q "$OTHER"
: > "$GHD/log"
GIT_DIR="$OTHER/.git" GIT_WORK_TREE="$OTHER" fu_setup "$GHP" GH-5 feature/x/GH-5
RC=$?
check "github parked with GIT_DIR set by the caller: setup exits non-zero" "$([ "$RC" -ne 0 ] && echo nonzero || echo "$RC")" "nonzero"
has "github parked with GIT_DIR set: says parked" "$FU_ERR" 'carries the label "parked"'
nothing_left "github parked with GIT_DIR set" "$GHP" GH-5
check "github parked with GIT_DIR set: gh saw no GIT_DIR" "$(grep -c '^GIT_DIR=<unset>' "$GHD/log")" "1"
check "github parked with GIT_DIR set: gh saw no GIT_WORK_TREE" "$(grep -c '^GIT_WORK_TREE=<unset>' "$GHD/log")" "1"
rm -f "$GHD/out-redirected"
printf '{"number":5,"labels":[]}' > "$GHD/out"
fu_setup "$GHP" GH-5 feature/x/GH-5
check "github label gone: the same ticket is accepted" "$?" "0"
export PATH="$OLDPATH"; unset CON295_GH_DIR

# A policy file the manifest lists but that is gone fails setup before anything exists.
LOST="$(fu_consumer github)"
rm "$LOST/scripts/concertino/follow-up-policy.json"
fu_setup "$LOST" GH-5 feature/x/GH-5
RC=$?
check "policy file lost: setup exits non-zero" "$([ "$RC" -ne 0 ] && echo nonzero || echo "$RC")" "nonzero"
has "policy file lost: names the missing path" "$FU_ERR" "follow-up-policy.json"
nothing_left "policy file lost" "$LOST" GH-5

echo "  $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
