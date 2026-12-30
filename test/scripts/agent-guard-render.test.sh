#!/usr/bin/env bash
# CON-261: end to end. A real `concertino sync` into a throwaway project whose
# settings already hold hooks; the exact rendered command string is run with
# CLAUDE_PROJECT_DIR set to that project and fed hook payloads on stdin.
#
# SAFETY: every invocation renders into a mktemp --out directory. Nothing here
# touches this checkout's own .claude/, and every env file below is an invented
# value in a temp directory.
set -uo pipefail

. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"
trap con181_cleanup_scratch EXIT

export NO_COLOR=1
unset FORCE_COLOR

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); echo "  ok   $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  FAIL $1"; echo "       $2"; }
check(){ if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected [$3] got [$2]"; fi; }

echo "agent guard, rendered and run (CON-261)"

OUT="$(mktemp -d)"
# Fingerprint of this checkout's own settings file, so 6.1 can prove the tests never write it.
REPO_SETTINGS_BEFORE="$(cksum < "$ROOT/.claude/settings.json" 2>/dev/null || echo absent)"
node -e '
  const fs = require("fs");
  const cfg = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
  cfg.harnesses = ["claude-code", "codex", "opencode"];
  fs.writeFileSync(process.argv[2], JSON.stringify(cfg, null, 2));
' "$ROOT/config/examples/generic.json" "$OUT/concertino.config.json"

mkdir -p "$OUT/.claude"
node -e '
  const s = { permissions: { allow: ["Bash(npm test:*)"] },
    hooks: { PreToolUse: [{ matcher: "Edit", hooks: [{ type: "command", command: "echo foreign" }] }],
             SessionEnd: [{ matcher: "", hooks: [{ type: "command", command: "echo end" }] }] } };
  require("fs").writeFileSync(process.argv[1], JSON.stringify(s, null, 2) + "\n");
' "$OUT/.claude/settings.json"
cp "$OUT/.claude/settings.json" "$OUT/original-settings.json"

node "$ROOT/bin/concertino" sync --out="$OUT" --config="$OUT/concertino.config.json" > "$OUT/sync1.txt" 2>&1
check "1.1 first sync exits zero" "$?" "0"

# --- the exact rendered command string -----------------------------------------
CMD="$(node -e '
  const s = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
  const hs = [];
  for (const g of s.hooks.PreToolUse) for (const h of g.hooks) if (h.command.includes("scripts/concertino/agent-guard.cjs")) hs.push(h.command);
  if (hs.length !== 1) process.exit(3);
  process.stdout.write(hs[0]);
' "$OUT/.claude/settings.json")"
check "1.2 exactly one guard command is wired" "$([ -n "$CMD" ] && echo yes || echo no)" "yes"
check "1.3 the foreign hooks survive" "$(grep -c 'echo foreign' "$OUT/.claude/settings.json")|$(grep -c 'echo end' "$OUT/.claude/settings.json")" "1|1"

run_hook() {  # $1 = tool name, $2 = JSON tool_input; prints exit code, leaves stderr in $OUT/err.txt
  local payload
  payload="$(node -e 'process.stdout.write(JSON.stringify({tool_name: process.argv[1], tool_input: JSON.parse(process.argv[2]), cwd: process.argv[3]}))' "$1" "$2" "$OUT")"
  printf '%s' "$payload" | CLAUDE_PROJECT_DIR="$OUT" sh -c "$CMD" 2>"$OUT/err.txt" >"$OUT/stdout.txt"
  echo $?
}

check "2.1 cat of an env file is refused (exit 2)"      "$(run_hook Bash '{"command":"cat backend/.env"}')" "2"
check "2.2 the refusal names the rule"                  "$(grep -c 'env-file-read' "$OUT/err.txt")" "1"
check "2.3 the refusal tells the agent to park"         "$(grep -ci 'park' "$OUT/err.txt")" "1"
check "2.4 grep of a setting in an env file is refused" "$(run_hook Bash '{"command":"grep DATABASE_URL backend/.env"}')" "2"
check "2.5 Read of an env file is refused"              "$(run_hook Read '{"file_path":"backend/.env"}')" "2"
check "2.6 the example file is allowed"                 "$(run_hook Bash '{"command":"cat backend/.env.example"}')" "0"
check "2.7 Read of the example file is allowed"         "$(run_hook Read '{"file_path":"backend/.env.example"}')" "0"
check "2.8 env VAR=x cmd is allowed"                    "$(run_hook Bash '{"command":"env NODE_ENV=test npm test"}')" "0"
check "2.9 process environ is refused"                  "$(run_hook Bash '{"command":"cat /proc/$PID/environ | grep X"}')" "2"
check "2.10 bare env is refused"                        "$(run_hook Bash '{"command":"env"}')" "2"
check "2.11 the concertino env file is refused"         "$(run_hook Bash '{"command":"cat scripts/concertino/.concertino.env"}')" "2"
check "2.12 sed -i is refused for the executor (by the flag the render carries)" \
  "$(printf '%s' '{"tool_name":"Bash","tool_input":{"command":"sed -i s/a/b/ f"},"agent_type":"concertino-executor","cwd":"'"$OUT"'"}' | CLAUDE_PROJECT_DIR="$OUT" sh -c "$CMD" >/dev/null 2>&1; echo $?)" "2"
check "2.13 a malformed payload is refused"            "$(printf 'not json' | CLAUDE_PROJECT_DIR="$OUT" sh -c "$CMD" >/dev/null 2>&1; echo $?)" "2"

# --- a script that sources an invented .concertino.env still runs ---------------------
printf "FAKE_VALUE='invented-abc'\n" > "$OUT/scripts/concertino/.concertino.env"
cat > "$OUT/scripts/concertino/fake-source.sh" <<'SCRIPT'
#!/usr/bin/env bash
. "$(cd "$(dirname "$0")" && pwd)/.concertino.env"
echo "ran with ${#FAKE_VALUE} characters"
SCRIPT
chmod +x "$OUT/scripts/concertino/fake-source.sh"
check "3.1 the guard allows the sanctioned script path" "$(run_hook Bash '{"command":"scripts/concertino/fake-source.sh"}')" "0"
check "3.2 the script still runs and sources its env file" "$(cd "$OUT" && scripts/concertino/fake-source.sh)" "ran with 12 characters"
check "3.3 env-keys.cjs is allowed and prints key names only" \
  "$(run_hook Bash '{"command":"node scripts/concertino/env-keys.cjs scripts/concertino/.concertino.env"}')|$(cd "$OUT" && node scripts/concertino/env-keys.cjs scripts/concertino/.concertino.env)" "0|FAKE_VALUE"

# --- idempotence -------------------------------------------------------------------------
rm -f "$OUT/scripts/concertino/fake-source.sh"
FILES=".claude/settings.json .codex/hooks.json .opencode/plugins/concertino-agent-guard.js"
BEFORE="$(cd "$OUT" && cat $FILES | cksum)"
node "$ROOT/bin/concertino" sync --out="$OUT" --config="$OUT/concertino.config.json" > "$OUT/sync2.txt" 2>&1
check "4.1 second sync exits zero" "$?" "0"
check "4.2 second sync leaves the three files byte-identical" "$(cd "$OUT" && cat $FILES | cksum)" "$BEFORE"
check "4.3 the guard appears once in settings.json" "$(grep -c 'scripts/concertino/agent-guard.cjs' "$OUT/.claude/settings.json")" "1"

# --- disable and compare with the original ------------------------------------------------
node -e '
  const fs = require("fs");
  const cfg = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
  cfg.agentGuard = { enabled: false };
  cfg.costTracking = { tokens: false };
  fs.writeFileSync(process.argv[1], JSON.stringify(cfg, null, 2));
' "$OUT/concertino.config.json"
node "$ROOT/bin/concertino" sync --out="$OUT" --config="$OUT/concertino.config.json" > "$OUT/sync3.txt" 2>&1
check "5.1 disabled sync exits zero" "$?" "0"
check "5.2 settings.json is byte-identical to the original" "$(cmp -s "$OUT/.claude/settings.json" "$OUT/original-settings.json" && echo same || echo different)" "same"
check "5.3 the Codex hooks file is gone" "$([ -e "$OUT/.codex/hooks.json" ] && echo present || echo gone)" "gone"
check "5.4 the OpenCode plugin is gone" "$([ -e "$OUT/.opencode/plugins/concertino-agent-guard.js" ] && echo present || echo gone)" "gone"

# --- this checkout's own settings are never written by these tests -------------------------------
check "6.1 the repo's own settings file is unchanged by these tests" "$(cksum < "$ROOT/.claude/settings.json" 2>/dev/null || echo absent)" "$REPO_SETTINGS_BEFORE"

echo "  $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
