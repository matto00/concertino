'use strict';

// The one place `next` reads recorded answers from. What the log says an answer
// was chooses among next steps only: an answer that lets a review pass is
// decided by the gate-verdict module alone (CON-339, `ownerAnswer`), never here.

// Sources whose answer may choose what happens next. The form hook's own record
// is not the answer, and an orchestrator that answers itself decides nothing.
const ACCEPTED = [undefined, 'human', 'owner', 'driver'];
// CON-342: a question raised for the form is answered by the form or a ruling.
const { FORM_SOURCES } = require('../../core/scripts/lib/answer-verify.cjs');

function listOf(value) {
  if (Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
}

// Every value of one `escalation.answered` event (one question or several).
function values(ev) {
  return [ev.answer, ...listOf(ev.sub_answers)].filter((v) => typeof v === 'string').map((v) => v.trim());
}

// The raises among `events`, each with the accepted answer to it, or null. An
// answer is tied to its raise by escalation_id; one without an id answers the
// latest raise before it. A raise that says `replaces=<id>` takes that earlier
// question out: it is not waited for and its answer chooses nothing.
function raises(events) {
  const found = [];
  for (const ev of events) {
    if (ev.kind === 'escalation.raised') {
      const old = ev.replaces ? found.findIndex((r) => r.event.escalation_id === ev.replaces) : -1;
      if (old !== -1) found.splice(old, 1);
      found.push({ event: ev, answer: null, ignored: null });
    } else if (ev.kind === 'escalation.answered' && ev.answer_source !== 'form-hook') {
      const raise = ev.escalation_id
        ? found.filter((r) => r.event.escalation_id === ev.escalation_id).pop()
        : found[found.length - 1];
      if (!raise) continue;
      // Anything else leaves a form question open, and closes another one.
      const form = raise.event.answer_via === 'form';
      if ((form ? FORM_SOURCES : ACCEPTED).includes(ev.answer_source)) raise.answer = ev;
      else if (!form) raise.ignored = ev;
    }
  }
  return found;
}

// Does this raise offer `token` as an option?
function offers(raise, token) {
  const lists = [raise.options, ...listOf(raise.sub_questions).map((q) => q && q.options)];
  return lists.some((o) => (Array.isArray(o) ? o : String(o || '').split(',')).map((s) => String(s).trim()).includes(token));
}

module.exports = { raises, values, offers };
