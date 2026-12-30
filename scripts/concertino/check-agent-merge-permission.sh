#!/usr/bin/env bash
# concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/check-agent-merge-permission.sh (the next sync overwrites local edits)
set -uo pipefail

# ===========================================================================
# check-agent-merge-permission.sh — deterministic check for the Claude Code
# permission grant `agentMerge.enabled: true` requires (CON-88).
#
# Usage:
#   check-agent-merge-permission.sh <WORKTREE_PATH>
#
# `agentMerge.enabled: true` alone is not evidence Claude Code's auto-mode
# permission classifier can see — the classifier only reads the harness's
# own permission surface, `.claude/settings.json`. `concertino sync`
# maintains the grant there (lib/cli/emit.js's emitClaude); this script is
# the deterministic checker both `concertino doctor`/`concertino validate`
# (lib/config.js's checkAgentMergePermission) and the orchestrator's
# pre-auditor-spawn check (core/roles/orchestrator.md,
# {{block:agentMergePermissionCheck}}) call to find out whether it's
# actually there. merge-pr.sh (CON-236) runs it too, so a refusal does not
# depend on an agent having remembered to.
#
# Three allow rules are required, hardcoded here in shell rather than
# `require()`-d from lib/config.js's agentMergePermissionRules() — no shared
# runtime between Node and the shell scripts in this suite (see
# resolve-speed.sh/speeds.json for the same reason). Keep the two lists in
# sync by hand; see agentMergePermissionRules()'s own comment for the other
# places that must match:
#   Bash(gh pr merge:*)                       the owner's grant to merge
#   Task(concertino-auditor)                  the auditor spawn
#   Bash(scripts/concertino/merge-pr.sh:*)    the one command the auditor types
# The third may also sit in `.claude/settings.local.json`, which sync never
# writes. A repo that keeps agent-merge off and turns it on per run needs that,
# because sync removes this rule from `settings.json` when the config is off.
#
# It also refuses when a `deny` or `ask` rule covers `gh pr merge`. Claude Code
# cannot apply such a rule to a command that runs inside a script, so without
# this check a repo that denies `gh pr merge` would gain merging. Files read, in
# the main checkout: `.claude/settings.json` and `.claude/settings.local.json`;
# and `settings.json` in `~/.claude` and, if set, in `$CLAUDE_CONFIG_DIR`. Not
# seen: managed or organization settings, `--disallowedTools` and `--settings`
# flags, session approvals, hooks and the free-text autoMode rules. A file that
# exists and cannot be parsed is a FAIL. The matching is lib/merge-settings.cjs.
#
# Reads `<main_checkout>/.claude/settings.json` — NEVER
# `<WORKTREE_PATH>/.claude/settings.json` directly. `.claude/settings.json`
# is written only by `concertino sync`, which targets the main checkout. It is
# tracked in some repos and gitignored in others, so a worktree's own copy
# (when it has one) can be stale or absent; the main checkout's is the one
# the harness reads (see design.md Decision 2 of the
# agent-merge-permission-preflight change). The
# main checkout is resolved FROM WORKTREE_PATH with `git rev-parse
# --git-common-dir`, as check-merge-readiness.sh does.
#
# Prints "PASS" and exits 0 only when the main checkout resolves, its
# .claude/settings.json exists and parses, all three rules are present, and no
# deny or ask rule covers the merge. Otherwise prints one "FAIL <reason>" line
# per problem, then one "FAIL fix: ..." line naming what to do, to stderr and
# exits non-zero — the same stdout/stderr contract
# assert-phase.sh/check-merge-readiness.sh already use. A missing or
# unparseable settings file, or an unresolvable main checkout, is a FAIL,
# never a silent pass.
# ===========================================================================

WORKTREE_PATH="${1:?usage: check-agent-merge-permission.sh <WORKTREE_PATH> [--stack]}"
# CON-323: --stack also wants the merge-stack.sh rule (it may sit where the
# merge-pr.sh rule may), and refuses a deny or ask rule that covers the stack
# merge request or `gh stack merge`.
STACK=0
case "${2:-}" in
  "") ;;
  --stack) STACK=1 ;;
  *) echo "FAIL unknown argument: ${2} (usage: check-agent-merge-permission.sh <WORKTREE_PATH> [--stack])" >&2; exit 1 ;;
esac

MERGE_SCRIPT_RULE='Bash(scripts/concertino/merge-pr.sh:*)'
STACK_SCRIPT_RULE='Bash(scripts/concertino/merge-stack.sh:*)'
REQUIRED_RULES=(
  'Bash(gh pr merge:*)'
  'Task(concertino-auditor)'
  "$MERGE_SCRIPT_RULE"
)
SCRIPT_RULES="$MERGE_SCRIPT_RULE"
if [ "$STACK" -eq 1 ]; then
  REQUIRED_RULES+=("$STACK_SCRIPT_RULE")
  SCRIPT_RULES="${MERGE_SCRIPT_RULE} and ${STACK_SCRIPT_RULE}"
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MERGE_SETTINGS="${SCRIPT_DIR}/lib/merge-settings.cjs"

FAILED=0
fail() {
  echo "FAIL $*" >&2
  FAILED=1
  return 0
}

if [ ! -d "$WORKTREE_PATH" ]; then
  echo "FAIL worktree dir missing: ${WORKTREE_PATH}" >&2
  exit 1
fi

# Resolve the main checkout FROM WORKTREE_PATH. Duplicated from
# check-merge-readiness.sh's main_checkout() rather than sourced: every
# procedure script in this suite stays standalone, and emit-event.sh
# duplicates the same helper.
main_checkout() {
  local common
  common="$(cd "$WORKTREE_PATH" 2>/dev/null && git rev-parse --git-common-dir 2>/dev/null)" || return 1
  [ -z "$common" ] && return 1
  case "$common" in
    /*) ;;
     *) common="$(cd "$WORKTREE_PATH" 2>/dev/null && cd "$common" 2>/dev/null && pwd)" || return 1 ;;
  esac
  ( cd "$(dirname "$common")" 2>/dev/null && pwd ) || return 1
}

ROOT="$(main_checkout)"
if [ -z "${ROOT:-}" ]; then
  echo "FAIL could not resolve main checkout (not inside a git repo?)" >&2
  exit 1
fi

# Is agent-merge on in the config? That decides whether `concertino sync`
# is the fix, because sync adds the rules only when it is. Anything that
# cannot be read counts as off: sync is not promised then.
CONFIG_ENABLED="false"
if [ -f "${ROOT}/concertino.config.json" ] && command -v node >/dev/null 2>&1 && [ -f "$MERGE_SETTINGS" ]; then
  CONFIG_ENABLED="$(node "$MERGE_SETTINGS" enabled "${ROOT}/concertino.config.json" 2>/dev/null || echo false)"
  # sync writes the stack rule only with agentMerge.stacks on too.
  if [ "$STACK" -eq 1 ] && [ "$(node "$MERGE_SETTINGS" stacks "${ROOT}/concertino.config.json" 2>/dev/null || echo false)" != true ]; then
    CONFIG_ENABLED="false"
  fi
fi

SETTINGS="${ROOT}/.claude/settings.json"
LOCAL_SETTINGS="${ROOT}/.claude/settings.local.json"

add_by_hand() {
  echo "FAIL fix: agent-merge is off in concertino.config.json, so \`concertino sync\` does not add these. Add the missing rule(s) by hand: ${SCRIPT_RULES} may go in .claude/settings.local.json (sync never touches it), the others go in .claude/settings.json" >&2
}

if [ ! -f "$SETTINGS" ]; then
  echo "FAIL no .claude/settings.json found at ${SETTINGS}" >&2
  if [ "$CONFIG_ENABLED" = "true" ]; then
    echo "FAIL fix: run \`concertino sync\` in the main checkout" >&2
  else
    add_by_hand
  fi
  exit 1
fi

if ! jq -e . "$SETTINGS" >/dev/null 2>&1; then
  echo "FAIL .claude/settings.json is not valid JSON: ${SETTINGS}" >&2
  echo "FAIL fix: repair or remove the file by hand; \`concertino sync\` leaves a file it cannot parse as it is" >&2
  exit 1
fi

MISSING=0
for rule in "${REQUIRED_RULES[@]}"; do
  present="$(jq --arg r "$rule" '[.permissions.allow[]? | select(. == $r)] | length > 0' "$SETTINGS" 2>/dev/null)"
  if [ "$present" != "true" ] && { [ "$rule" = "$MERGE_SCRIPT_RULE" ] || [ "$rule" = "$STACK_SCRIPT_RULE" ]; } && [ -f "$LOCAL_SETTINGS" ]; then
    present="$(jq --arg r "$rule" '[.permissions.allow[]? | select(. == $r)] | length > 0' "$LOCAL_SETTINGS" 2>/dev/null)"
  fi
  if [ "$present" != "true" ]; then
    fail "missing permission rule: ${rule}"
    MISSING=1
  fi
done

# A deny or ask rule that covers `gh pr merge`, or a settings file that cannot
# be read, in any of the files Claude Code merges for this repo and user.
SCAN_FILES=("$SETTINGS" "$LOCAL_SETTINGS")
[ -n "${HOME:-}" ] && SCAN_FILES+=("${HOME}/.claude/settings.json")
[ -n "${CLAUDE_CONFIG_DIR:-}" ] && SCAN_FILES+=("${CLAUDE_CONFIG_DIR}/settings.json")
SCAN_FAILED=0
if [ ! -f "$MERGE_SETTINGS" ] || ! command -v node >/dev/null 2>&1; then
  fail "could not check deny and ask rules: ${MERGE_SETTINGS} or node is missing"
  SCAN_FAILED=1
else
  SCAN_OUT="$(node "$MERGE_SETTINGS" scan "${SCAN_FILES[@]}" 2>&1)"
  if [ $? -ne 0 ]; then
    SCAN_FAILED=1
    while IFS=$'\t' read -r scan_file scan_kind scan_detail; do
      [ -z "$scan_file" ] && continue
      case "$scan_kind" in
        ERROR) fail "${scan_file} ${scan_detail}" ;;
        DENY|ASK) fail "${scan_file} has a $(printf '%s' "$scan_kind" | tr 'A-Z' 'a-z') rule that covers gh pr merge: ${scan_detail}" ;;
        *) fail "could not check deny and ask rules: ${scan_file} ${scan_kind} ${scan_detail}" ;;
      esac
    done <<< "$SCAN_OUT"
  fi
  if [ "$STACK" -eq 1 ]; then
    STACK_SCAN_OUT="$(node "$MERGE_SETTINGS" scan-stack "${SCAN_FILES[@]}" 2>&1)"
    if [ $? -ne 0 ]; then
      SCAN_FAILED=1
      while IFS=$'\t' read -r scan_file scan_kind scan_detail; do
        [ -z "$scan_file" ] && continue
        case "$scan_kind" in
          DENY|ASK) fail "${scan_file} has a $(printf '%s' "$scan_kind" | tr 'A-Z' 'a-z') rule that covers the stack merge: ${scan_detail}" ;;
          *) fail "could not check deny and ask rules for the stack merge: ${scan_file} ${scan_kind} ${scan_detail}" ;;
        esac
      done <<< "$STACK_SCAN_OUT"
    fi
  fi
fi

if [ "$FAILED" -ne 0 ]; then
  if [ "$SCAN_FAILED" -ne 0 ]; then
    echo "FAIL fix: the owner decides. Remove or narrow the rule, or repair the file, by hand; \`concertino sync\` does not change these files" >&2
  fi
  if [ "$MISSING" -ne 0 ]; then
    if [ "$CONFIG_ENABLED" = "true" ]; then
      echo "FAIL fix: run \`concertino sync\` in the main checkout to add the missing rule(s)" >&2
    else
      add_by_hand
    fi
  fi
  exit 1
fi
echo "PASS"
