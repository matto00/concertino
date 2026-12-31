'use strict';

// CON-216: which escalations of a run exist, which are still open, which one
// an answer targets, and how the open ones are listed to a human. Pure: it
// takes the events of one run and never touches the disk. The answer command,
// store.js and the dashboard all use this one reading of the log.

const { toOptions, parseSubQuestions } = require('./reducer');
const { shQuote } = require('./shquote');
const { FORM_SOURCES } = require('../../core/scripts/lib/answer-verify.cjs');

// emit-event.sh drops the fields of an event line longer than this.
const MAX_EVENT_LINE = 4000;
// Room for the optional "session" field emit-event.sh adds (up to 128 bytes)
// and for a project name from its config file up to 100 characters longer
// than the folder name used here.
const SESSION_MARGIN = 150 + 100;

const idOf = (ev) => (typeof ev.escalation_id === 'string' && ev.escalation_id !== '' ? ev.escalation_id : null);

// Every raise in log order. A raise with an id is closed by an answer with
// that id. A raise without an id is closed by the next answer without an id,
// which takes the most recent such raise (the pairing fleet/metrics.js uses).
// A timeout, a discarded answer and a malformed report close nothing. CON-342:
// a form question is closed only by the owner's answer or a ruling.
function listEscalations(events) {
  const list = [];
  for (const ev of events || []) {
    if (ev.kind === 'escalation.raised') {
      list.push({
        id: idOf(ev),
        t: ev.t,
        question: ev.question || '',
        options: toOptions(ev.options),
        subQuestions: parseSubQuestions(ev.sub_questions),
        open: true,
        latest: false,
        // CON-342: raised for the form, so only the form (or a ruling) answers it.
        ...(ev.answer_via === 'form' ? { form: true } : {}),
      });
    } else if (ev.kind === 'escalation.answered' && ev.answer_source !== 'form-hook') { // CON-335: a record, not an answer
      const id = idOf(ev);
      let hit;
      if (id) hit = list.find((r) => r.id === id);
      else for (let i = list.length - 1; i >= 0 && !hit; i--) if (!list[i].id && list[i].open) hit = list[i];
      if (hit && (!hit.form || FORM_SOURCES.includes(ev.answer_source))) hit.open = false;
    }
  }
  if (list.length) list[list.length - 1].latest = true;
  return list;
}

const openOf = (list) => list.filter((r) => r.open);

// Single or multi-part, as the raise itself says (never as the caller claims).
function shapeOf(raise) {
  if (!raise) return { found: false, multiPart: false, total: 0, subQuestions: [], escalationId: null };
  const subs = Array.isArray(raise.subQuestions) ? raise.subQuestions : [];
  return { found: true, multiPart: subs.length > 0, total: subs.length, subQuestions: subs, escalationId: raise.id };
}

// How the dashboard names the escalation on screen: by id, or by raise time
// when the raise has no id. undefined when the run state carries neither.
function targetOf(esc) {
  if (!esc) return undefined;
  if (typeof esc.escalationId === 'string' && esc.escalationId) return { escalationId: esc.escalationId, raisedAt: esc.raisedAt };
  if (typeof esc.raisedAt === 'number') return { escalationId: null, raisedAt: esc.raisedAt };
  return undefined;
}

// The rows of design.md Decision 2. Returns { raise } (null: the log holds no
// raise, record without an id) or { refuse: { code, kind, open } }.
function pickTarget(list, idFlag) {
  const open = openOf(list);
  if (idFlag !== undefined) {
    const hit = idFlag === '' ? null : list.find((r) => r.id === idFlag);
    if (!hit) return { refuse: { code: 1, kind: 'unknown', open } };
    if (!hit.open) return { refuse: { code: 2, kind: 'answered', open } };
    return { raise: hit };
  }
  if (!list.length) return { raise: null };
  const latest = list[list.length - 1];
  if (!latest.open) return { refuse: { code: 2, kind: 'latest-answered', open } };
  if (open.length > 1) return { refuse: { code: 1, kind: 'several', open } };
  return { raise: latest };
}

// Text of a question for a terminal: no control characters, at most 200.
function clean(text) {
  const s = String(text == null ? '' : text).replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ');
  return s.length > 200 ? s.slice(0, 199) + '…' : s;
}

const q = (s) => (/^[A-Za-z0-9_@%+=:,./-]+$/.test(s) ? s : shQuote(s));

// One entry per open escalation, oldest first, each with a command that can
// be run as printed. ctx: { ticket, value, channel, sub, out } as the caller
// gave them (channel/sub/out may be undefined).
function formatOpenList(open, ctx) {
  const lines = [];
  const command = (r, sub) => {
    const parts = ['concertino', 'answer', q(ctx.ticket), q(ctx.value), '--escalation-id', q(r.id)];
    if (sub !== undefined) parts.push('--sub', String(sub));
    if (ctx.channel !== undefined) parts.push(q('--channel=' + ctx.channel));
    if (ctx.out !== undefined) parts.push(q('--out=' + ctx.out));
    return parts.join(' ');
  };
  for (const r of open) {
    const when = new Date(r.t).toISOString().replace('T', ' ').replace(/\.\d+Z$/, ' UTC');
    if (!r.id) {
      lines.push('  (no id)  raised ' + when + ': ' + clean(r.question));
      lines.push('      it has no id, so it cannot be named; it must be raised again');
      continue;
    }
    lines.push('  ' + r.id + '  raised ' + when);
    const multi = Array.isArray(r.subQuestions) && r.subQuestions.length > 0;
    if (r.form) {
      lines.push('      question: ' + clean(r.question));
      lines.push('      raised for the form: ask it with `concertino ask ' + q(r.id) + '`');
    } else if (!multi) {
      lines.push('      question: ' + clean(r.question));
      if (r.options.length) lines.push('      options: ' + r.options.map(clean).join(', '));
      lines.push('      ' + command(r));
    } else if (/^[0-9]+$/.test(String(ctx.sub)) && ctx.sub >= 1 && ctx.sub <= r.subQuestions.length) {
      // The caller named a sub-question that exists here: show its text.
      lines.push('      sub-question ' + ctx.sub + ': ' + clean(r.subQuestions[ctx.sub - 1] && r.subQuestions[ctx.sub - 1].question));
      lines.push('      ' + command(r, ctx.sub));
    } else {
      r.subQuestions.forEach((sq, i) => {
        lines.push('      sub-question ' + (i + 1) + ': ' + clean(sq && sq.question));
        lines.push('      ' + command(r, i + 1));
      });
    }
  }
  return lines;
}

// Bytes of the escalation.answered line emit-event.sh would write for these
// fields ([key, value] pairs, in order). Over MAX_EVENT_LINE it would drop them.
function answeredLineBytes(spec) {
  const j = JSON.stringify;
  let s = '{"t":1700000000000,"kind":"escalation.answered","project":' + j(spec.project)
    + ',"ticket":' + j(spec.ticket) + ',"role":"orchestrator"';
  for (const [k, v] of spec.fields) s += ',' + j(k) + ':' + j(String(v));
  return Buffer.byteLength(s + '}', 'utf8') + SESSION_MARGIN;
}

module.exports = {
  MAX_EVENT_LINE, listEscalations, openOf, shapeOf, targetOf, pickTarget, formatOpenList, answeredLineBytes,
};
