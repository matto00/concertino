#!/usr/bin/env bash
# Shell tests for setup-worktree.sh's arguments, READY contract, run.start
# fields and port derivation. Run:
#   bash test/scripts/setup-worktree-args.test.sh
#
# SAFETY: runs against throwaway copies of setup-worktree.sh + emit-event.sh in
# a scratch dir, invoked inside a freshly created scratch git repo — never this
# checkout's own repo or its scripts/concertino/.
set -uo pipefail

# CON-181: scope every mktemp/mktemp -d call in this file to a scratch
# TMPDIR removed on exit -- see test/scripts/lib/tmp-scratch.sh.
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"
trap con181_cleanup_scratch EXIT

export NO_COLOR=1
unset FORCE_COLOR

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); echo "  ok   $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  FAIL $1"; echo "       $2"; }
check(){ if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected [$3] got [$2]"; fi; }
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/assert.sh" || exit 1
# $1 = label, $2 = haystack string, $3 = needle
has_str()   { assert_str_has "$1" "$3" "$2"; }
lacks_str() { assert_str_lacks "$1" "$3" "$2"; }

echo "setup-worktree.sh arguments and output"

# A throwaway copy of the scripts under test, with resolve-speed.sh and a
# fixtured speeds.json, since setup-worktree.sh resolves the speed
# unconditionally. CON-253: it also requires the render manifest.
new_scripts() {
  local d; d="$(mktemp -d)"
  cp "$ROOT/core/scripts/setup-worktree.sh" "$d/"
  cp "$ROOT/core/scripts/emit-event.sh" "$d/"
  cp "$ROOT/core/scripts/resolve-speed.sh" "$d/"
  mkdir -p "$d/lib"
  cp "$ROOT/core/scripts/lib/git-child-env.sh" "$d/lib/"
  cp "$ROOT/core/scripts/lib/now-ms.sh" "$d/lib/"
  cp "$ROOT/core/scripts/lib/worktree-packages.sh" "$d/lib/"
  cp "$ROOT"/core/scripts/lib/ticket-id.{sh,cjs} "$d/lib/"
  chmod +x "$d/resolve-speed.sh"
  printf '{"rendered":[]}\n' > "$d/.instrumentation-manifest.json"
  cat > "$d/speeds.json" <<'JSON'
{
  "budgets": { "executionCycles": 3, "skepticDesignRounds": 3, "skepticFinalRounds": 2, "debugAttempts": 2 },
  "speeds": {
    "default": { "budgets": {}, "roleTiers": { "orchestrator": "standard", "executor": "standard", "evaluator": "standard", "skeptic": "standard", "auditor": "standard" } }
  },
  "modelTiers": { "claude-code": { "cheap": "haiku", "standard": "sonnet", "capable": "opus" } },
  "models": { "claude-code": {} }
}
JSON
  printf '%s' "$d"
}

# A fresh scratch git repo with a "main" branch and one commit, standing in
# for the REPO_ROOT setup-worktree.sh operates against.
new_repo() {
  local d; d="$(mktemp -d)"
  git -C "$d" init -q -b main
  git -C "$d" -c user.email=t@t.test -c user.name=t commit -q --allow-empty -m init
  printf '%s' "$d"
}

# setup <scripts> <repo> <args...> -> stdout; stderr is left in $repo/.stderr
setup() {
  local scripts="$1" repo="$2"; shift 2
  ( cd "$repo" && "$scripts/setup-worktree.sh" "$@" ) 2>"$repo/.stderr"
}

run_field() {
  # $1 = repo, $2 = ticket, $3 = event field name. Empty only when the repo
  # exists and has no log yet.
  al_or_absent "$1" "$1/.concertino/runs/$2/events.jsonl" "" al_run node -e '
    const fs = require("fs");
    const lines = fs.readFileSync(process.argv[1], "utf8").trim().split("\n");
    const line = lines.map(l => JSON.parse(l)).find(e => e.kind === "run.start");
    console.log(line ? String(line[process.argv[2]]) : "<no run.start event>");
  ' "$1/.concertino/runs/$2/events.jsonl" "$3"
}

# --- SPEED threads through to READY and run.start ---------------------------
SCRIPTS="$(new_scripts)"
REPO="$(new_repo)"
READY="$(setup "$SCRIPTS" "$REPO" TEST-201 feat/201 default)"
has_str "c.1 READY carries speed=" "$READY" "READY speed=default"
has_str "c.1 READY carries budgets=" "$READY" "READY budgets={"
has_str "c.1 READY carries models=" "$READY" "READY models={"
check "c.1 run.start carries speed=default" "$(run_field "$REPO" TEST-201 speed)" "default"
has_str "c.1 run.start carries models JSON" "$(run_field "$REPO" TEST-201 models)" "orchestrator"
lacks_str "c.1 READY carries no harness" "$READY" "READY harness"
lacks_str "c.1 READY carries no provider" "$READY" "READY provider"
check "c.1 run.start carries no harness" "$(run_field "$REPO" TEST-201 harness)" "undefined"
check "c.1 run.start carries no provider" "$(run_field "$REPO" TEST-201 provider)" "undefined"
setup "$SCRIPTS" "$REPO" TEST-202 feat/202 >/dev/null
check "c.2 omitted SPEED resolves default" "$(run_field "$REPO" TEST-202 speed)" "default"
rm -rf "$SCRIPTS" "$REPO"

# --- the old harness argument ------------------------------------------------
# An orchestrator prompt rendered before CON-330 passes a 4th argument.
SCRIPTS="$(new_scripts)"
REPO="$(new_repo)"
READY="$(setup "$SCRIPTS" "$REPO" TEST-301 feat/301 default claude-code)"; RC=$?
check "d.1 a 4th argument of claude-code is accepted" "$RC" "0"
has_str "d.1 and said to be ignored on stderr" "$(cat "$REPO/.stderr")" "ignoring the harness argument 'claude-code'"
check "d.1 and it is not read as stack members" "$(run_field "$REPO" TEST-301 stack)" "undefined"
setup "$SCRIPTS" "$REPO" TEST-303 feat/303 default "" >/dev/null; RC=$?
check "d.2 an empty 4th argument is accepted" "$RC" "0"
setup "$SCRIPTS" "$REPO" TEST-302 feat/302 default codex >/dev/null; RC=$?
check "d.3 any other 4th argument fails" "$RC" "1"
has_str "d.3 FAIL says only a stack id takes it" "$(cat "$REPO/.stderr")" "only a STACK-<n> id takes members"
check "d.3 no branch was created" "$(git -C "$REPO" show-ref --verify --quiet refs/heads/feat/302; echo $?)" "1"
check "d.3 no worktree dir was created" "$([ -e "$REPO/.concertino/worktrees/feat/302" ] && echo present || echo absent)" "absent"
setup "$SCRIPTS" "$REPO" STACK-1 stack/STACK-1/work default claude-code >/dev/null; RC=$?
check "d.4 for a stack id claude-code is still not a member" "$RC" "1"
has_str "d.4 FAIL names the invalid member" "$(cat "$REPO/.stderr")" "invalid stack member 'claude-code'"
rm -rf "$SCRIPTS" "$REPO"

# ===========================================================================
# (e) CON-67 — port derivation folds a team-prefix hash into the offset so
#     same-numbered tickets from different teams (CON-55 vs HEL-55) never
#     collide. setup-worktree.sh and lib/ui/screens/launchplan.js's
#     derivePorts() are deliberate duplicates of the same arithmetic — this
#     section computes both and asserts they agree, so they can never drift
#     apart silently.
# ===========================================================================

ready_ports() {
  # $1 = captured READY output -> "dev_port backend_port"
  printf '%s %s' \
    "$(printf '%s\n' "$1" | sed -n 's/^READY dev_port=//p')" \
    "$(printf '%s\n' "$1" | sed -n 's/^READY backend_port=//p')"
}

js_ports() {
  # $1 = ticket id -> "devPort backendPort" per lib/ui/screens/launchplan.js
  node -e '
    const { derivePorts } = require(process.argv[1]);
    const p = derivePorts(process.argv[2], { frontendBase: 5173, backendBase: 8080 });
    console.log(p.devPort + " " + p.backendPort);
  ' "$ROOT/lib/ui/screens/launchplan.js" "$1"
}

SCRIPTS="$(new_scripts)"
REPO="$(new_repo)"
READY_CON="$(setup "$SCRIPTS" "$REPO" CON-55 feat/con-55 default)"
READY_HEL="$(setup "$SCRIPTS" "$REPO" HEL-55 feat/hel-55 default)"
CON_PORTS="$(ready_ports "$READY_CON")"
HEL_PORTS="$(ready_ports "$READY_HEL")"
check "e.1 setup-worktree.sh agrees with derivePorts() for CON-55" "$CON_PORTS" "$(js_ports CON-55)"
check "e.1 setup-worktree.sh agrees with derivePorts() for HEL-55" "$HEL_PORTS" "$(js_ports HEL-55)"
if [ -n "$CON_PORTS" ] && [ "$CON_PORTS" != "$HEL_PORTS" ]; then
  ok "e.2 CON-55 and HEL-55 derive different ports"
else
  bad "e.2 CON-55 and HEL-55 derive different ports" "CON [$CON_PORTS] vs HEL [$HEL_PORTS]"
fi
# Re-running the same ticket (worktree reuse path) must reuse its ports.
READY_CON2="$(setup "$SCRIPTS" "$REPO" CON-55 feat/con-55 default)"
check "e.3 rerun of CON-55 reuses the same ports" "$(ready_ports "$READY_CON2")" "$CON_PORTS"
rm -rf "$SCRIPTS" "$REPO"

echo "  $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
