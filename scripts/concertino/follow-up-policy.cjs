#!/usr/bin/env node
// concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/follow-up-policy.cjs (the next sync overwrites local edits)
'use strict';
// CON-295: the follow-up policy, as commands.
//
//   follow-up-policy.cjs labels priority=<word|0-4> [labels=<JSON array or one name>]
//       Prints the labels a follow-up gets, as one JSON line:
//       {"labels":[...],"parked":true|false,"parent":null}
//   follow-up-policy.cjs dispatch <TICKET_ID>
//       Exits 0 only when the tracker itself gave a complete label list for the
//       ticket and it does not carry the parked label. 3: parked. 1: not read, or a
//       label that differs from the parked label only in case or white space.
//   follow-up-policy.cjs check <NEW_TICKET_ID> [priority=<word|0-4>]   (GitHub: the issue number, #12 or 12)
//       Reads a filed ticket back and compares labels and parent with the policy.
//
// There is no argument, flag or variable that supplies a ticket's labels or skips
// the lookup. The policy is the rendered follow-up-policy.json beside this script.
// With no policy configured, `dispatch` passes and the other commands exit 2.
// docs/config-reference.md lists what code does not enforce.

const R = require('./lib/follow-up-rules.cjs');
const { lookupTicket, LookupError } = require('./lib/ticket-lookup.cjs');

const SCRIPT_DIR = __dirname;
const USAGE = 'usage: follow-up-policy.cjs labels priority=<word> [labels=<JSON array or name>] | dispatch <TICKET_ID> | check <NEW_TICKET_ID> [priority=<word>]';

function say(stream, text) { stream.write(text + '\n'); }
function out(text) { say(process.stdout, text); }
function err(text) { say(process.stderr, text); }
function quote(labels) { return labels.map((l) => JSON.stringify(l)).join(', '); }

// Parses k=v arguments. Splits on the first "=" only.
function parseKv(args, allowed) {
  const kv = {};
  for (const a of args) {
    const i = a.indexOf('=');
    const k = i < 0 ? '' : a.slice(0, i);
    if (!allowed.includes(k) || k in kv) return { error: 'unexpected argument "' + a.split('=')[0] + '"' };
    kv[k] = a.slice(i + 1);
  }
  return { kv };
}

// labels=<JSON array of strings, or one bare name>. Returns an array, or null.
function parseLabelsArg(v) {
  if (v === undefined || v === '') return [];
  if (v.trim().startsWith('[')) {
    try { const j = JSON.parse(v); return Array.isArray(j) && j.every((x) => typeof x === 'string') ? j : null; } catch { return null; }
  }
  if (v.includes(',')) return null;
  return [v];
}

function cmdLabels(policy, args) {
  const p = parseKv(args, ['priority', 'labels']);
  if (p.error) { err('FAIL ' + p.error + '. ' + USAGE); return 1; }
  if (p.kv.priority === undefined) { err('FAIL priority= is required. There is no default: a missing priority is not "none".'); return 1; }
  const priority = R.priorityWord(p.kv.priority);
  if (priority === null) { err('FAIL unknown priority "' + p.kv.priority + '". Use none, low, medium, high, urgent, or 0 to 4.'); return 1; }
  const given = parseLabelsArg(p.kv.labels);
  if (given === null) { err('FAIL labels= must be a JSON array of strings or one label name. A comma in a bare value is refused: use a JSON array, for example labels=\'["Bug","UI"]\'.'); return 1; }
  const misses = R.nearMisses(policy, given);
  if (misses.length) {
    err('FAIL ' + misses.map((m) => 'the label "' + m.given + '" is spelled "' + m.right + '" in the policy').join('; ') + '. Names match exactly: case and white space around a name count. Use the exact spelling.');
    return 1;
  }
  const r = R.labelsFor(policy, priority, given);
  out(JSON.stringify({ labels: r.labels, parked: r.parked, parent: null }));
  return 0;
}

async function fetchTicket(kind, id, policy) {
  return lookupTicket({ kind, id, policy, scriptDir: SCRIPT_DIR, env: process.env });
}

async function cmdDispatch(policy, kind, args) {
  if (args.length !== 1) { err('FAIL ' + USAGE); return 1; }
  const id = args[0];
  let t;
  try {
    t = await fetchTicket(kind, id, policy);
  } catch (e) {
    if (!(e instanceof LookupError)) throw e;
    err('REFUSED ' + id + ': could not read its labels: ' + e.message + '. This is not "not parked". Dispatch it only when the tracker can be read.');
    return 1;
  }
  if (t.labels.includes(policy.parkedLabel)) {
    err('REFUSED ' + id + ' carries the label "' + policy.parkedLabel + '". Agents do not pick up a parked ticket. The owner removes the label in the tracker when they want it worked.');
    return 3;
  }
  const odd = t.labels.find((l) => R.nearMiss(l, [policy.parkedLabel]));
  if (odd !== undefined) {
    err('REFUSED ' + id + ': it carries "' + odd + '", which differs from the parked label "' + policy.parkedLabel + '" only in case or surrounding white space, so it cannot be told whether the ticket is parked. Fix the spelling in the tracker or in parkedLabel. This is not "not parked".');
    return 1;
  }
  if (t.parkedLabelChecked && !t.parkedLabelExists) {
    err('REFUSED ' + id + ': could not read its labels: the label "' + policy.parkedLabel + '" does not exist in the tracker, so a parked ticket could not be told apart. Check parkedLabel in concertino.config.json. This is not "not parked".');
    return 1;
  }
  out('PASS ' + id + ' does not carry the label "' + policy.parkedLabel + '"');
  return 0;
}

async function cmdCheck(policy, kind, args) {
  const id = args[0];
  const p = id === undefined || id.includes('=') ? { error: 'a ticket id is required' } : parseKv(args.slice(1), ['priority']);
  if (p.error) { err('FAIL ' + p.error + '. ' + USAGE); return 1; }
  // GitHub: the new issue's number, `#12` or `12`, refused before gh is called. `dispatch` above
  // keeps the shared id shape on purpose: setup-worktree.sh accepts `GH-12`
  // and refuses `#12`.
  if (kind === 'github' && !/^#?[1-9][0-9]*$/.test(id)) {
    err('FAIL "' + id.slice(0, 60) + '": on GitHub the id must be the issue\'s number, like "#12" or "12" (quote it: an unquoted # starts a shell comment).');
    return 1;
  }
  let t;
  try {
    t = await fetchTicket(kind, kind === 'github' ? '#' + id.replace(/^#/, '') : id, policy);
  } catch (e) {
    if (!(e instanceof LookupError)) throw e;
    err('FAIL ' + id + ': could not read the ticket: ' + e.message + '. Run the check again when it can be read.');
    return 1;
  }
  let priority = t.priority;
  let note = '';
  if (priority === null) {
    // GitHub has no priority field: the stated one is used, and the output says so.
    if (p.kv.priority === undefined) { err('FAIL ' + id + ': this provider has no priority field, so check needs priority=<word>, the one given to `labels`.'); return 1; }
    priority = R.priorityWord(p.kv.priority);
    if (priority === null) { err('FAIL unknown priority "' + p.kv.priority + '". Use none, low, medium, high, urgent, or 0 to 4.'); return 1; }
    note = ' (priority "' + priority + '" is the one you stated; this provider has no priority field, and no parent is read)';
  }
  const problems = [];
  const policyLabels = [policy.followUpLabel, policy.parkedLabel];
  const have = t.labels.filter((l) => policyLabels.includes(l));
  for (const m of R.nearMisses(policy, t.labels)) problems.push('the label "' + m.given + '" should be spelled "' + m.right + '"');
  const want = R.labelsFor(policy, priority, t.labels).labels;
  const missing = want.filter((l) => !have.includes(l));
  const extra = have.filter((l) => !want.includes(l));
  if (missing.length) problems.push('it lacks the label ' + quote(missing));
  if (extra.length) problems.push('it should not carry the label ' + quote(extra));
  if (t.parent) problems.push('it has the parent ' + t.parent + '; a follow-up has none');
  if (problems.length) {
    err('FAIL ' + id + ' breaks the follow-up policy: ' + problems.join('; ') + '.' + note);
    err('Correct the ticket: its policy labels should be exactly ' + quote(want) + (t.parentKnown ? ' and it should have no parent' : '') + ', for priority "' + priority + '".');
    return 1;
  }
  out('PASS ' + id + ' has the policy labels ' + quote(want) + ' for priority "' + priority + '"' + (t.parentKnown ? ' and no parent' : '') + '.' + note);
  return 0;
}

async function main(argv) {
  const [cmd, ...rest] = argv;
  if (!['labels', 'dispatch', 'check'].includes(cmd)) { err('FAIL ' + USAGE); return 1; }
  const loaded = R.loadPolicy(SCRIPT_DIR);
  if (loaded.state === 'error') {
    err('REFUSED the follow-up policy cannot be read: ' + loaded.reason + '. Run `concertino sync` in the main checkout.');
    return 1;
  }
  if (loaded.state === 'off') {
    if (cmd === 'dispatch') { out('PASS no follow-up policy is configured'); return 0; }
    err('no follow-up policy is configured (ticketProvider.followUpPolicy is not set), so `' + cmd + '` has nothing to apply.');
    return 2;
  }
  if (cmd === 'labels') return cmdLabels(loaded.policy, rest);
  if (cmd === 'dispatch') return cmdDispatch(loaded.policy, loaded.kind, rest);
  return cmdCheck(loaded.policy, loaded.kind, rest);
}

if (require.main === module) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e) => {
    // An unexpected error is a refusal too. The text is the error's, never a secret: no code path prints the key.
    let msg = e && e.message ? String(e.message) : 'unknown';
    if (process.env.LINEAR_API_KEY) msg = msg.split(process.env.LINEAR_API_KEY).join('[key]');
    err('REFUSED unexpected error: ' + msg.slice(0, 200));
    process.exitCode = 1;
  });
}

module.exports = { main };
