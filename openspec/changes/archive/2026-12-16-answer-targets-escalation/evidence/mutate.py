#!/usr/bin/env python3
# CON-216 mutation run. Each mutation edits one file, runs the narrowest test
# command that should notice, records the raw failing lines, and restores the
# file with `git checkout`. A mutation whose test still passes is reported as SURVIVED.
import subprocess, sys, os

ANS = "node --test test/answer-targets.test.js"
ESC = "node --test test/escalations.test.js"
STO = "node --test test/store-targets.test.js"
RED = "node --test test/reducer-targets.test.js"
CTL = "node --test test/escalation-targets.test.js"
OLD = "node --test test/answer-targets-old-render.test.js"
WAIT = "bash test/scripts/escalation-waiter-target.test.sh"
GATE = "bash test/scripts/check-gate-verdicts.test.sh"

A = "lib/cli/answer.js"; E = "lib/ui/escalations.js"; S = "lib/ui/store.js"; R = "lib/ui/reducer.js"
C = "lib/ui/controllers/escalation.js"; M = "core/scripts/emit-event.sh"; G = "core/scripts/lib/gate-verdicts.cjs"

MUTS = [
 # name, file, old, new, test command
 ("M01 CLI row: several open, no id -> answers anyway", E, "if (open.length > 1) return { refuse: { code: 1, kind: 'several', open } };", "", ANS),
 ("M02 CLI row: latest already answered, no id -> picks the older open one", E, "if (!latest.open) return { refuse: { code: 2, kind: 'latest-answered', open } };", "if (!latest.open) return { raise: open[0] };", ANS),
 ("M03 CLI row: unknown id -> falls back to the latest raise", E, "if (!hit) return { refuse: { code: 1, kind: 'unknown', open } };", "if (!hit) return { raise: list[list.length - 1] || null };", ANS),
 ("M04 CLI row: id already answered -> answers it again", E, "if (!hit.open) return { refuse: { code: 2, kind: 'answered', open } };", "", ANS),
 ("M05 CLI row: empty id treated as no id", A, "E.pickTarget(list, flags['escalation-id'])", "E.pickTarget(list, flags['escalation-id'] || undefined)", ANS),
 ("M06 unknown option dropped silently", A, "errors.push('unknown option ' + a.split('=')[0]);", "", ANS),
 ("M07 option without value dropped silently", A, "else errors.push('--' + bare[1] + ' needs a value');", "else { /* dropped */ }", ANS),
 ("M08 option given twice accepted", A, "if (Object.prototype.hasOwnProperty.call(flags, name)) errors.push", "if (false) errors.push", ANS),
 ("M09 third positional accepted", A, "if (pos.length > 2) {", "if (pos.length > 99) {", ANS),
 ("M10 size limit not enforced", A, "> E.MAX_EVENT_LINE", "> 1e9", ANS),
 ("M11 ticket form not checked", A, "if (!TICKET_RE.test(ticketArg)) {", "if (false) {", ANS),
 ("M12 no repository: falls back to the directory", A, "const root = mainCheckout(dir);", "const root = mainCheckout(dir) || dir;", ANS),
 ("M13 no emit-event.sh: continues", A, "    .find((f) => fs.existsSync(f));", "    .find((f) => fs.existsSync(f)) || path.join(root, 'none.sh');", ANS),
 ("M14 one log: uses --out/cwd instead of the main checkout", A, "const root = mainCheckout(dir);", "const root = dir;", ANS),
 ("M15 one log: ticket not upper-cased", A, "ticket: ticketArg.toUpperCase()", "ticket: ticketArg", ANS),
 ("M16 shape checked against the latest raise, not the chosen one", A, "const shape = E.shapeOf(raise);", "const shape = E.shapeOf(list[list.length - 1] || null);", ANS),
 ("M17 target not passed to the store", A, "store.writeAnswer(root, ticket, value, target)", "store.writeAnswer(root, ticket, value)", ANS),
 ("M18 refusal does not say nothing was recorded", A, "const tail = /nothing was recorded/.test(msg) ? '' : ' \\u2014 nothing was recorded';", "const tail = '';", ANS),
 ("M19 list: printed command names a wrong id", E, "'--escalation-id', q(r.id)]", "'--escalation-id', q('X')]", ANS),
 ("M20 list: control characters kept", E, "replace(/[\\u0000-\\u001f\\u007f-\\u009f]/g, ' ')", "replace(/$^/g, ' ')", ANS),
 ("M21 list: question not clipped", E, "s.length > 200 ?", "s.length > 20000 ?", ANS),
 ("M22 list: one command for a multi-part escalation", E, "const multi = Array.isArray(r.subQuestions) && r.subQuestions.length > 0;", "const multi = false;", ANS),
 ("M23 list: no quoting", E, "const q = (s) => (/^[A-Za-z0-9_@%+=:,./-]+$/.test(s) ? s : shQuote(s));", "const q = (s) => s;", ANS),
 ("M24 list: --out not kept", E, "if (ctx.out !== undefined) parts.push(q('--out=' + ctx.out));", "", ANS),
 ("M25 list: --channel not kept", E, "if (ctx.channel !== undefined) parts.push(q('--channel=' + ctx.channel));", "", ANS),
 ("M26 exit 2: no warning that the value belonged to the answered question", A, "console.error('The value you gave belonged to the question already answered.');", "", ANS),
 ("M27 still-open line does not name the missing parts", A, "(missing.length ? missing.join(', ') : 'none')", "'?'", ANS),
 ("M28 open rule: an id-less answer closes a raise that has an id", E, "if (id) hit = list.find((r) => r.id === id);\n      else for", "hit = list.find((r) => r.open);\n      if (false) for", ESC),
 ("M29 open rule: a timeout closes a raise", E, "} else if (ev.kind === 'escalation.answered') {", "} else if (ev.kind === 'escalation.answered' || ev.kind === 'escalation.timeout') {", ESC),
 ("M30 store: superseded not refused", S, "if (!target.allowOlder || !safe) {", "if (false) {", STO),
 ("M31 store: older raise written to answer.json", S, "file: path.join(answersDir(root, ticket), id + '.json'), raise", "file: answerPath(root, ticket), raise", STO),
 ("M32 store: raise without id found by position, not time", S, "list.find((r) => !r.id && r.t === target.raisedAt)", "list[list.length - 1]", STO),
 ("M33 store: unknown id falls back to the latest raise", S, "const raise = id ? list.find((r) => r.id === id) :", "const raise = id ? (list.find((r) => r.id === id) || list[list.length - 1]) :", STO),
 ("M34 store: id taken as a path", S, "const safe = id && /^[A-Za-z0-9#_.-]+$/.test(id) && id !== '.' && id !== '..';", "const safe = true;", STO),
 ("M35 reducer: another raise's event acts on the shown escalation", R, "  return !run.escalation || run.escalation.escalationId !== id;", "  return false;", RED),
 ("M36 reducer: an unknown id counts as another raise", R, "if (!known || !known.has(id)) return false;", "", RED),
 ("M37 reducer: the shown raise's own event is ignored", R, "  return !run.escalation || run.escalation.escalationId !== id;", "  return true;", RED),
 ("M38 reply box: submit uses the escalation on screen, not the one it opened for", C, "const target = (S.escalationReply && S.escalationReply.target) || shownTarget(ctx, ticket);\n  const result = ctx.deps.store.writeAnswer", "const target = shownTarget(ctx, ticket);\n  const result = ctx.deps.store.writeAnswer", CTL),
 ("M39 banner reply box: submit uses the escalation on screen", C, "(S.globalEscalationReply && S.globalEscalationReply.target) || shownTarget(ctx, ticket)", "shownTarget(ctx, ticket)", CTL),
 ("M40 reply box does not store its target when it opens", C, "if (target) S.escalationReply.target = target;", "", CTL),
 ("M41 banner reply box does not store its target", C, "if (target) S.globalEscalationReply.target = target;", "", CTL),
 ("M42 wizard step not restarted when the shown escalation changes", C, "  S.escalationShown = key;\n  S.escalationSubIndex = resumeStep(ctx, S.escalationTicket);", "  S.escalationShown = key;", CTL),
 ("M43 wizard sub-answer write loses its target", C, "total, question, subQuestions, target);", "total, question, subQuestions);", CTL),
 ("M44 await: always reads answer.json (newer raise not noticed)", M, 'status="$(raise_info status)"', 'status=latest', WAIT),
 ("M45 await: own file is answer.json", M, 'own="${RUN_DIR}/answers/${ESCALATION_ID}.json"', 'own="$ANSWER_FILE"', WAIT),
 ("M46 await: writes a second escalation.answered for its own file", M, 'try_resolve_from "$own" "$own" 0', 'try_resolve_from "$own" "$own" 1', WAIT),
 ("M47 await: events carry the newest raise's id, not its own", M, 'if [ "${AWAIT_OWN:-0}" -eq 1 ]; then printf', 'if false; then printf', WAIT),
 ("M48 await: a cut raise line keeps an id that is not in the log", M, '[ "${OWN_ID_LOGGED:-0}" = "1" ] || ESCALATION_ID=""', ':', WAIT),
 ("M49 await: a waiter without an id takes a newer raise's answer", M, '(!id && raises.length > n ? "newer" : "latest")', '"latest"', WAIT),
 ("M50 gate: an answer to an escalation raised before the verdict counts", G, "return after.slice(0, i).some((e) => e.kind === 'escalation.raised' && e.escalation_id === id);", "return true;", GATE),
 ("M51 gate: an answer without an id no longer counts", G, "if (id === undefined || id === null || id === '') return true;", "if (id === undefined || id === null || id === '') return false;", GATE),
 ("M52 old render: the command needs a newer script (waits for answers/ only)", A, "recordAnswered(place, extraArgs);\n  console.log(green('answered') + ' ' + ticket + ' \\u2014 escalation.answered recorded');", "console.log(green('answered') + ' ' + ticket + ' \\u2014 escalation.answered recorded');", OLD),
 ("M53 cycle 2: the poll loop does not call resyncShown", "lib/ui/watch.js", "else escalationController.resyncShown(ctx);", "", "node --test --test-name-pattern=CON-216 test/watch.test.js"),
 ("M54 cycle 2: --sub list shows no sub-question text", E, "lines.push('      sub-question ' + ctx.sub + ': ' + clean(r.subQuestions[ctx.sub - 1] && r.subQuestions[ctx.sub - 1].question));", "lines.push('      question: ' + clean(r.question));", ANS),
 ("M55 cycle 2: a --sub that does not fit is still used", E, "ctx.sub >= 1 && ctx.sub <= r.subQuestions.length)", "true)", ANS),
 ("M56 cycle 2: single question gets --sub in its command", E, "if (sub !== undefined) parts.push('--sub', String(sub));", "if (ctx.sub !== undefined) parts.push('--sub', String(ctx.sub));", ANS),
 ("M57 cycle 2: .answer-snap file is not removed", M, "    rm -f \"$snap\"\n    return $rc", "    return $rc", WAIT),
 ("M59 cycle 2: malformed marker next to answer.json", M, 'local warn_marker="$answer_path.malformed-warned"', 'local warn_marker="$ANSWER_FILE.malformed-warned"', WAIT),
 ("M60 cycle 2: a raise after its own answer counts", G, "return after.slice(0, i).some(", "return after.some(", GATE),
 ("M61 cycle 2: size margin back to 150", E, "const SESSION_MARGIN = 150 + 100;", "const SESSION_MARGIN = 150;", ESC),
 ("M62 cycle 2: command.md says the wrong thing again", "adapters/claude-code/command.md", "with several open and no `--escalation-id <id>`, it records", "(add `--escalation-id <id>` when several are open: it then refuses, records", ANS),
]

def sh(cmd):
    env = dict(os.environ)
    p = subprocess.run(["nice", "-n", "19", "bash", "-c", cmd], capture_output=True, text=True, env=env)
    return p.returncode, p.stdout + p.stderr

def main():
    only = sys.argv[1:]
    for name, f, old, new, cmd in MUTS:
        if only and not any(name.startswith(o) for o in only): continue
        src = open(f).read()
        if old not in src:
            print("== %s\n   COULD NOT APPLY (text not found)" % name); continue
        open(f, "w").write(src.replace(old, new, 1))
        try:
            rc, out = sh(cmd)
        finally:
            subprocess.run(["git", "checkout", "--", f], check=True)
        lines = [l for l in out.splitlines() if l.startswith("not ok") or l.strip().startswith("FAIL") or l.startswith("# fail") or l.startswith("passed:") or "passed," in l]
        print("== %s\n   file: %s\n   test: %s\n   exit: %s -> %s" % (name, f, cmd, rc, "RED (caught)" if rc != 0 else "SURVIVED"))
        for l in lines[:10]: print("   " + l.strip())
        sys.stdout.flush()

main()
