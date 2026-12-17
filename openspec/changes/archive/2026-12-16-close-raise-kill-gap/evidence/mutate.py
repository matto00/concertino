#!/usr/bin/env python3
"""CON-309 task 3.3: run test/scripts/escalation-kill-window.test.sh against mutated COPIES of
core/scripts/emit-event.sh (never the committed file). Usage: mutate.py <repo> <workdir> [name ...]"""
import os, re, subprocess, sys

repo, work = sys.argv[1], sys.argv[2]
only = sys.argv[3:]
src = open(os.path.join(repo, 'core/scripts/emit-event.sh')).read()
os.makedirs(work, exist_ok=True)

def sub(text, old, new, count=1):
    assert old in text, 'mutation anchor missing: ' + old[:60]
    return text.replace(old, new, count)

def m_trap_after(t):
    t = sub(t, "  AWAIT_PHASE=before\n  trap on_kill TERM INT\n", "  AWAIT_PHASE=before\n")
    return sub(t, "AWAIT_OWN=1\n", "AWAIT_OWN=1\ntrap on_kill TERM INT\n")
def m_flag_not_phase(t):
    return sub(t, "  AWAIT_PHASE=writing\n  if ! printf", "  if ! printf")
def m_no_ignore(t):
    return sub(t, "close_unanswered() {\n  trap '' TERM INT\n", "close_unanswered() {\n")
def m_no_log_check(t):
    return sub(t, "  while [ \"$n\" -lt 3 ]; do\n    state=\"$(log_state)\"", "  while [ \"$n\" -lt 0 ]; do\n    state=\"$(log_state)\"")
def m_node_check_no_retry(t):
    # the log check done by node, one attempt, an empty answer reads as "open"
    t = sub(t, "  while [ \"$n\" -lt 3 ]; do\n    state=\"$(log_state)\"\n    case \"$state\" in closed|open) break ;; esac\n    n=$((n + 1))\n  done\n",
            "  state=\"$(node -e 'const l=require(\"fs\").readFileSync(process.argv[1],\"utf8\").split(\"\\n\").filter(Boolean);const id=process.argv[2];process.stdout.write(l.some(x=>/escalation\\.(answered|timeout)/.test(x)&&x.includes(\"\\\"escalation_id\\\":\\\"\"+id+\"\\\"\"))?\"closed\":\"open\")' \"$LOG\" \"${ESCALATION_ID:-}\" 2>/dev/null)\"\n")
    return t
def m_single_resolve(t):
    return sub(t, "      n=$((n + 1))\n      [ \"$n\" -lt 3 ] || break\n      [ -f \"$ANSWER_FILE\" ]", "      break\n      [ -f \"$ANSWER_FILE\" ]")
def m_no_resolve_on_kill(t):
    return sub(t, "  if [ \"${AWAIT_PHASE:-}\" = waiting ]; then\n    n=0", "  if [ \"${AWAIT_PHASE:-}\" = never ]; then\n    n=0")
def m_trap_reset(t):
    return sub(t, "  if [ \"${AWAIT_OWN:-0}\" -eq 1 ]; then trap '' TERM INT; else trap - TERM INT; fi", "  trap - TERM INT")
def m_no_id_clear(t):
    return sub(t, "  case \"$line\" in *\"\\\"escalation_id\\\":\\\"${ESCALATION_ID:-}\\\"\"*) ;; *) ESCALATION_ID=\"\" ;; esac\n", "")
def m_deadline_old(t):
    return sub(t, "# race a kill into writing escalation.timeout twice, and writes nothing when the\n# log already holds an answer to this question.\nclose_unanswered\n",
               "trap - TERM INT\nFIELDS=\"\"\n[ -n \"${ESCALATION_ID:-}\" ] && FIELDS=\",\\\"escalation_id\\\":$(json_string \"$ESCALATION_ID\")\"\nwrite_line escalation.timeout || true\nexit 1\n")
def m_leftover_taken(t):
    return sub(t, "  if [ \"${AWAIT_PHASE:-}\" = waiting ]; then\n    n=0", "  if [ \"${AWAIT_PHASE:-}\" = waiting ] || [ \"${AWAIT_PHASE:-}\" = raised ]; then\n    n=0")
def m_print_return(t):
    return sub(t, "|| { [ \"${AWAIT_OWN:-0}\" -eq 1 ] && exit 1; }", "|| true")
def m_pending_ignored(t):
    return sub(t, "  [ \"$KILL_PENDING\" -eq 1 ] && on_kill\n", "")
def m_raise_failed_phase(t):
    return sub(t, "    AWAIT_PHASE=before\n    return 1\n", "    return 1\n")

def m_before_pending(t):
    # evaluator's mutant: a kill before the raise is remembered and acted on after the append
    return sub(t, "    before)  exit 1 ;;", "    before)  KILL_PENDING=1; return 0 ;;")
def m_no_closed_reset(t):
    # cycle 2: the closing event of an earlier id-less question counts for the new one
    return sub(t, "      if (id == \"\" && track) closed = 0          # a closing event of an earlier question does not count\n", "")

MUT = [
 ('trap-after-the-raise', m_trap_after), ('flag-not-writing-phase', m_flag_not_phase),
 ('no-trap-ignore-in-handler', m_no_ignore), ('no-log-check', m_no_log_check),
 ('node-log-check-no-retry', m_node_check_no_retry), ('single-try_resolve', m_single_resolve),
 ('no-try_resolve-on-kill', m_no_resolve_on_kill), ('trap-reset-before-answered', m_trap_reset),
 ('no-id-clear-on-cut-raise', m_no_id_clear), ('deadline-writes-timeout-as-before', m_deadline_old),
 ('leftover-answer-taken-before-polling', m_leftover_taken), ('print-failure-returns-instead-of-exit', m_print_return),
 ('remembered-signal-never-acted-on', m_pending_ignored),
 ('kill-before-the-raise-is-remembered', m_before_pending), ('earlier-idless-close-counts', m_no_closed_reset),
]
env = dict(os.environ)
for name, fn in MUT:
    if only and name not in only: continue
    path = os.path.join(work, name + '.sh')
    open(path, 'w').write(fn(src)); os.chmod(path, 0o755)
    subprocess.run(['bash', '-n', path], check=True)
    env['EMIT_SCRIPT'] = path
    r = subprocess.run(['nice', '-n', '19', 'bash', os.path.join(repo, 'test/scripts/escalation-kill-window.test.sh')],
                       cwd=repo, env=env, capture_output=True, text=True)
    fails = [l.strip()[5:] for l in r.stdout.splitlines() if l.startswith('  FAIL ')]
    print('MUTATION %s: exit %d, %d failing checks' % (name, r.returncode, len(fails)))
    for f in fails[:6]: print('    ' + f[:150])
    if len(fails) > 6: print('    ... %d more' % (len(fails) - 6))
    sys.stdout.flush()
