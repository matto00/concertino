#!/usr/bin/env python3
"""Runs each mutation on a COPY of core/scripts and the new test against it.
usage: mutate.py <worktree> <scratch> <out-file>"""
import subprocess, shutil, os, sys, re
wt, scratch, out = sys.argv[1:4]
MUTS = [
 ("M01 the design gate is not asserted", "lib/gate-verdicts.cjs",
  "  { id: 'design', role: 'skeptic', gate: 'design', ok: 'CONFIRM', answer: 'proceed-to-execution' },\n", ""),
 ("M02 the first verdict of a gate counts, not the latest", "lib/gate-verdicts.cjs",
  "const at = now[now.length - 1];", "const at = now[0];"),
 ("M03 verdicts from before the last run.start count", "lib/gate-verdicts.cjs",
  "const now = mine.filter((i) => i > start);", "const now = mine.filter((i) => i > -1);"),
 ("M04 a verdict needs no report", "lib/gate-verdicts.cjs",
  "const problem = ev.verdict === g.ok ? reportProblem(ev.ref, dirs) :", "const problem = ev.verdict === g.ok ? '' :"),
 ("M05 a report outside the run's record counts", "lib/gate-verdicts.cjs",
  "if (!dirs.some((d) => real.startsWith(d + path.sep))) return", "if (false) return"),
 ("M06 the evaluator gets an owner override", "lib/gate-verdicts.cjs",
  "{ id: 'evaluator', role: 'evaluator', gate: null, ok: 'PASS', answer: null }", "{ id: 'evaluator', role: 'evaluator', gate: null, ok: 'PASS', answer: 'proceed-to-delivery' }"),
 ("M07 an owner answer before the verdict clears the gate", "lib/gate-verdicts.cjs",
  "events.slice(at + 1).some(", "events.some("),
 ("M08 a verdict emitted as any role counts", "lib/gate-verdicts.cjs",
  "e.kind === 'verdict' && e.role === g.role && (g.gate === null || e.gate === g.gate)", "e.kind === 'verdict' && (g.gate === null || e.gate === g.gate)"),
 ("M09 a skeptic verdict of any gate counts for every gate", "lib/gate-verdicts.cjs",
  "(g.gate === null || e.gate === g.gate)", "true"),
 ("M10 a log with no run.start is accepted", "lib/gate-verdicts.cjs",
  "if (start === -1) return out('fail', 'MISSING', '', 'no run.start in the event log, so no verdict counts');", ""),
 ("M11 the override needs no verdict of that gate", "lib/gate-verdicts.cjs",
  "  if (now.length === 0) {", "  if (now.length === 0 && g.answer && events.some((e) => e.kind === 'escalation.answered' && e.answer === g.answer)) return out('override', 'MISSING', '', g.answer);\n  if (now.length === 0) {"),
 ("M12 moved code is not compared (no stale check)", "check-gate-verdicts.sh",
  '  [ "$EVAL_OK" = yes ] && stale_check evaluator "$EVAL_SHA"', '  :'),
 ("M13 the final verdict is not compared with the code", "check-gate-verdicts.sh",
  '    stale_check skeptic "$FINAL_SHA"', '    :'),
 ("M14 a stale review is judged and exits 4 although a gate already fails", "check-gate-verdicts.sh",
  'if [ "$FAILED" -eq 0 ]; then\n  [ "$EVAL_OK" = yes ] && stale_check evaluator "$EVAL_SHA"\n  if [ "$FINAL_OK" = yes ]; then\n    stale_check skeptic "$FINAL_SHA"\n  elif [ "$FINAL_OVERRIDE" = yes ]; then\n    echo "NOTE skeptic content check not performed — skeptic gate cleared by owner override" >&2\n  fi\nfi\n\n[ "$FAILED" -ne 0 ] && exit 1\n[ "$STALE" -ne 0 ] && exit 4',
  '[ "$EVAL_OK" = yes ] && stale_check evaluator "$EVAL_SHA"\n[ "$FINAL_OK" = yes ] && stale_check skeptic "$FINAL_SHA"\n[ "$STALE" -ne 0 ] && exit 4\n[ "$FAILED" -ne 0 ] && exit 1'),
 ("M15 the planning prefix is not ignored by the comparison", "check-gate-verdicts.sh",
  '":(exclude)${ARCHIVE_PREFIX}/*"', '":(exclude)NO-SUCH-PREFIX/*"'),
 ("M16 a missing reviewed SHA passes", "check-gate-verdicts.sh",
  '    STALE=1\n    echo "STALE ${role} verdict has no recorded head_sha — cannot verify reviewed source" >&2\n    return', '    return'),
 ("M17 assert-phase delivery does not call the assertion", "assert-phase.sh",
  '"${SCRIPT_DIR}/check-gate-verdicts.sh" "$WORKTREE_PATH" "$GATE_TICKET"', 'true "$WORKTREE_PATH" "$GATE_TICKET"'),
 ("M18 check-pr-mergeable finds no run, so checks nothing", "check-pr-mergeable.sh",
  'GV_TICKET="$(find_run_by_branch "${GV_ROOT}/.concertino/runs" "$BRANCH" "$WORKTREE_PATH")"', 'GV_TICKET=""'),
 ("M19 check-pr-mergeable only checks the run of this worktree path", "lib/find-run.sh",
  '    if [ -z "$best" ] || [ "$mine" -gt "$best_here" ]', '    [ "$mine" -eq 1 ] || continue\n    if [ -z "$best" ] || [ "$mine" -gt "$best_here" ]'),
 ("M20 --update-base does not soften a stale review", "check-pr-mergeable.sh",
  'if [ "$GV_RC" -eq 4 ] && [ "$UPDATE_BASE" -eq 1 ]; then', 'if [ "$GV_RC" -eq 4 ] && [ "$UPDATE_BASE" -eq 99 ]; then'),
 ("M21 check-merge-readiness ignores the assertion", "check-merge-readiness.sh",
  '    1) FAILED=1 ;;\n    4) STALE=1 ;;', '    1) : ;;\n    4) : ;;'),
 ("M22 a stale review at readiness is a plain pass", "check-merge-readiness.sh",
  '    4) STALE=1 ;;', '    4) : ;;'),
 ("M24 a verdict that reviewed the head still needs the base", "check-gate-verdicts.sh",
  '    [ "$(git_child -C "$WORKTREE_PATH" rev-parse "${reviewed}^{commit}" 2>/dev/null)" = "$HEAD_SHA" ] && return\n', ''),
 ("M25 assert-phase delivery passes a STALE line", "assert-phase.sh",
  'STALE\\ *) fail "$gv_line" ;;', 'STALE\\ *) : ;;'),
 ("M26 check-pr-mergeable lets a refused review through", "check-pr-mergeable.sh",
  '    [ "$GV_RC" -eq 4 ] && exit 4\n    exit 1', '    :'),
 ("M23 a new run.start does not end the run (the run is the whole log)", "lib/gate-verdicts.cjs",
  "const start = events.map((e) => e.kind).lastIndexOf('run.start');", "const start = events.map((e) => e.kind).indexOf('run.start');"),
]
only = sys.argv[4:] 
res = []
def run_test(scripts, test, extra_env=None):
    env = dict(os.environ, TMPDIR=scratch, CONCERTINO_TEST_SCRIPTS_DIR=scripts)
    p = subprocess.run(['nice','-n','19','bash', os.path.join(wt,'test/scripts',test)], cwd=wt, env=env, capture_output=True, text=True)
    return p.returncode, p.stdout + p.stderr
with open(out,'w') as f:
    f.write("# Mutations of core/scripts, each applied to a COPY and run against test/scripts/check-gate-verdicts.test.sh\n")
    f.write("# (CONCERTINO_TEST_SCRIPTS_DIR points at the copy; the files in the worktree are never edited).\n")
    f.write("# Every mutation must turn at least one case red; the control run must be green.\n\n")
    rc, o = run_test(os.path.join(wt,'core/scripts'), 'check-gate-verdicts.test.sh')
    f.write("CONTROL (unmutated): exit=%d  %s\n\n" % (rc, o.strip().splitlines()[-1])); f.flush()
    bad = 0
    for name, rel, old, new in MUTS:
        cp = os.path.join(scratch, 'mut-scripts')
        shutil.rmtree(cp, ignore_errors=True)
        shutil.copytree(os.path.join(wt,'core/scripts'), cp)
        path = os.path.join(cp, rel)
        s = open(path).read()
        if s.count(old) != 1:
            f.write("%s\n  PATCH FAILED: pattern found %d times in %s\n\n" % (name, s.count(old), rel)); bad += 1; continue
        open(path,'w').write(s.replace(old, new))
        rc, o = run_test(cp, 'check-gate-verdicts.test.sh')
        fails = [l.strip() for l in o.splitlines() if l.startswith('  FAIL ')]
        f.write("%s\n  file: %s\n  test exit=%d  %s\n" % (name, rel, rc, o.strip().splitlines()[-1]))
        for l in fails[:6]: f.write("    %s\n" % l)
        if len(fails) > 6: f.write("    ... and %d more\n" % (len(fails)-6))
        if rc == 0: f.write("  !! NOT CAUGHT\n"); bad += 1
        f.write("\n"); f.flush()
    f.write("mutations not caught or not applied: %d\n" % bad)
shutil.rmtree(os.path.join(scratch,'mut-scripts'), ignore_errors=True)
