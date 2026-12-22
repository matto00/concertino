#!/usr/bin/env bash
# CON-142: the renderer selftest. A REAL `concertino sync` (never --dry-run) of
# config/examples/helio.json into a scratch directory, with assertions on the
# files it wrote (test/scripts/lib/selftest-assert.js). The red cases feed the
# same check broken input, on copies, and require it to fail for that reason.
#
# Run: npm run test:selftest   (or: bash test/scripts/selftest.test.sh)
set -uo pipefail

# CON-181: scope every mktemp/mktemp -d call in this file to a scratch
# TMPDIR removed on exit -- see test/scripts/lib/tmp-scratch.sh.
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"
trap con181_cleanup_scratch EXIT

export NO_COLOR=1
unset FORCE_COLOR

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
CONFIG="$ROOT/config/examples/helio.json"
PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); echo "  ok   $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  FAIL $1"; printf '%s\n' "$2" | sed 's/^/       /'; }

echo "selftest.test.sh (CON-142: real sync of the helio example, asserted)"

# check <core-dir> <config> -> syncs into a fresh directory, then asserts.
# HOME is a scratch directory so nothing user-level is read or written.
check() {
  local run; run="$(mktemp -d)"
  mkdir "$run/home" "$run/out"
  if ! (cd "$run" && HOME="$run/home" node "$ROOT/bin/concertino" sync \
        --core="$1" --config="$2" --out="$run/out" > "$run/sync.log" 2>&1); then
    echo "FAIL [sync] concertino sync exited non-zero"
    tail -n 5 "$run/sync.log"
    return 1
  fi
  node "$ROOT/test/scripts/lib/selftest-assert.js" "$run/out" "$1" "$2"
}

if result="$(check "$ROOT/core" "$CONFIG" 2>&1)"; then
  ok "helio example renders: $result"
else
  bad "helio example renders" "$result"
fi

# red <name> <assertion-id> <core-dir> <config>: the check must fail, on that
# assertion and no other, so a case cannot pass for an unrelated reason.
red() {
  local result status ids
  result="$(check "$3" "$4" 2>&1)"; status=$?
  ids="$(printf '%s\n' "$result" | sed -n 's/^FAIL \[\([a-z-]*\)\].*/\1/p' | sort -u | tr '\n' ' ')"
  if [ "$status" -ne 0 ] && [ "$ids" = "$2 " ]; then
    ok "$1 -> $(printf '%s\n' "$result" | head -n 1)"
  else
    bad "$1" "expected only [$2], got status $status:
$result"
  fi
}

broken_core() { local d; d="$(mktemp -d)"; cp -R "$ROOT/core/." "$d/"; echo "$d"; }

d="$(broken_core)"
printf '\n{{block:noSuchBlock}}\n' >> "$d/roles/executor.md"
red "unknown block in a role template" token "$d" "$CONFIG"

d="$(broken_core)"
printf '\n{{var:project.nmae}}\n' >> "$d/roles/executor.md"
red "misspelt var in a role template" empty-var "$d" "$CONFIG"

# Truncated, not removed: a missing role already makes sync itself fail.
d="$(broken_core)"
printf '# Skeptic for {{var:project.name}}\n' > "$d/roles/skeptic.md"
red "role source truncated" size "$d" "$CONFIG"

# edited_config <js> -> a copy of the helio config with that edit applied to `c`.
edited_config() {
  local f; f="$(mktemp)"
  node -e '
    const fs = require("fs");
    const c = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
    new Function("c", process.argv[3])(c);
    fs.writeFileSync(process.argv[2], JSON.stringify(c));
  ' "$CONFIG" "$f" "$1"
  echo "$f"
}

# The sync accepts each of these configs and exits 0.
red "config without commitTrailer" pinned "$ROOT/core" "$(edited_config 'delete c.commitTrailer')"
red "config with another frontend port base" pinned "$ROOT/core" \
  "$(edited_config 'c.worktree.ports.frontendBase = 6000')"
red "config that changes the guard hook" hooks "$ROOT/core" \
  "$(edited_config 'c.agentGuard = { refuseInPlaceEdits: false }')"

echo "  $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
