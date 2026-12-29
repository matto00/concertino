#!/usr/bin/env bash
# Shell tests for CON-24 (agent-merge-role): the fifth `auditor` role must be
# rendered into both harnesses, reported by doctor/diff when missing, and the
# `models["claude-code"].auditor` / `agentMerge.*` config fields must validate
# cleanly. (`models.auditor` was the pre-delivery-speed-presets (CON-22) flat
# shape — updated here to the per-harness, per-role shape that replaced it.)
#
# SAFETY: every invocation below runs against a throwaway --out directory,
# never this checkout's own scripts/concertino/ or .claude/.codex directories.
set -uo pipefail

# CON-181: scope every mktemp/mktemp -d call in this file to a scratch
# TMPDIR removed on exit -- see test/scripts/lib/tmp-scratch.sh.
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"
trap con181_cleanup_scratch EXIT

export NO_COLOR=1
unset FORCE_COLOR

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
# CON-335: doctor reads this fixture, never the real Claude Code config.
export CLAUDE_CONFIG_DIR="$(node "$ROOT/test/support/claude-config.js" "$CON181_SCRATCH_TMPDIR")"
PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); echo "  ok   $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  FAIL $1"; echo "       $2"; }
check(){ if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected [$3] got [$2]"; fi; }
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/assert.sh" || exit 1
has()  { assert_has "$@"; }
hasnt(){ assert_lacks "$@"; }

echo "auditor rendering (CON-24 agent-merge-role)"

# ===========================================================================
# (a) claude-code + codex: sync renders the auditor into both harnesses
# ===========================================================================
OUT="$(mktemp -d)"
node -e '
  const fs = require("fs");
  const cfg = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
  cfg.harnesses = ["claude-code", "codex"];
  cfg.models = { "claude-code": { auditor: "opus" } };
  cfg.agentMerge = { enabled: true, mergeMethod: "squash" };
  fs.writeFileSync(process.argv[2], JSON.stringify(cfg, null, 2));
' "$ROOT/config/examples/generic.json" "$OUT/concertino.config.json"

node "$ROOT/bin/concertino" sync --out="$OUT" --config="$OUT/concertino.config.json" > "$OUT/sync-out.txt" 2>&1
RC=$?
check "a.1 sync exits zero" "$RC" "0"

AUDITOR_MD="$OUT/.claude/agents/concertino-auditor.md"
[ -f "$AUDITOR_MD" ] && ok "a.2 concertino-auditor.md is written" || bad "a.2 concertino-auditor.md is written" "missing: $AUDITOR_MD"
has "a.3 auditor model resolved from models[\"claude-code\"].auditor" "model: opus" "$AUDITOR_MD"
has "a.4 auditor has its own tools: frontmatter" "tools:" "$AUDITOR_MD"
hasnt "a.5 auditor is not the skeptic's UI tool grant" "mcp__playwright__browser_navigate" "$AUDITOR_MD"

# CON-74: role bodies are no longer inlined into AGENTS.md — it carries an
# INDEX and each body is its own file, so a Codex turn pays for one role
# rather than all five. Assert both halves of that contract.
has "a.6 AGENTS.md indexes the auditor role file" ".codex/roles/concertino-auditor.md" "$OUT/AGENTS.md"
has "a.6b the auditor role body lives in its own file" "Auditor" "$OUT/.codex/roles/concertino-auditor.md"
has "a.7 AGENTS.md describes agent-merge as the seventh sequential stage" "Auditor" "$OUT/.codex/prompts/concertino-deliver.md"

AUDITOR_TOML="$OUT/.codex/agents/concertino-auditor.toml"
[ -f "$AUDITOR_TOML" ] && ok "a.8 concertino-auditor.toml (optional worker) is written" || bad "a.8 concertino-auditor.toml is written" "missing: $AUDITOR_TOML"

rm -rf "$OUT"

# ===========================================================================
# (b) doctor/diff report a missing concertino-auditor.md the same way a
#     missing concertino-skeptic.md would be
# ===========================================================================
OUT="$(mktemp -d)"
cp "$ROOT/config/examples/generic.json" "$OUT/concertino.config.json"
node "$ROOT/bin/concertino" sync --out="$OUT" > "$OUT/sync-out.txt" 2>&1
rm -f "$OUT/.claude/agents/concertino-auditor.md"

DOCTOR_OUT="$OUT/doctor-out.txt"
node "$ROOT/bin/concertino" doctor --out="$OUT" > "$DOCTOR_OUT" 2>&1
has "b.1 doctor names the missing auditor agent file" ".claude/agents/concertino-auditor.md" "$DOCTOR_OUT"
has "b.2 doctor tells the user how to fix it" "run \`concertino sync\`" "$DOCTOR_OUT"

DIFF_OUT="$OUT/diff-out.txt"
node "$ROOT/bin/concertino" diff --out="$OUT" > "$DIFF_OUT" 2>&1
has "b.3 diff reports the auditor file as new/changed" "concertino-auditor.md" "$DIFF_OUT"

rm -rf "$OUT"

# ===========================================================================
# (c) config schema / validate: agentMerge + models.auditor round-trip
# ===========================================================================
OUT="$(mktemp -d)"
node -e '
  const fs = require("fs");
  const cfg = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
  cfg.models = { "claude-code": { auditor: "sonnet" } };
  cfg.agentMerge = { enabled: true, mergeMethod: "merge" };
  fs.writeFileSync(process.argv[2], JSON.stringify(cfg, null, 2));
' "$ROOT/config/examples/generic.json" "$OUT/concertino.config.json"

VALIDATE_OUT="$OUT/validate-out.txt"
node "$ROOT/bin/concertino" validate --out="$OUT" > "$VALIDATE_OUT" 2>&1
RC=$?
check "c.1 validate exits zero with agentMerge + models[\"claude-code\"].auditor set" "$RC" "0"
has "c.2 validate reports the auditor model" "auditor" "$VALIDATE_OUT"

rm -rf "$OUT"

# ===========================================================================
# (d) CON-236: the merge goes through merge-pr.sh and BASE-MOVED is handled by
#     the orchestrator, in every harness that renders the roles
# ===========================================================================
OUT="$(mktemp -d)"
node -e '
  const fs = require("fs");
  const cfg = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
  cfg.harnesses = ["claude-code", "codex", "opencode"];
  cfg.agentMerge = { enabled: true, mergeMethod: "squash" };
  fs.writeFileSync(process.argv[2], JSON.stringify(cfg, null, 2));
' "$ROOT/config/examples/generic.json" "$OUT/concertino.config.json"
node "$ROOT/bin/concertino" sync --out="$OUT" --config="$OUT/concertino.config.json" > "$OUT/sync-out.txt" 2>&1
check "d.0 sync exits zero for all three harnesses" "$?" "0"

for pair in \
  ".claude/agents/concertino-auditor.md:.claude/agents/concertino-orchestrator.md" \
  ".codex/roles/concertino-auditor.md:.codex/roles/concertino-orchestrator.md" \
  ".opencode/agents/concertino-auditor.md:.opencode/agents/concertino-orchestrator.md"; do
  A="$OUT/${pair%%:*}"; O="$OUT/${pair##*:}"; H="${pair%%/*}"
  [ -f "$A" ] && [ -f "$O" ] || { bad "d.1 $H role files exist" "missing $A or $O"; continue; }
  has "d.1 $H auditor runs merge-pr.sh with the audited head" 'scripts/concertino/merge-pr.sh "$TICKET_ID"' "$A"
  hasnt "d.2 $H auditor has no bare gh pr merge command to type" 'gh pr merge "$BRANCH"' "$A"
  hasnt "d.3 $H auditor no longer reconciles a BEHIND branch" 'auto-reconciled once' "$A"
  has "d.4 $H auditor knows BASE-MOVED" 'BASE-MOVED' "$A"
  has "d.5 $H auditor counts re-runs, three in total" '3 runs in total' "$A"
  has "d.6 $H auditor handles RACED" 'RACED' "$A"
  has "d.7 $H orchestrator handles BASE-MOVED with --update-base" '"<branch>" --update-base' "$O"
  has "d.8 $H orchestrator bounds it with BASE_UPDATES" 'BASE_UPDATES' "$O"
  has "d.9 $H orchestrator offers update-again,human-merge,halt" 'update-again,human-merge,halt' "$O"
  hasnt "d.10 $H orchestrator no longer says the script reconciles BEHIND" 'BEHIND auto-reconcile' "$O"
  hasnt "d.11 $H no unresolved template token in the auditor" '{{' "$A"
  # CON-236 cycle 2
  REV_LINE="$(grep -n -m1 -F 'git rev-parse HEAD' "$A" | cut -d: -f1)"
  AC_LINE="$(grep -n -m1 -F '### 4. Acceptance criteria' "$A" | cut -d: -f1)"
  check "d.12 $H the head is recorded before the acceptance-criteria trace" "$([ -n "$REV_LINE" ] && [ -n "$AC_LINE" ] && [ "$REV_LINE" -lt "$AC_LINE" ] && echo before || echo "not-before ($REV_LINE vs $AC_LINE)")" "before"
  has "d.13 $H the recorded head is never read again" 'never read it again' "$A"
  check "d.14 $H could not fetch is a BLOCKER in both places" "$([ "$(grep -c 'could not fetch' "$A")" -ge 2 ] && echo yes || echo no)" "yes"
  has "d.15 $H the re-run count never restarts" 'The count never restarts.' "$A"
  has "d.16 $H a third timeout says the merge may have happened" 'it may have merged' "$A"
  hasnt "d.17 $H the permission grant is not a second BLOCKER rule" 'permission grant being absent' "$A"
  hasnt "d.18 $H orchestrator gives one limit, not the third BASE-MOVED" 'the third `BASE-MOVED`' "$O"
  has "d.19 $H orchestrator: three updates, the fourth goes to a human" 'the fourth `BASE-MOVED`' "$O"
  has "d.20 $H orchestrator: the escalation names the rounds and the commits" 'names the number of rounds' "$O"
  STEP7_LINE="$(grep -n -m1 -E -- '^ *scripts/concertino/check-pr-mergeable\.sh "\$WORKTREE_PATH" "<branch>" --update-base' "$O" | cut -d: -f1)"
  S7A_LINE="$(grep -n -m1 -F '7a. **Post the PR link' "$O" | cut -d: -f1)"
  check "d.21 $H step 7 itself calls check-pr-mergeable.sh with --update-base" "$([ -n "$STEP7_LINE" ] && [ "$STEP7_LINE" -lt "$S7A_LINE" ] && echo yes || echo "no ($STEP7_LINE vs $S7A_LINE)")" "yes"
  hasnt "d.22 $H orchestrator no longer says the flag is for that path only" 'only on that path' "$O"
  hasnt "d.23 $H orchestrator no longer says the script only reads" 'the script only reads' "$O"
  has "d.24 $H orchestrator: RACED look is bounded to 3 rounds" 'at most 3 rounds' "$O"
  # CON-184: the "Long commands" section names `gh pr checks --watch` in its
  # command list; that is not a way to check a base commit, so leave it out.
  awk '/^## /{skip = ($0 == "## Long commands")} !skip' "$O" > "$OUT/orchestrator-no-long.md"
  hasnt "d.25 $H orchestrator: no gh pr checks for a base commit" 'gh pr checks' "$OUT/orchestrator-no-long.md"
  has "d.26 $H orchestrator: RACE-CHECK unknown has its own text" 'RACE-CHECK unknown' "$O"
  has "d.27 $H orchestrator: reports no CI on that commit as such" 'no CI on that commit' "$O"
  has "d.28 $H orchestrator: ESCALATE after a possible merge checks the PR first" "check the PR's state first" "$O"
  has "d.28b $H orchestrator: a PR found merged goes to the human for Phase 4" "ask for the go-ahead" "$O"
  # skeptic-final-1 CR 1 and 2
  hasnt "d.36 $H auditor: running CI and a lagging base are not a fact for a human" 'still running, branch behind base' "$A"
  hasnt "d.37 $H auditor: guardrail no longer files a behind branch under ESCALATE" 'CI red, branch behind' "$A"
  hasnt "d.38 $H auditor: no 'branch behind' sentence left at all" 'branch behind' "$A"
  has "d.39 $H auditor: a moved base is BASE-MOVED, never ESCALATE" 'is `BASE-MOVED`, never `ESCALATE`' "$A"
  has "d.40 $H auditor: names its own handling for exits 3, 4 and 6" 'a stale head (exit 4' "$A"
  has "d.41 $H auditor: an already merged or closed PR is named, not a base move" 'already `MERGED` or `CLOSED`' "$A"
  has "d.42 $H orchestrator: an already merged PR is told to the human, no --update-base again" 'already `MERGED` or `CLOSED`' "$O"
  has "d.43 $H orchestrator: a CLOSED, unmerged PR is not a Phase 4" 'leave the worktree and the branch alone: no Phase 4' "$O"
  has "d.44 $H orchestrator: merged at another head is not a clean merge" 'it is not a' "$O"
  has "d.45 $H orchestrator: names the head other than the audited one" 'merged at another' "$O"
  has "d.46 $H auditor: merged at another head is an ESCALATE, not a MERGE" 'not at the audited head" (exit 1) is `ESCALATE`' "$A"
  has "d.47 $H auditor: only a third PENDING is an ESCALATE" 'only a third `PENDING` is an `ESCALATE`' "$A"
done
SR="$ROOT/core/scripts/README.md"
hasnt "d.29 scripts README: no false 'only reads' (flag bullet)" 'Without the flag the script only reads' "$SR"
hasnt "d.30 scripts README: no false 'reads only' (table row)" 'reads only unless' "$SR"
CR="$ROOT/docs/config-reference.md"
has "d.31 config reference names --disallowedTools as unseen" '--disallowedTools' "$CR"
has "d.32 config reference names autoMode rules as unseen" 'autoMode' "$CR"
has "d.33 config reference: per-run use adds the rule to settings.local.json" '`Bash(scripts/concertino/merge-pr.sh:*)` once to' "$CR"
has "d.34 config reference: finish or restart lanes running during a sync" 'or restart such lanes' "$CR"
has "d.35 config reference: old role text still merges the old way" 'still merges the old way' "$CR"
rm -rf "$OUT"

echo "  $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
