#!/usr/bin/env bash
# CON-221: executor invocations (EXECUTOR_RUNS) and evaluation cycles
# (EVAL_CYCLES) are separate counters, and EXECUTION_CYCLES bounds only the
# second. Covers check-cycle-budget.sh and the role text that must call it.
set -uo pipefail

# CON-181: scope every mktemp/mktemp -d call in this file to a scratch
# TMPDIR removed on exit -- see test/scripts/lib/tmp-scratch.sh.
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"
trap con181_cleanup_scratch EXIT

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SCRIPT="$ROOT/core/scripts/check-cycle-budget.sh"

PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); echo "  ok   $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  FAIL $1"; echo "       $2"; }
check(){ if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected [$3] got [$2]"; fi; }

echo "check-cycle-budget.test.sh (CON-221)"

WORK="$(mktemp -d)"
STATE="$WORK/workflow-state.md"

# state <line>... : write a state file holding exactly those lines.
state() { printf '%s\n' "# Workflow State" "$@" > "$STATE"; }
# run_case <name> <expected stdout> <expected exit>
run_case() {
  local out rc
  out="$("$SCRIPT" "$STATE" 2>/dev/null)"; rc=$?
  check "$1: exit" "$rc" "$3"
  case "$out" in
    "$2"*) ok "$1: output" ;;
    *) bad "$1: output" "expected [$2...] got [$out]" ;;
  esac
}

state "CYCLE: 1" "EXECUTOR_RUNS: 5" "EVAL_CYCLES: 0" "EXECUTION_CYCLES: 3"
run_case "many executor runs, no evaluation cycles is not exhausted" "OK eval_cycles=0 limit=3" 0

state "EXECUTOR_RUNS: 9" "EVAL_CYCLES: 2" "EXECUTION_CYCLES: 3"
run_case "one below the limit" "OK eval_cycles=2 limit=3" 0

state "EXECUTOR_RUNS: 3" "EVAL_CYCLES: 3" "EXECUTION_CYCLES: 3"
run_case "limit reached" "EXHAUSTED eval_cycles=3 limit=3" 3

state "EVAL_CYCLES: 4" "EXECUTION_CYCLES: 3"
run_case "past the limit" "EXHAUSTED eval_cycles=4 limit=3" 3

state "EVAL_CYCLES: 3" "EXECUTION_CYCLES: 5"
run_case "owner grant raised the limit" "OK eval_cycles=3 limit=5" 0

state "CYCLE: 5" "EXECUTION_CYCLES: 3"
run_case "legacy state file with only CYCLE" "UNKNOWN " 2

state "EVAL_CYCLES: 1"
run_case "no limit" "UNKNOWN " 2

state "EVAL_CYCLES: <n>" "EXECUTION_CYCLES: 3"
run_case "non-integer usage" "UNKNOWN " 2

state "EVAL_CYCLES: -1" "EXECUTION_CYCLES: 3"
run_case "negative usage" "UNKNOWN " 2

state "EVAL_CYCLES: 0" "EVAL_CYCLES: 3" "EXECUTION_CYCLES: 3"
run_case "two usage lines" "UNKNOWN " 2

state "EVAL_CYCLES: 08" "EXECUTION_CYCLES: 09"
run_case "leading zeros are decimal" "OK eval_cycles=8 limit=9" 0

rm -f "$STATE"
run_case "missing state file" "UNKNOWN " 2

# --- role text and template ---------------------------------------------------
# A source check: the comparison the orchestrator and evaluator make is prose,
# so what they are told to compare is asserted on the text itself.
SOURCES="$(node - "$ROOT" <<'EOF'
const fs = require('fs');
const path = require('path');
const root = process.argv[2];
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const orchestrator = read('core/roles/orchestrator.md');
const evaluator = read('core/roles/evaluator.md');
const template = read('core/workflow-state.template.md');
const say = (name, ok, why) => console.log([ok ? 'ok' : 'bad', name, why || ''].join('\t'));

// The one place the old field may be named is the legacy conversion section.
// \b treats "_" as a word character, so SKEPTIC_CYCLE and EXECUTION_CYCLES
// do not match.
const legacy = /^### Legacy state file[^\n]*\n[\s\S]*?(?=^##)/m;
for (const [name, text] of [
  ['orchestrator.md', orchestrator.replace(legacy, '')],
  ['evaluator.md', evaluator],
  ['workflow-state.template.md', template],
]) {
  const hits = text.split('\n').filter((l) => /\bCYCLE\b/.test(l));
  say(name + ' has no CYCLE field', hits.length === 0, hits.join(' | '));
}

for (const [name, text] of [['orchestrator.md', orchestrator], ['evaluator.md', evaluator]]) {
  const flat = text.replace(/[`*]/g, '').replace(/\s+/g, ' ');
  const re = /([A-Za-z_]+)(?: \+ 1\))?(?: \+ 1)? (?:<=|>=|==|<|>|=|equals|reaches) (?:workflow-state\.md's resolved )?(?:EXECUTION_CYCLES|max\b)/g;
  const left = [...flat.matchAll(re)].map((m) => m[1]);
  say(name + ' compares only EVAL_CYCLES with the execution budget',
    left.length > 0 && left.every((v) => v === 'EVAL_CYCLES'), 'compared: ' + JSON.stringify(left));
}

// The record has to carry each new value, or a reader sees the previous one:
// the first executor run as 0, or a spent budget as one FAIL short of it.
const both = (s) => /\beval_cycles=/.test(s) && /\bexecutor_runs=/.test(s);
const spawn = [...orchestrator.matchAll(/`(agent\.spawn [^`]*)`/g)].map((m) => m[1])
  .filter((s) => s.includes('agent=<executor|evaluator>'));
say('orchestrator.md sends both counters on executor and evaluator agent.spawn',
  spawn.length > 0 && spawn.every(both), 'found: ' + JSON.stringify(spawn));

const fail = (orchestrator.match(/^- \*\*FAIL\*\* → [\s\S]*?(?=^ {2}- \*\*Exit 0\*\*)/m) || [''])[0];
const beforeCheck = fail.split('scripts/concertino/check-cycle-budget.sh')[0].replace(/\\\n/g, ' ');
const emit = (beforeCheck.match(/^.*emit-event\.sh phase\.enter.*$/m) || [''])[0];
say('orchestrator.md emits both counters after the FAIL increment and before the check',
  fail.includes('check-cycle-budget.sh') && both(emit)
    && beforeCheck.indexOf('add 1 to `EVAL_CYCLES`') > -1
    && beforeCheck.indexOf('add 1 to `EVAL_CYCLES`') < beforeCheck.indexOf(emit),
  'found: ' + JSON.stringify(emit));

say('template declares EXECUTOR_RUNS', /^EXECUTOR_RUNS: /m.test(template));
say('template declares EVAL_CYCLES', /^EVAL_CYCLES: /m.test(template));
say('orchestrator.md runs check-cycle-budget.sh',
  orchestrator.includes('scripts/concertino/check-cycle-budget.sh'));
say('no role emits a cycle= event field',
  !/(^|[\s`])cycle=/m.test(orchestrator + evaluator));
EOF
)"
[ -n "$SOURCES" ] || bad "role text checks ran" "node produced no output"
while IFS=$'\t' read -r verdict name why; do
  [ -n "$verdict" ] || continue
  if [ "$verdict" = ok ]; then ok "$name"; else bad "$name" "$why"; fi
done <<< "$SOURCES"

echo "$PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
