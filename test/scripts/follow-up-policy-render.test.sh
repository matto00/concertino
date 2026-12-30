#!/usr/bin/env bash
# CON-295: what `concertino sync` renders with ticketProvider.followUpPolicy set
# and unset, for each provider (linear, github, local) and all three harnesses. The policy is
# for linear and github only: with the local provider (or its old name manual) it is refused.
#
# The unset case compares the whole rendered tree against a render of the same
# templates with the new {{block:followUp*}} tokens cut out, so it fails if a
# block leaks a single character (a space, a newline) when the policy is unset.
# Run: bash test/scripts/follow-up-policy-render.test.sh
set -uo pipefail

. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"
trap con181_cleanup_scratch EXIT

export NO_COLOR=1
unset FORCE_COLOR

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
. "$ROOT/test/scripts/lib/assert.sh" || exit 1
PASS=0; FAIL=0
ok()    { PASS=$((PASS+1)); echo "  ok   $1"; }
bad()   { FAIL=$((FAIL+1)); echo "  FAIL $1"; echo "       $2"; }
check() { if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected [$3] got [$2]"; fi; }
has()   { case "$2" in *"$3"*) ok "$1" ;; *) bad "$1" "[$3] not in: ${2:0:300}" ;; esac; }
# An absent needle proves nothing in text that was never read: an empty string or
# the library's token is a failure. Read files through `al_run cat`, which
# yields the token when any of them cannot be read (CON-217).
hasnt() {
  al_found "$2" || { bad "$1" "could not search: the text was not read: [${2:0:300}]"; return; }
  case "$2" in *"$3"*) bad "$1" "[$3] found in: ${2:0:300}" ;; *) ok "$1" ;; esac
}

echo "follow-up-policy-render.test.sh (CON-295)"

# mkcfg <path> <provider> <with-label:0|1> <with-policy:0|1>
mkcfg() {
  node -e '
    const fs = require("fs");
    const c = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
    delete c["$schema"];
    c.harnesses = ["claude-code", "codex", "opencode"];
    c.ticketProvider = { kind: process.argv[3], idExample: "CON-1" };
    if (process.argv[4] === "1") c.ticketProvider.followUpLabel = "Follow-up";
    if (process.argv[5] === "1") c.ticketProvider.followUpPolicy = { parkedLabel: "parked", neverParkLabels: ["Bug"] };
    fs.writeFileSync(process.argv[2], JSON.stringify(c, null, 2) + "\n");
  ' "$ROOT/config/examples/generic.json" "$1" "$2" "$3" "$4"
}
# sync <cfg> <out> [core]
sync_to() {
  mkdir -p "$2"
  cp "$1" "$2/concertino.config.json"
  node "$ROOT/bin/concertino" sync --out="$2" --config="$2/concertino.config.json" ${3:+--core="$3"} >"$2/.sync.log" 2>&1
}
# Prints yes or no; a manifest that cannot be read is neither (CON-217).
manifest_has() { al_run node -e 'const m=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); console.log(m.rendered.includes(process.argv[2])?"yes":"no")' "$1/scripts/concertino/.instrumentation-manifest.json" "$2"; }

# A core with the three follow-up blocks cut out of the orchestrator text.
STRIPPED="$(mktemp -d)/core"
cp -r "$ROOT/core" "$STRIPPED"
sed -i 's/{{block:followUp[A-Za-z]*}}//g' "$STRIPPED/roles/orchestrator.md"
check "0.1 the stripped core differs from core only by the three tokens" \
  "$(diff -r "$ROOT/core" "$STRIPPED" | grep -c '^[<>]' | tr -d ' ')" "6"

# The driver skill: the dispatch check sits after section 11's "exception is scale" paragraph
# (it must not split that argument), directly before section 12, and covers a ticket worked without a lane.
SK="$ROOT/skills/concertino-fleet-driver/SKILL.md"
check "0.2 skill: the dispatch check comes after the exception paragraph and before section 12" \
  "$(awk '/^The exception is scale, not preference/{e=NR} /^### Check the ticket before every dispatch/{c=NR} /^## 12\. /{t=NR} END{print (e>0 && c>e && t>c) ? "ordered" : "out of order"}' "$SK")" "ordered"
check "0.3 skill: nothing but the check sits between it and section 12" \
  "$(awk '/^### Check the ticket before every dispatch/{on=1} /^## 12\. /{on=0} on && /^#{2,3} /{n++} END{print n+0}' "$SK")" "1"
has "0.4 skill: the check also covers a ticket the driver works itself" "$(cat "$SK")" "applies just as much to a ticket you work yourself"
check "0.5 skill: the ticket placeholders in the commands are quoted (a shell reads #123 as a comment)" \
  "$(grep -E 'follow-up-policy\.cjs (dispatch|check) <' "$SK" | wc -l | tr -d ' ')" "0"
has "0.6a skill: filing points to the ticket definition (CON-332)" "$(cat "$SK")" 'read `.concertino/ticket.md`'
has "0.6 skill: dispatch is run with a quoted id" "$(cat "$SK")" 'follow-up-policy.cjs dispatch "<TICKET>"'

for provider in linear github local; do
  for label in 0 1; do
    CFG="$(mktemp -d)/cfg.json"
    mkcfg "$CFG" "$provider" "$label" 0
    A="$(mktemp -d)/a"; B="$(mktemp -d)/b"
    sync_to "$CFG" "$A"; RA=$?
    sync_to "$CFG" "$B" "$STRIPPED"; RB=$?
    check "1.$provider.$label sync exits 0 (real core, stripped core)" "$RA$RB" "00"
    check "1.$provider.$label unset: the whole tree equals the render with the blocks removed" \
      "$(diff -rq -x .sync.log -x concertino.config.json -x .concertino.env "$A" "$B" | head -5)" ""
    check "1.$provider.$label unset: the env file is byte-equal (cmp -s, content never shown)" "$(cmp -s "$A/scripts/concertino/.concertino.env" "$B/scripts/concertino/.concertino.env" && echo equal || echo different)" "equal"
    check "1.$provider.$label unset: no policy file" "$([ -e "$A/scripts/concertino/follow-up-policy.json" ] && echo yes || echo no)" "no"
    # Counts of files only: grep -l names files, and the env file is checked with grep -q, never shown.
    check "1.$provider.$label unset: no rendered file names the policy" \
      "$(grep -l "follow-up-policy" "$A"/.claude/agents/*.md "$A"/.codex/roles/*.md "$A"/.opencode/agents/*.md "$A/.claude/settings.json" "$A/scripts/concertino/speeds.json" 2>/dev/null | wc -l | tr -d ' ')" "0"
    check "1.$provider.$label unset: the env file does not name the policy" "$(grep -q "follow-up-policy" "$A/scripts/concertino/.concertino.env" && echo yes || echo no)" "no"
    hasnt "1.$provider.$label unset: no save_issue in the hook matcher" "$(al_run cat "$A/.claude/settings.json")" "save_issue"
    hasnt "1.$provider.$label unset: no CreateIssue in the hook matcher" "$(al_run cat "$A/.claude/settings.json")" "CreateIssue"
    check "1.$provider.$label unset: the manifest does not list a policy file" "$(manifest_has "$A" scripts/concertino/follow-up-policy.json)" "no"
    # The shared script is copied either way, and runs with nothing to apply.
    check "1.$provider.$label unset: the script is copied and dispatch passes" \
      "$(cd "$A" && node scripts/concertino/follow-up-policy.cjs dispatch CON-5 2>&1)" "PASS no follow-up policy is configured"
  done
done

for provider in linear github; do
  CFG="$(mktemp -d)/cfg.json"
  mkcfg "$CFG" "$provider" 1 1
  S="$(mktemp -d)/s"
  # diff before the first sync: the policy file is new
  mkdir -p "$S"; cp "$CFG" "$S/concertino.config.json"
  DIFF1="$(node "$ROOT/bin/concertino" diff --out="$S" --config="$S/concertino.config.json" 2>&1)"
  has "2.$provider diff before the sync lists the policy file as new" "$DIFF1" "follow-up-policy.json"
  sync_to "$CFG" "$S"; RC=$?
  check "2.$provider sync exits 0" "$RC" "0"
  P="$S/scripts/concertino/follow-up-policy.json"
  check "2.$provider the policy file has the provider kind" "$(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).kind)' "$P")" "$provider"
  check "2.$provider the policy file has the marker and the labels" \
    "$(node -e 'const d=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); console.log([d.generatedBy,d.followUpLabel,d.parkedLabel,d.parkPriorities.join("+"),d.neverParkLabels.join("+")].join("|"))' "$P")" "concertino sync|Follow-up|parked|none+low|Bug"
  check "2.$provider the manifest lists the policy file (so worktrees get it)" "$(manifest_has "$S" scripts/concertino/follow-up-policy.json)" "yes"
  DIFF2="$(node "$ROOT/bin/concertino" diff --out="$S" --config="$S/concertino.config.json" 2>&1)"
  hasnt "2.$provider diff after the sync shows nothing new or changed" "$DIFF2" "(new file)"
  check "2.$provider diff after the sync: 0 changed 0 new" "$(printf '%s' "$DIFF2" | grep -c '0 changed.*0 new')" "1"

  ORCH="$(cat "$S/.claude/agents/concertino-orchestrator.md")"
  has "2.$provider orchestrator: dispatch check at Setup step 1" "$ORCH" 'follow-up-policy.cjs dispatch "$TICKET_ID"'
  check "2.$provider orchestrator: the Setup block runs dispatch in a code fence" \
    "$(printf '%s\n' "$ORCH" | awk '/Dispatch check \(follow-up policy\)/{on=1} /Check for a per-ticket harness override/{on=0} on && /^   node scripts\/concertino\/follow-up-policy.cjs dispatch "\$TICKET_ID"$/{n++} END{print n+0}')" "1"
  has "2.$provider orchestrator: the resume check" "$ORCH" "Before you resume a run from"
  has "2.$provider orchestrator: pr=merged at the Phase 4 call site" "$ORCH" 'add `pr=merged`'
  # CON-332: on Claude Code the filing text is the ticket definition.
  has "2.$provider orchestrator: points to the ticket definition" "$ORCH" '`.concertino/ticket.md`'
  TDEF="$(al_run cat "$S/.concertino/ticket.md")"
  has "2.$provider definition: the filing text runs labels" "$TDEF" 'follow-up-policy.cjs labels priority='
  has "2.$provider definition: no parent" "$TDEF" "**no parent**"
  if [ "$provider" = github ]; then
    has "2.$provider definition: the filing text runs check with the quoted number" "$TDEF" 'follow-up-policy.cjs check "#<number>" priority='
    has "2.$provider definition: the title is single-quoted, the body in a file" "$TDEF" "--title '<title>' --body-file <path>"
    has "2.$provider definition: a label name with a comma needs CSV quotes" "$TDEF" "--label '\"a,b\"'"
  else
    has "2.$provider definition: the filing text runs check" "$TDEF" 'follow-up-policy.cjs check "<new ticket id>"'
  fi
  CSTEP="$(awk '/^   - \*\*`standalone`\*\* — /{on=1} /^   - \*\*`fold-in`\*\* — /{on=0} on' "$S/.claude/agents/concertino-orchestrator.md")"
  has "7.$provider claude keeps the ticket.filed step" "$CSTEP" 'emit-event.sh ticket.filed'
  if [ "$provider" = github ]; then
    has "7.$provider claude files with gh issue create" "$CSTEP" 'gh issue create'
    has "7.$provider claude ticket.filed records the issue as #<number>" "$CSTEP" 'ticket_id="#<number>"'
    hasnt "7.$provider claude the standalone step has no Linear" "$CSTEP" 'Linear'
  else
    has "7.$provider claude files with CreateIssue" "$CSTEP" 'mcp__linear__CreateIssue'
  fi
  # CON-295 cycle 7: the `standalone` step names the way to file that the provider's agent can use.
  # The harnesses with no ticket command keep the rules inline.
  for HDIR in .codex/roles .opencode/agents; do
    STEP="$(awk '/^   - \*\*`standalone`\*\* — /{on=1} /^   - \*\*`fold-in`\*\* — /{on=0} on' "$S/$HDIR/concertino-orchestrator.md")"
    check "7.$provider$HDIR the standalone step was found" "$([ -n "$STEP" ] && echo found || echo none)" "found"
    if [ "$provider" = github ]; then
      has "7.$provider$HDIR files with gh issue create" "$STEP" 'gh issue create'
      has "7.$provider$HDIR one --label per label" "$STEP" '--label "<name>"'
      has "7.$provider$HDIR reads back with the issue number quoted" "$STEP" 'check "#<number>" priority='
      has "7.$provider$HDIR links the origin issue by its number" "$STEP" '#<its number>'
      has "7.$provider$HDIR keeps the origin lines" "$STEP" 'origin_kind: followup'
      has "7.$provider$HDIR keeps the ticket.filed step" "$STEP" 'emit-event.sh ticket.filed'
      has "7.$provider$HDIR ticket.filed records the issue as #<number>" "$STEP" 'ticket_id="#<number>"'
      has "7.$provider$HDIR the body goes in a file" "$STEP" '--body-file <path>'
      has "7.$provider$HDIR the title is single-quoted" "$STEP" "--title '<short title>'"
      has "7.$provider$HDIR says how to write a single quote in the title" "$STEP" "as \`'\\''\`"
      hasnt "7.$provider$HDIR no body on the command line" "$STEP" '--body "'
      has "7.$provider$HDIR a label name with a comma needs CSV quotes" "$STEP" "--label '\"a,b\"'"
      hasnt "7.$provider$HDIR the create command has no backtick inside its quotes" "$STEP" '--title "<short title drawn'
      for WORD in 'mcp__linear__' 'save_issue' 'Linear' 'relatedTo' 'addLabels'; do
        hasnt "7.$provider$HDIR the standalone step has no $WORD" "$STEP" "$WORD"
      done
    else
      has "7.$provider$HDIR files with CreateIssue" "$STEP" 'mcp__linear__CreateIssue'
      hasnt "7.$provider$HDIR no gh issue create" "$STEP" 'gh issue create'
    fi
  done
  has "2.$provider definition: a wrongly parked ticket is reported, not corrected" "$TDEF" 'Never remove `parked` from a filed ticket, only the owner does: report it'
  hasnt "2.$provider orchestrator: the old label wording is replaced" "$ORCH" "so the board tells"
  hasnt "2.$provider orchestrator: the old addLabels wording is replaced" "$ORCH" 'addLabels: ["Follow-up"]'
  check "2.$provider orchestrator: the dispatch block comes before the harness override check" \
    "$(awk '/Dispatch check \(follow-up policy\)/{d=NR} /Check for a per-ticket harness override/{h=NR} END{print (d>0 && h>d) ? "before" : "after"}' "$S/.claude/agents/concertino-orchestrator.md")" "before"
  has "2.$provider codex role carries it too" "$(cat "$S/.codex/roles/concertino-orchestrator.md")" 'follow-up-policy.cjs dispatch "$TICKET_ID"'
  has "2.$provider opencode agent carries it too" "$(cat "$S/.opencode/agents/concertino-orchestrator.md")" 'follow-up-policy.cjs dispatch "$TICKET_ID"'
  hasnt "2.$provider no block token is left in any rendered file" "$(al_run cat "$S"/.claude/agents/*.md "$S"/.codex/roles/*.md "$S"/.opencode/agents/*.md)" "{{block:"

  SETTINGS="$(al_run cat "$S/.claude/settings.json")"
  if [ "$provider" = linear ]; then
    has "2.$provider matcher holds the filing tools" "$SETTINGS" '__(CreateIssue|UpdateIssue|BulkUpdateIssue|save_issue)$"'
  else
    hasnt "2.$provider matcher is unchanged (the filing rules are Linear only)" "$SETTINGS" "CreateIssue"
  fi
  check "2.$provider the guard appears once" "$(grep -c 'scripts/concertino/agent-guard.cjs' "$S/.claude/settings.json")" "1"

  # a second sync changes no byte
  cp -r "$S" "$S.before"
  sync_to "$CFG" "$S"
  check "2.$provider a second sync changes nothing" "$(diff -rq -x .sync.log -x .concertino.env "$S.before" "$S" | head -3)" ""
  check "2.$provider a second sync leaves the env file as it was (cmp -s)" "$(cmp -s "$S.before/scripts/concertino/.concertino.env" "$S/scripts/concertino/.concertino.env" && echo equal || echo different)" "equal"

  # the policy removed from the config: the file, the manifest line and the matcher go
  mkcfg "$S/concertino.config.json" "$provider" 1 0
  DIFF3="$(node "$ROOT/bin/concertino" diff --out="$S" --config="$S/concertino.config.json" 2>&1)"
  has "2.$provider diff after removing the policy says sync would remove the file" "$DIFF3" "would remove it"
  node "$ROOT/bin/concertino" sync --out="$S" --config="$S/concertino.config.json" >"$S/.sync.log" 2>&1
  check "2.$provider policy removed: the policy file is gone" "$([ -e "$P" ] && echo yes || echo no)" "no"
  check "2.$provider policy removed: the manifest no longer lists it" "$(manifest_has "$S" scripts/concertino/follow-up-policy.json)" "no"
  hasnt "2.$provider policy removed: the matcher is back" "$(al_run cat "$S/.claude/settings.json")" "CreateIssue"
  hasnt "2.$provider policy removed: the orchestrator no longer names the policy" "$(al_run cat "$S/.claude/agents/concertino-orchestrator.md")" "follow-up-policy"
  check "2.$provider policy removed: dispatch is no longer restricted" "$(cd "$S" && node scripts/concertino/follow-up-policy.cjs dispatch CON-5 2>&1)" "PASS no follow-up policy is configured"

  # a file at that path that is not ours is never removed
  printf '{"mine":true}\n' > "$P"
  node "$ROOT/bin/concertino" sync --out="$S" --config="$S/concertino.config.json" >"$S/.sync.log" 2>&1
  check "2.$provider a policy file without our marker is left alone" "$(cat "$P")" '{"mine":true}'
done

# --harness narrows the sync: the policy file is still written
CFG="$(mktemp -d)/cfg.json"; mkcfg "$CFG" linear 1 1
S="$(mktemp -d)/s"; mkdir -p "$S"; cp "$CFG" "$S/concertino.config.json"
node "$ROOT/bin/concertino" sync --out="$S" --config="$S/concertino.config.json" --harness=codex >"$S/.sync.log" 2>&1
check "3.1 sync --harness=codex still writes the policy file" "$([ -e "$S/scripts/concertino/follow-up-policy.json" ] && echo yes || echo no)" "yes"

# a broken policy stops sync before anything is written
CFG="$(mktemp -d)/cfg.json"; mkcfg "$CFG" linear 0 1
S="$(mktemp -d)/s"; sync_to "$CFG" "$S"; RC=$?
check "3.2 a policy without followUpLabel stops sync with a non-zero exit" "$([ "$RC" -ne 0 ] && echo nonzero || echo "$RC")" "nonzero"
check "3.3 and writes no policy file" "$([ -e "$S/scripts/concertino/follow-up-policy.json" ] && echo yes || echo no)" "no"

# the local provider (and its old name) refuses the policy: nothing is written, and the text says why
for kind in local manual; do
  CFG="$(mktemp -d)/cfg.json"; mkcfg "$CFG" "$kind" 1 1
  S="$(mktemp -d)/s"; sync_to "$CFG" "$S"; RC=$?
  check "4.$kind sync with the policy exits non-zero" "$([ "$RC" -ne 0 ] && echo nonzero || echo "$RC")" "nonzero"
  has "4.$kind the text says it is not supported yet and what to do" "$(cat "$S/.sync.log")" 'not supported yet with ticketProvider.kind "local" (tickets in local files). Remove followUpPolicy, or use linear or github.'
  check "4.$kind nothing is written but the config copy and the log" "$(find "$S" -mindepth 1 | grep -v -e '/concertino.config.json$' -e '/.sync.log$' | wc -l | tr -d ' ')" "0"
  VAL="$(node "$ROOT/bin/concertino" validate --config="$S/concertino.config.json" 2>&1)"; RC=$?
  check "4.$kind validate exits non-zero" "$([ "$RC" -ne 0 ] && echo nonzero || echo "$RC")" "nonzero"
  has "4.$kind validate gives the same reason" "$VAL" "not supported yet"
done
# an existing render is left as it was when a later sync fails
CFG="$(mktemp -d)/cfg.json"; mkcfg "$CFG" local 1 0
S="$(mktemp -d)/s"; sync_to "$CFG" "$S"
BEFORE="$(cd "$S" && find . -type f ! -name .sync.log ! -name concertino.config.json -exec sha256sum {} + | sort | sha256sum)"
mkcfg "$S/concertino.config.json" local 1 1
node "$ROOT/bin/concertino" sync --out="$S" --config="$S/concertino.config.json" >"$S/.sync.log" 2>&1; RC=$?
AFTER="$(cd "$S" && find . -type f ! -name .sync.log ! -name concertino.config.json -exec sha256sum {} + | sort | sha256sum)"
check "4.3 a failed sync leaves an existing render as it was" "$([ "$RC" -ne 0 ] && [ "$AFTER" = "$BEFORE" ] && echo same || echo changed)" "same"

echo "  $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
