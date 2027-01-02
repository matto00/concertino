// concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/lib/verdict-repeats.cjs (the next sync overwrites local edits)
'use strict';
// verdict-repeats.cjs (CON-215)
//
// One rule, in one place, for the readers that count or order `verdict`
// events (gate-verdicts.cjs, the fleet verdict rates): a retried emit must not
// change a count or a gate answer. The log is never edited; a repeat is only
// left out by the reader.
//
// A `verdict` event is a repeat when an EARLIER `verdict` event in the same
// list meets all of these:
//   - every field other than `t`, `session` and the ones the emitter computes,
//     `round`, `tree` (CON-328), `clean`, `dirty` (CON-352) and `carried`
//     (CON-370), is identical,
//   - it has a non-empty `ref` (a verdict with no report is never provably the
//     same review),
//   - no `run.start` lies between the two,
//   - it was written no more than WINDOW_MS earlier.
// The earlier verdict may be ANY verdict in that window, not only the one just
// before, so a late re-emit of an older review (REFUTE r1, CONFIRM r2, REFUTE
// r1 again) is a repeat and cannot supersede the newer one. Each review writes
// a new report, so two genuine reviews never share a ref.

const WINDOW_MS = 60000;

const NOT_IDENTITY = ['t', 'session', 'round', 'tree', 'clean', 'dirty', 'carried'];

// Key-order independent identity of everything the caller said.
function identity(e) {
  const keys = Object.keys(e).filter((k) => !NOT_IDENTITY.includes(k)).sort();
  return JSON.stringify(keys.map((k) => [k, e[k]]));
}

const hasRef = (e) => typeof e.ref === 'string' && e.ref !== '';
const isTime = (t) => typeof t === 'number' && Number.isFinite(t);

// Indexes (into `events`) of the verdict events that are repeats.
function repeatIndexes(events) {
  const repeats = new Set();
  let seen = []; // verdicts since the last run.start: { t, id }
  events.forEach((e, i) => {
    if (!e || typeof e !== 'object') return;
    if (e.kind === 'run.start') { seen = []; return; }
    if (e.kind !== 'verdict') return;
    const id = identity(e);
    if (hasRef(e) && isTime(e.t)
      && seen.some((p) => p.id === id && isTime(p.t) && e.t - p.t >= 0 && e.t - p.t <= WINDOW_MS)) {
      repeats.add(i);
    }
    seen.push({ t: e.t, id });
  });
  return repeats;
}

// `events` without its repeats, in the same order.
function withoutRepeats(events) {
  const repeats = repeatIndexes(events);
  return repeats.size === 0 ? events : events.filter((e, i) => !repeats.has(i));
}

module.exports = { repeatIndexes, withoutRepeats, WINDOW_MS };
