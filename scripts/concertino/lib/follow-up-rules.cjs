// concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/lib/follow-up-rules.cjs (the next sync overwrites local edits)
'use strict';
// CON-295: the follow-up policy rules, in one module.
//
// Required by lib/config.js (validation), core/scripts/follow-up-policy.cjs
// (labels, dispatch, check) and core/scripts/agent-guard.cjs (filing rules).
// It lives in core/scripts/lib/ because a rendered script runs in a project that
// has no lib/.
//
// Label names are data. They match exactly and case matters ("Parked" is not
// "parked"). The one place case is looked at is to refuse a near miss.

const fs = require('fs');
const path = require('path');

const POLICY_BASENAME = 'follow-up-policy.json';
const POLICY_REL = 'scripts/concertino/' + POLICY_BASENAME;
const MANIFEST_BASENAME = '.instrumentation-manifest.json';
const GENERATED_BY = 'concertino sync';

const PRIORITY_WORDS = ['none', 'low', 'medium', 'high', 'urgent'];
// Linear's numbers: index is the number.
const NUMBER_WORDS = ['none', 'urgent', 'high', 'medium', 'low'];
const DEFAULT_PARK_PRIORITIES = ['none', 'low'];
const POLICY_KEYS = ['parkedLabel', 'parkPriorities', 'neverParkLabels'];
const PROVIDER_KINDS = ['linear', 'github'];
// Not supported yet (the owner's ruling): tickets in local files, and the old name of that kind.
const UNSUPPORTED_KINDS = ['local', 'manual'];

function isObject(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
function isName(v) { return typeof v === 'string' && v.trim() !== ''; }

// A priority word from a word or a number (also as a string). null when it is
// neither. A missing value is the caller's to decide: it is not "none" here.
function priorityWord(v) {
  if (typeof v === 'number') return Number.isInteger(v) && v >= 0 && v <= 4 ? NUMBER_WORDS[v] : null;
  if (typeof v !== 'string') return null;
  const s = v.trim().toLowerCase();
  if (PRIORITY_WORDS.includes(s)) return s;
  return /^[0-4]$/.test(s) ? NUMBER_WORDS[Number(s)] : null;
}

// What a tracker answered for a ticket that already exists: no priority is none.
function existingPriorityWord(v) {
  return v === null || v === undefined ? 'none' : priorityWord(v);
}

// Validates ticketProvider.followUpPolicy. Returns { policy, errors }, where
// errors is a list of { path, message } and policy is null when unset or broken.
function normalizePolicy(tp) {
  const errors = [];
  const raw = isObject(tp) ? tp.followUpPolicy : undefined;
  if (raw === undefined) return { policy: null, errors };
  const bad = (p, message) => errors.push({ path: 'ticketProvider.' + p, message });
  if (UNSUPPORTED_KINDS.includes(tp.kind)) {
    bad('followUpPolicy', 'ticketProvider.followUpPolicy is not supported yet with ticketProvider.kind "local" (tickets in local files). Remove followUpPolicy, or use linear or github.');
    return { policy: null, errors };
  }
  if (!isObject(raw)) {
    bad('followUpPolicy', 'ticketProvider.followUpPolicy must be an object (got: ' + JSON.stringify(raw) + ')');
    return { policy: null, errors };
  }
  for (const k of Object.keys(raw)) {
    if (!POLICY_KEYS.includes(k)) bad('followUpPolicy.' + k, 'ticketProvider.followUpPolicy.' + k + ' is not a known key (known: ' + POLICY_KEYS.join(', ') + ')');
  }
  const followUp = isName(tp.followUpLabel) ? tp.followUpLabel.trim() : null;
  if (followUp === null) bad('followUpLabel', 'ticketProvider.followUpLabel is required when ticketProvider.followUpPolicy is set, and must be a non-empty string');

  let parked = null;
  if (isName(raw.parkedLabel)) parked = raw.parkedLabel.trim();
  else bad('followUpPolicy.parkedLabel', 'ticketProvider.followUpPolicy.parkedLabel is required and must be a non-empty string (got: ' + JSON.stringify(raw.parkedLabel) + ')');

  let priorities = DEFAULT_PARK_PRIORITIES.slice();
  if (raw.parkPriorities !== undefined) {
    const p = raw.parkPriorities;
    if (!Array.isArray(p) || p.length === 0 || !p.every((x) => typeof x === 'string' && PRIORITY_WORDS.includes(x))) {
      bad('followUpPolicy.parkPriorities', 'ticketProvider.followUpPolicy.parkPriorities must be a non-empty array of words from ' + PRIORITY_WORDS.join(', ') + ' (got: ' + JSON.stringify(p) + ')');
    } else {
      priorities = PRIORITY_WORDS.filter((w) => p.includes(w));
    }
  }

  let never = null;
  const n = raw.neverParkLabels;
  if (!Array.isArray(n) || !n.every(isName)) {
    bad('followUpPolicy.neverParkLabels', 'ticketProvider.followUpPolicy.neverParkLabels is required and must be an array of non-empty strings, which may be empty (got: ' + JSON.stringify(n) + ')');
  } else {
    never = n.map((x) => x.trim());
  }

  if (parked !== null && followUp !== null && parked === followUp) {
    bad('followUpPolicy.parkedLabel', 'ticketProvider.followUpPolicy.parkedLabel must differ from ticketProvider.followUpLabel (both are "' + parked + '")');
  }
  if (never) {
    for (const [name, label] of [['parkedLabel', parked], ['followUpLabel', followUp]]) {
      if (label !== null && never.includes(label)) bad('followUpPolicy.neverParkLabels', 'ticketProvider.followUpPolicy.neverParkLabels must not contain the ' + name + ' "' + label + '"');
    }
  }
  if (errors.length) return { policy: null, errors };
  return { policy: { followUpLabel: followUp, parkedLabel: parked, parkPriorities: priorities, neverParkLabels: never }, errors };
}

// The labels a follow-up gets: the follow-up label, and the parked label when the
// priority is a parked one and no label of the ticket is a never-park label.
// `priority` is a word from priorityWord(). Never a parent: see D2.
function labelsFor(policy, priority, ticketLabels) {
  if (!PRIORITY_WORDS.includes(priority)) throw new TypeError('unknown priority ' + JSON.stringify(priority));
  const labels = policy.followUpLabel ? [policy.followUpLabel] : [];
  let parked = false;
  if (policy.parkPriorities.includes(priority)) parked = true; // guard-mutation:park-priority
  if ((ticketLabels || []).some((l) => policy.neverParkLabels.includes(l))) parked = false; // guard-mutation:never-park
  if (parked) labels.push(policy.parkedLabel);
  return { labels, parked };
}

// The exact name a label differs from only by case or by white space around it, or
// null. An exact match is not a near miss. Config names are trimmed, so a label
// that carries a space is never an exact match for one.
function nearMiss(label, names) {
  if (typeof label !== 'string' || names.includes(label)) return null;
  const same = label.trim().toLowerCase();
  return names.find((n) => n.trim().toLowerCase() === same) || null;
}

// Every near miss among `labels` for the policy's three kinds of name:
// [{ given, right }]. A near miss is refused with the right spelling.
function nearMisses(policy, labels) {
  const names = [policy.followUpLabel, policy.parkedLabel].concat(policy.neverParkLabels);
  const out = [];
  for (const l of labels) {
    const right = nearMiss(l, names);
    if (right) out.push({ given: l, right });
  }
  return out;
}

// The policy file text sync writes, and the file's own marker.
function policyFileText(tp) {
  const { policy } = normalizePolicy(tp);
  const doc = {
    generatedBy: GENERATED_BY,
    kind: tp.kind,
    followUpLabel: policy.followUpLabel,
    parkedLabel: policy.parkedLabel,
    parkPriorities: policy.parkPriorities,
    neverParkLabels: policy.neverParkLabels,
  };
  return JSON.stringify(doc, null, 2) + '\n';
}

function isOwnPolicyFile(text) {
  try { const d = JSON.parse(text); return isObject(d) && d.generatedBy === GENERATED_BY; } catch { return false; }
}

// Reads the policy the rendered scripts directory holds.
//   { state: 'off' }                          no policy file, and the render manifest says none was rendered
//   { state: 'on', kind, policy }             a valid policy
//   { state: 'error', reason }                everything else: listed but missing, unreadable, not JSON,
//                                              failing the normaliser, or no readable manifest
function loadPolicy(scriptDir) {
  let text;
  try {
    text = fs.readFileSync(path.join(scriptDir, POLICY_BASENAME), 'utf8');
  } catch (e) {
    if (!e || e.code !== 'ENOENT') return { state: 'error', reason: 'the policy file cannot be read (' + (e && e.code ? e.code : 'error') + ')' };
    let manifest;
    try { manifest = JSON.parse(fs.readFileSync(path.join(scriptDir, MANIFEST_BASENAME), 'utf8')); } catch { manifest = null; }
    if (!isObject(manifest) || !Array.isArray(manifest.rendered)) return { state: 'error', reason: 'there is no policy file and no readable render manifest, so it cannot be told whether a policy was configured' };
    if (manifest.rendered.includes(POLICY_REL)) return { state: 'error', reason: 'the render manifest lists ' + POLICY_REL + ' and it is missing' };
    return { state: 'off' };
  }
  let doc;
  try { doc = JSON.parse(text); } catch { return { state: 'error', reason: 'the policy file is not valid JSON' }; }
  if (!isObject(doc)) return { state: 'error', reason: 'the policy file is not a JSON object' };
  if (UNSUPPORTED_KINDS.includes(doc.kind)) return { state: 'error', reason: 'the policy file is for tickets in local files, which the follow-up policy does not support yet' };
  if (!PROVIDER_KINDS.includes(doc.kind)) return { state: 'error', reason: 'the policy file has no valid provider kind' };
  const { policy, errors } = normalizePolicy({
    followUpLabel: doc.followUpLabel,
    followUpPolicy: { parkedLabel: doc.parkedLabel, parkPriorities: doc.parkPriorities, neverParkLabels: doc.neverParkLabels },
  });
  if (!policy) return { state: 'error', reason: 'the policy file is not valid: ' + errors[0].message };
  return { state: 'on', kind: doc.kind, policy };
}

// A description that names origin_kind: followup, with the formatting the real
// rendering has ("* `origin_kind`: followup", the colon outside the backticks). The
// guard and `concertino report` both read it, so it is defined once.
const ORIGIN_NEEDLE = /[`*_]*origin_kind[`*_]*\s*:\s*[`*_]*followup[`*_]*/i;

module.exports = {
  ORIGIN_NEEDLE, POLICY_BASENAME, POLICY_REL, MANIFEST_BASENAME, GENERATED_BY, PRIORITY_WORDS, NUMBER_WORDS, DEFAULT_PARK_PRIORITIES, POLICY_KEYS,
  priorityWord, existingPriorityWord, normalizePolicy, labelsFor, nearMiss, nearMisses, policyFileText, isOwnPolicyFile, loadPolicy,
};
