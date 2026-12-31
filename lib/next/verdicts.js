'use strict';

// The one place `next` reads review verdicts from, so a new verdict field (a
// round, classed findings) changes this file and no other.

const { cleanProblem } = require('../../core/scripts/lib/gate-verdicts.cjs');

const ROLE_OF = { evaluator: 'evaluator', final: 'skeptic' };
const PASSING = { evaluator: 'PASS', final: 'CONFIRM' };
const REFUSING = { evaluator: 'FAIL', final: 'REFUTE' };

// 'evaluator' or 'final' for a verdict `next` covers, else null.
function gateOf(ev) {
  if (ev.kind !== 'verdict') return null;
  if (ev.role === 'evaluator') return 'evaluator';
  return ev.role === 'skeptic' && ev.gate === 'final' ? 'final' : null;
}

function read(ev) {
  const gate = gateOf(ev);
  return {
    gate,
    verdict: String(ev.verdict),
    passed: ev.verdict === PASSING[gate],
    refused: ev.verdict === REFUSING[gate],
    sha: typeof ev.head_sha === 'string' ? ev.head_sha : '',
    ref: typeof ev.ref === 'string' ? ev.ref : '',
    round: Number.isInteger(ev.round) ? ev.round : null,
  };
}

// CON-352: a passing verdict that the gate check does not count, whatever its
// report says: no record of a clean worktree, or a report that a verdict
// without one used. Like one with no report, the review is run again.
function unclean(events, ev) {
  return read(ev).passed && cleanProblem(events, ev) !== '';
}

// Refused rounds of a gate among `events`. A refusal with no usable report is
// no verdict. Final refusals of one commit (two skeptics on the same code) are
// one round; without a commit, those that state one round in one run are. The
// emitter counts rounds from each run.start, so a stated number says nothing
// across runs.
function refusedRounds(events, gate, hasReport) {
  const rounds = new Set();
  let run = 0;
  events.forEach((ev, i) => {
    if (ev.kind === 'run.start') run += 1;
    if (gateOf(ev) !== gate) return;
    const v = read(ev);
    if (!v.refused || !hasReport(ev)) return;
    if (gate === 'final' && v.sha) rounds.add('sha ' + v.sha);
    else if (v.round !== null) rounds.add('run ' + run + ' round ' + v.round);
    else rounds.add('event ' + i);
  });
  return rounds.size;
}

module.exports = { ROLE_OF, gateOf, read, unclean, refusedRounds };
