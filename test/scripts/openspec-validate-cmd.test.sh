#!/usr/bin/env bash
# Shell tests for CON-130: the rendered orchestrator's Planning-phase
# `openspec validate` invocation, and `lib/cli/init.js`'s scaffolded
# `validateCmd`, must use the CLI's real surface (`openspec "<NAME>"
# --type change`, exit-status assertion) and never the nonexistent
# `--change` flag. Filed twice (CON-115, CON-130) and survived both times
# because nothing tested it — this is the regression guard (design.md
# Decision 6).
#
# SAFETY: renders a REAL sync (never --dry-run, which writes zero files —
# see design.md Decision 4) into a throwaway --out directory, never this
# checkout's own .claude/.codex/.opencode/scripts directories.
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
has()  { assert_has "$@"; }
hasnt(){ assert_lacks "$@"; }

echo "openspec validate command surface (CON-130)"

# ===========================================================================
# (a) real sync render: rendered orchestrator uses --type change, never --change
# ===========================================================================
OUT="$(mktemp -d)"
node "$ROOT/bin/concertino" sync --out="$OUT" --config="$ROOT/config/examples/helio.json" > "$OUT/sync-out.txt" 2>&1
RC=$?
check "a.1 sync exits zero" "$RC" "0"

ORCH_MD="$OUT/.claude/agents/concertino-orchestrator.md"
# The non-empty precondition is load-bearing: hasnt fails on a missing file
# (CON-217), but an empty render would still satisfy it.
[ -s "$ORCH_MD" ] && ok "a.2 rendered concertino-orchestrator.md exists and is non-empty" || bad "a.2 rendered concertino-orchestrator.md exists and is non-empty" "missing or empty: $ORCH_MD"

has "a.3 rendered orchestrator contains the corrected invocation" 'openspec validate "<CHANGE_NAME>" --type change' "$ORCH_MD"

# CON-168: a.4 forbids the broken form, but the role doc legitimately QUOTES it
# in order to warn about it (CON-154). A plain substring assertion cannot tell
# "uses the broken form" from "documents that the broken form is broken", so it
# punished exactly the documentation we most want to keep -- and, because that
# doc change reached main without a CI run, left main red until an unrelated PR
# inherited the failure.
#
# The fix is a marker, not a looser assertion: a deliberate mention is wrapped in
# <!-- documented-as-broken:start --> / <!-- documented-as-broken:end -->, those
# regions are stripped, and the assertion runs against everything else. An
# UNMARKED occurrence still fails, which is the property a.5/a.6 below prove by
# mutation.
strip_documented_as_broken() {
  sed '/documented-as-broken:start/,/documented-as-broken:end/d' "$1"
}

# An UNBALANCED marker is the amnesty this whole mechanism exists to prevent:
# `sed '/start/,/end/d'` with no matching end address deletes from the start
# marker to END OF FILE, so one dropped end-marker line -- a merge conflict, a
# copy-paste slip -- silently removes everything after it from the assertion and
# the suite still reports green. That is strictly worse than the substring guard
# it replaced. Balance must therefore be checked BEFORE any strip is trusted.
markers_balanced() { # 0 balanced, 1 unbalanced, 2 could not count
  local starts ends
  starts="$(al_grep_count "$1" -e 'documented-as-broken:start')" || return 2
  ends="$(al_grep_count "$1" -e 'documented-as-broken:end')" || return 2
  [ "$starts" = "$ends" ]
}

# Precondition on a.4: an unbalanced marker set makes the stripped text
# meaningless, so refuse to draw any conclusion from it rather than reporting a
# green that means nothing.
if markers_balanced "$ORCH_MD"; then
  ok "a.3b documented-as-broken markers are balanced in the rendered doc"
else
  bad "a.3b documented-as-broken markers are balanced in the rendered doc" \
      "start/end counts differ -- the strip would delete to end of file"
fi

ORCH_UNMARKED="$OUT/orchestrator-unmarked.md"
strip_documented_as_broken "$ORCH_MD" > "$ORCH_UNMARKED"

hasnt "a.4 no broken 'validate --change' outside a documented-as-broken block" "validate --change" "$ORCH_UNMARKED"

# The marker must not become a blanket amnesty. a.5 proves the stripped region
# was real (the doc does still carry the warning), and a.6 proves an unmarked
# occurrence is still caught -- without which the marker would silently disable
# the guard entirely.
has "a.5 the documented-as-broken warning is still present in the rendered doc" "validate --change" "$ORCH_MD"

# a.7 proves a.3b is failable, and proves the specific hazard: an unclosed start
# marker followed by a genuinely broken usage. Without the balance check this
# case reports 8/8 green with the guard entirely disabled.
UNBALANCED="$OUT/orchestrator-unbalanced.md"
{ cat "$ORCH_MD"
  printf '\n<!-- documented-as-broken:start -->\n'
  printf 'Run `openspec validate --change "<NAME>"` to check.\n'
} > "$UNBALANCED"
markers_balanced "$UNBALANCED"; BALANCED_RC=$?
if [ "$BALANCED_RC" -eq 1 ]; then
  ok "a.7 an unclosed start marker is detected (strip cannot silently swallow the rest)"
else
  bad "a.7 an unclosed start marker is detected (strip cannot silently swallow the rest)" \
      "markers_balanced returned $BALANCED_RC (1 = unbalanced) for a file with an unmatched start marker"
fi

MUTANT="$OUT/orchestrator-mutant.md"
{ cat "$ORCH_UNMARKED"; printf '\nRun `openspec validate --change "<NAME>"` to check.\n'; } > "$MUTANT"
if STRIPPED="$(strip_documented_as_broken "$MUTANT")" && grep -qF "validate --change" <<<"$STRIPPED"; then
  ok "a.6 an UNMARKED broken usage is still caught (guard is failable)"
else
  bad "a.6 an UNMARKED broken usage is still caught (guard is failable)" "the marker made the guard vacuous"
fi

rm -rf "$OUT"

# ===========================================================================
# (b) lib/cli/init.js scaffolds the corrected form for new projects
# ===========================================================================
has "b.1 init.js scaffolds the corrected validateCmd" 'validateCmd: '"'"'openspec validate "<CHANGE_NAME>" --type change'"'"'' "$ROOT/lib/cli/init.js"
hasnt "b.2 init.js does not scaffold the broken --change form" "validateCmd: 'openspec validate --change" "$ROOT/lib/cli/init.js"

# ===========================================================================
# (c) CON-224: each example config's validateCmd, run against a real change
# ===========================================================================
NOT_RUN=""
EXAMPLE_CMDS="$(node -e '
  const fs = require("fs"), path = require("path"), dir = process.argv[1];
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
    const sp = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")).specProvider;
    if (sp && sp.validateCmd) console.log(f + "\t" + sp.validateCmd);
  }
' "$ROOT/config/examples")"; LIST_RC=$?

if [ "$LIST_RC" -ne 0 ] || [ -z "$EXAMPLE_CMDS" ]; then
  bad "c.0 read a validateCmd from config/examples" "node exited $LIST_RC, found [$EXAMPLE_CMDS]"
elif ! command -v openspec >/dev/null 2>&1; then
  echo "  SKIP c openspec is not installed: the example configs' validateCmd was NOT run"
  NOT_RUN="; NOT RUN: the example configs' validateCmd (openspec is not installed)"
else
  # A scratch project with one valid change and one invalid one (no delta).
  PROJ="$(mktemp -d)"
  VOUT="$PROJ/validate-out.txt"
  mkdir -p "$PROJ/home" "$PROJ/openspec/changes/good-change/specs/sample" "$PROJ/openspec/changes/bad-change"
  printf '## Why\n\nA fixture.\n\n## What Changes\n\n- Adds a sample requirement.\n' \
    | tee "$PROJ/openspec/changes/good-change/proposal.md" > "$PROJ/openspec/changes/bad-change/proposal.md"
  printf '## ADDED Requirements\n\n### Requirement: Sample\nThe system SHALL do the sample thing.\n\n#### Scenario: Sample\n- **WHEN** it runs\n- **THEN** it does the sample thing\n' \
    > "$PROJ/openspec/changes/good-change/specs/sample/spec.md"

  run_validate() { # <command> <change name>: the command's own exit status
    (
      cd "$PROJ" || exit 125
      HOME="$PROJ/home" XDG_CONFIG_HOME="$PROJ/home/config" XDG_DATA_HOME="$PROJ/home/data" \
        XDG_CACHE_HOME="$PROJ/home/cache" XDG_STATE_HOME="$PROJ/home/state" OPENSPEC_TELEMETRY=0 \
        bash -c "${1//"<CHANGE_NAME>"/$2}"
    ) < /dev/null > "$VOUT" 2>&1
  }

  validate_cmd_ok() { # <command>: 0 when openspec accepts it, else 1 and WHY
    local rc=0
    run_validate "$1" good-change || rc=$?
    if [ "$rc" -ne 0 ]; then WHY="[$1] exited $rc on the valid change: $(cat "$VOUT")"; return 1; fi
    if run_validate "$1" bad-change; then WHY="[$1] exited 0 on the invalid change"; return 1; fi
  }

  while IFS=$'\t' read -r config cmd; do
    if validate_cmd_ok "$cmd"; then
      ok "c.1 openspec accepts the validateCmd of $config"
    else
      bad "c.1 openspec accepts the validateCmd of $config" "$WHY"
    fi
  done <<<"$EXAMPLE_CMDS"

  # The check must be able to fail.
  for broken in 'openspec validate --change "<CHANGE_NAME>"' 'openspec validate --changes "<CHANGE_NAME>"'; do
    if validate_cmd_ok "$broken"; then
      bad "c.2 the check rejects $broken" "it was accepted"
    else
      ok "c.2 the check rejects $broken"
    fi
  done

  # Shows the invalid change is there and invalid: --changes validates every
  # change, so without it this exits 0.
  if run_validate 'openspec validate --changes "<CHANGE_NAME>"' good-change; then
    bad "c.3 --changes with the valid name fails on the invalid change" "exited 0: $(cat "$VOUT")"
  else
    ok "c.3 --changes with the valid name fails on the invalid change"
  fi
fi

echo "  $PASS passed, $FAIL failed$NOT_RUN"
[ "$FAIL" -eq 0 ]
