#!/usr/bin/env bash
# Shell tests for CON-22's resolve-speed.sh — the runtime half of
# delivery-speed-presets. Run:
#   bash test/scripts/resolve-speed.test.sh
#
# Fixtures a rendered speeds.json (the shape `concertino sync` actually
# writes — see renderSpeedsJson() in lib/cli/render.js) and asserts resolution
# for fast/default/slow, including the explicit-model-override-beats-tier case
# and the unrecognized-speed / missing-tiers failure cases (design.md
# Decision 3 / tasks.md 2.6).
#
# SAFETY: everything runs against a throwaway scratch dir's own copy of
# resolve-speed.sh + speeds.json — never this checkout's own
# scripts/concertino/ (which is this repo's own, real, git-tracked one).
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
has()  { assert_str_has "$1" "$3" "$2"; }

echo "resolve-speed.sh (CON-22)"

if ! command -v jq >/dev/null 2>&1; then
  echo "  SKIP jq not found on PATH — resolve-speed.sh requires it"
  exit 0
fi

# A throwaway copy of resolve-speed.sh plus a fixtured speeds.json next to it,
# mirroring what `concertino sync` renders into a project's scripts/concertino/.
new_scripts() {
  local d; d="$(mktemp -d)"
  cp "$ROOT/core/scripts/resolve-speed.sh" "$d/"
  chmod +x "$d/resolve-speed.sh"
  cat > "$d/speeds.json" <<'JSON'
{
  "budgets": { "executionCycles": 3, "skepticDesignRounds": 3, "skepticFinalRounds": 2, "debugAttempts": 2 },
  "speeds": {
    "fast": {
      "budgets": { "executionCycles": 2, "skepticDesignRounds": 1 },
      "roleTiers": { "orchestrator": "standard", "executor": "cheap", "evaluator": "cheap", "skeptic": "capable", "auditor": "standard" }
    },
    "default": {
      "budgets": {},
      "roleTiers": { "orchestrator": "standard", "executor": "standard", "evaluator": "standard", "skeptic": "standard", "auditor": "standard" }
    },
    "slow": {
      "budgets": { "executionCycles": 5, "skepticDesignRounds": 5, "skepticFinalRounds": 3, "debugAttempts": 3 },
      "roleTiers": { "orchestrator": "capable", "executor": "capable", "evaluator": "capable", "skeptic": "capable", "auditor": "capable" },
      "secondFinalGateSkeptic": true,
      "evaluatorCleanWorktree": true
    }
  },
  "modelTiers": {
    "claude-code": { "cheap": "haiku", "standard": "sonnet", "capable": "opus" }
  },
  "models": {
    "claude-code": { "skeptic": "opus" }
  }
}
JSON
  printf '%s' "$d"
}

field() {
  # $1 = json, $2 = jq filter
  printf '%s' "$1" | jq -r "$2"
}

# --- fast: cheaper execution/evaluation, capable skeptic --------------------
SCRIPTS="$(new_scripts)"
OUT="$("$SCRIPTS/resolve-speed.sh" fast)"; RC=$?
check "a.1 exits zero"                    "$RC" "0"
check "a.1 speed"                         "$(field "$OUT" .speed)" "fast"
check "a.1 no harness or provider field"  "$(field "$OUT" '[has("harness"), has("provider")] | map(tostring) | join(",")')" "false,false"
check "a.1 budgets.executionCycles"       "$(field "$OUT" .budgets.executionCycles)" "2"
check "a.1 unmentioned budget falls back" "$(field "$OUT" .budgets.skepticFinalRounds)" "2"
check "a.1 executor -> cheap tier"        "$(field "$OUT" .models.executor)" "haiku"
check "a.1 skeptic -> EXPLICIT override, not capable tier (both happen to be opus, but via the override path)" \
                                           "$(field "$OUT" .models.skeptic)" "opus"
check "a.1 orchestrator -> standard tier" "$(field "$OUT" .models.orchestrator)" "sonnet"
check "a.1 secondFinalGateSkeptic false"  "$(field "$OUT" .secondFinalGateSkeptic)" "false"
# An older caller passes the harness as a second argument; it is not read.
check "a.1 a second argument changes nothing" "$("$SCRIPTS/resolve-speed.sh" fast claude-code)" "$OUT"
rm -rf "$SCRIPTS"

# --- explicit override beats tier, proven with a DIFFERING value -----------
# a.1's skeptic=opus is ambiguous (capable tier is also opus) — this fixture
# sets models.claude-code.evaluator to something the cheap tier would never
# produce, so a pass here can only mean the override path actually won.
SCRIPTS="$(new_scripts)"
node -e '
  const fs = require("fs");
  const p = process.argv[1];
  const j = JSON.parse(fs.readFileSync(p, "utf8"));
  j.models["claude-code"].evaluator = "sonnet";
  fs.writeFileSync(p, JSON.stringify(j));
' "$SCRIPTS/speeds.json"
OUT="$("$SCRIPTS/resolve-speed.sh" fast)"
check "a.2 explicit models.claude-code.evaluator beats fast's cheap tier" "$(field "$OUT" .models.evaluator)" "sonnet"
rm -rf "$SCRIPTS"

# --- slow: every role capable, both slow-only flags true --------------------
SCRIPTS="$(new_scripts)"
OUT="$("$SCRIPTS/resolve-speed.sh" slow)"
check "c.1 executor -> capable"              "$(field "$OUT" .models.executor)" "opus"
check "c.1 budgets.executionCycles raised"   "$(field "$OUT" .budgets.executionCycles)" "5"
check "c.1 secondFinalGateSkeptic true"      "$(field "$OUT" .secondFinalGateSkeptic)" "true"
check "c.1 evaluatorCleanWorktree true"      "$(field "$OUT" .evaluatorCleanWorktree)" "true"
rm -rf "$SCRIPTS"

# --- no speed argument -> "default" ----------------------------------------
SCRIPTS="$(new_scripts)"
OUT="$("$SCRIPTS/resolve-speed.sh" '')"
check "d.1 empty speed arg resolves default" "$(field "$OUT" .speed)" "default"
OUT2="$(env -u CLAUDECODE "$SCRIPTS/resolve-speed.sh")"
check "d.2 no args at all resolves default" "$(field "$OUT2" .speed)" "default"
check "d.2 and needs no runtime signal" "$(field "$OUT2" .models.executor)" "sonnet"
rm -rf "$SCRIPTS"

# --- unrecognized speed -----------------------------------------------------
SCRIPTS="$(new_scripts)"
ERR="$("$SCRIPTS/resolve-speed.sh" turbo 2>&1 1>/dev/null)"; RC=$?
check "g.1 unknown speed exits non-zero" "$RC" "1"
has   "g.1 unknown speed message names it" "$ERR" "unknown speed"
has   "g.1 unknown speed message names the bad value" "$ERR" "turbo"
rm -rf "$SCRIPTS"

# --- no modelTiers data ------------------------------------------------------
SCRIPTS="$(new_scripts)"
node -e '
  const fs = require("fs");
  const j = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
  delete j.modelTiers;
  fs.writeFileSync(process.argv[1], JSON.stringify(j));
' "$SCRIPTS/speeds.json"
ERR="$("$SCRIPTS/resolve-speed.sh" fast 2>&1 1>/dev/null)"; RC=$?
check "g.2 missing modelTiers exits non-zero" "$RC" "1"
has   "g.2 the message says what is missing" "$ERR" "modelTiers"
rm -rf "$SCRIPTS"

# --- missing speeds.json altogether -----------------------------------------
SCRIPTS="$(mktemp -d)"
cp "$ROOT/core/scripts/resolve-speed.sh" "$SCRIPTS/"
chmod +x "$SCRIPTS/resolve-speed.sh"
ERR="$("$SCRIPTS/resolve-speed.sh" fast 2>&1 1>/dev/null)"; RC=$?
check "h.1 missing speeds.json exits non-zero" "$RC" "1"
has   "h.1 missing speeds.json message says so" "$ERR" "speeds.json"
rm -rf "$SCRIPTS"

echo "  $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
