'use strict';

// CON-295: the rendered follow-up policy file, scripts/concertino/follow-up-policy.json.
//
// Written by sync only when ticketProvider.followUpPolicy is set. When it is not
// set, sync removes a file there that carries its own generatedBy marker and
// touches nothing else. `diff` plans the same way, so the two cannot disagree.
// The rules are in core/scripts/lib/follow-up-rules.cjs, shared with the scripts.

const fs = require('fs');
const path = require('path');
const R = require('../../core/scripts/lib/follow-up-rules.cjs');
const { exists, read, write, green, dim } = require('./shared');
const { markRendered } = require('./marker');

function policyPath(out) { return path.join(out, 'scripts', 'concertino', R.POLICY_BASENAME); }

// The normalised policy of a loaded config, or null when none is set (or it is broken, which validate refuses).
function policyOf(c) {
  const tp = (c && c.ticketProvider) || {};
  return R.normalizePolicy(tp).policy;
}

// What the agent guard needs to know: are filing calls judged for this config.
function filingWanted(c) {
  return !!policyOf(c) && c.ticketProvider.kind === 'linear';
}

// { kind: 'write', path, text } | { kind: 'delete', path } | { kind: 'skip', path }
function planPolicyFile(c, out) {
  const p = policyPath(out);
  const policy = policyOf(c);
  if (policy) return { kind: 'write', path: p, text: markRendered(R.policyFileText(c.ticketProvider), p, 'core/scripts/lib/follow-up-rules.cjs') };
  if (exists(p) && R.isOwnPolicyFile(read(p))) return { kind: 'delete', path: p };
  return { kind: 'skip', path: p };
}

function applyPolicyPlan(plan, dry) {
  if (plan.kind === 'write') write(plan.path, plan.text, dry);
  else if (plan.kind === 'delete') {
    if (dry) { console.log('  ' + dim('would remove') + ' ' + plan.path); return; }
    fs.rmSync(plan.path, { force: true });
    console.log('  ' + green('removed') + ' ' + plan.path);
  }
}

module.exports = { policyPath, policyOf, filingWanted, planPolicyFile, applyPolicyPlan };
