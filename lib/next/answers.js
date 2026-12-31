'use strict';

// The one place `next` reads recorded answers from, so a change to how an
// owner's answer is proved changes this file and no other. Gate overrides are
// NOT read here: only the gate-verdict module decides those.
//
// What the log says an answer was chooses among next steps only. An answer that
// lets a review pass is the owner's verified form answer (CON-339): `verified`.

const { verify } = require('../../core/scripts/lib/answer-verify.cjs');

// Sources whose answer may choose what happens next. The form hook's own record
// is not the answer, and an orchestrator that answers itself decides nothing.
const ACCEPTED = [undefined, 'human', 'driver'];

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
// latest raise before it.
function raises(events) {
  const found = [];
  for (const ev of events) {
    if (ev.kind === 'escalation.raised') {
      found.push({ event: ev, answer: null, ignored: null });
    } else if (ev.kind === 'escalation.answered' && ev.answer_source !== 'form-hook') {
      const raise = ev.escalation_id
        ? found.filter((r) => r.event.escalation_id === ev.escalation_id).pop()
        : found[found.length - 1];
      if (!raise) continue;
      if (ACCEPTED.includes(ev.answer_source)) raise.answer = ev;
      else raise.ignored = ev;
    }
  }
  return found;
}

// Does this raise offer `token` as an option?
function offers(raise, token) {
  const lists = [raise.options, ...listOf(raise.sub_questions).map((q) => q && q.options)];
  return lists.some((o) => (Array.isArray(o) ? o : String(o || '').split(',')).map((s) => String(s).trim()).includes(token));
}

// The owner's verified form answer choosing `token` for the raise event, as
// { sha: the commit the question was about, at: when }, or null.
function verified(root, raise, token) {
  const found = verify(root, raise.escalation_id);
  if (found.status !== 'owner') return null;
  const parts = found.parts.filter((p) => p.offered.includes(token));
  if (!parts.length || parts.some((p) => p.option !== token || p.headSha !== parts[0].headSha)) return null;
  return { sha: parts[0].headSha, at: Math.min(...parts.map((p) => p.since)) };
}

module.exports = { raises, values, offers, verified };
