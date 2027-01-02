'use strict';

// A run's log is data anyone who can write it controls, and `next` hands its
// values to a shell and to git. Everything goes through here: a value is held to
// a strict shape or it is refused by name. Nothing is quoted and hoped for.

// No `m` flag anywhere: `^` and `$` are the ends of the whole value.
const SHAPES = {
  ticket: /^[A-Za-z#][A-Za-z0-9_-]{0,62}[0-9]$/,
  role: /^orchestrator$/,
  agent: /^(executor|evaluator|skeptic|auditor)$/,
  gate: /^(design|evaluator|final|merge)$/,
  rounds: /^[1-9][0-9]{0,2}$/,
  reason: /^[a-z][a-z-]{0,63}$/,
  outcome: /^(finished|error|empty)$/,
  escalation_id: /^[A-Za-z0-9#][A-Za-z0-9#_-]{0,127}$/,
  agent_id: /^[A-Za-z0-9_][A-Za-z0-9_-]{0,127}$/,
  commit: /^[0-9a-f]{7,64}$/,
  head: /^[0-9a-f]{7,64}$/,
  branch: /^[A-Za-z0-9_][A-Za-z0-9._/#+-]{0,254}$/,
  speed: /^[A-Za-z0-9_][A-Za-z0-9_-]{0,63}$/,
  // An absolute path with nothing a double-quoted shell word would act on.
  worktree: /^\/[^`$"\\\x00-\x1f]*$/,
  // What `next` gives as an action's id, and all that `done` takes.
  action_id: /^(spawn|resume|run|raise|wait|write|finished)\.([a-z-]+)\.([a-z+-]+)\.([0-9]+)\.([0-9a-f]+|-)$/,
  // A report path; where there are two, each is held to it.
  report: /^\/[^`$"\\\x00-\x1f]*$/,
  fix_before_merge: /^\/[^`$"\\\x00-\x1f]*$/,
  change_dir: /^\/[^`$"\\\x00-\x1f]*$/,
  premise: /^\/[^`$"\\\x00-\x1f]*$/,
  triage: /^\/[^`$"\\\x00-\x1f]*$/,
  dev_port: /^[1-9][0-9]{0,4}$/,
  backend_port: /^[1-9][0-9]{0,4}$/,
};

const absent = (value) => value === undefined || value === null || value === '';
const safe = (name, value) => typeof value !== 'object' && SHAPES[name].test(String(value));

// An `emit-event.sh` call, as text and as an argument list. An absent field is
// left out; a present one of the wrong shape gives { unsafe: <field> } and no
// command at all.
function emitCommand(kind, fields) {
  const argv = ['scripts/concertino/emit-event.sh', kind];
  for (const [name, value] of Object.entries(fields)) {
    if (absent(value)) continue;
    if (!safe(name, value)) return { unsafe: name };
    argv.push(name + '=' + value);
  }
  // Every shape above is free of shell syntax, and `kind` is this code's own.
  return { command: argv.join(' '), argv };
}

// `String()` throws on an object that brings its own `toString` or `valueOf`, as
// one parsed from a log line can.
function throwsAsText(value) {
  const left = [value];
  while (left.length) {
    const v = left.pop();
    if (!v || typeof v !== 'object') continue;
    if (['toString', 'valueOf'].some((k) => Object.prototype.hasOwnProperty.call(v, k))) return true;
    for (const inner of Object.values(v)) left.push(inner);
  }
  return false;
}

// Fields a log line holds as JSON text, which the readers parse.
const ENCODED = ['sub_questions', 'sub_answers'];
const decoded = (value) => { try { return JSON.parse(value); } catch { return null; } };

// One event of a log with every such value replaced, and whether there was one.
function neutral(event) {
  const bad = Object.keys(event).filter((k) => throwsAsText(ENCODED.includes(k) && typeof event[k] === 'string'
    ? decoded(event[k]) : event[k]));
  if (!bad.length) return { event, crafted: false };
  const copy = Object.assign({}, event);
  for (const k of bad) copy[k] = 'crafted';
  return { event: copy, crafted: true };
}

// A sentence that may quote a log value and may end up in a shell argument.
const plain = (text) => String(text).replace(/[`$"\\\x00-\x1f]/g, '?').slice(0, 500);

module.exports = { SHAPES, absent, safe, emitCommand, neutral, plain };
