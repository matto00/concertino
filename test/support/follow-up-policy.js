'use strict';
// CON-295: a scripts directory as `concertino sync` leaves it, for tests of the
// follow-up policy: the policy file and the render manifest beside it.
const fs = require('node:fs');
const path = require('node:path');
const { mkTmpDir } = require('./tmp');

const POLICY_REL = 'scripts/concertino/follow-up-policy.json';

const DEFAULT_POLICY = {
  generatedBy: 'concertino sync',
  kind: 'linear',
  followUpLabel: 'Follow-up',
  parkedLabel: 'parked',
  parkPriorities: ['none', 'low'],
  neverParkLabels: ['Bug'],
};

// opts.policy: object | null (no file). opts.listed: whether the manifest lists
// the policy file (default: when a policy is given). opts.manifest: false for no
// manifest. opts.raw: text to write instead of the policy JSON.
function makeScriptsDir(opts) {
  const o = opts || {};
  const root = fs.realpathSync(mkTmpDir('con295-'));
  const dir = path.join(root, 'scripts', 'concertino');
  fs.mkdirSync(dir, { recursive: true });
  const policy = o.policy === undefined ? DEFAULT_POLICY : o.policy;
  if (o.raw !== undefined) fs.writeFileSync(path.join(root, POLICY_REL), o.raw);
  else if (policy) fs.writeFileSync(path.join(root, POLICY_REL), JSON.stringify(policy, null, 2) + '\n');
  const listed = o.listed === undefined ? !!(policy || o.raw !== undefined) : o.listed;
  if (o.manifest !== false) {
    const rendered = ['scripts/concertino/.instrumentation-manifest.json'].concat(listed ? [POLICY_REL] : []);
    fs.writeFileSync(path.join(dir, '.instrumentation-manifest.json'), JSON.stringify({ digest: 'x', files: {}, rendered }, null, 2) + '\n');
  }
  return { root, dir };
}

// Copies the real follow-up-policy.cjs and its lib/ into a scripts directory.
function installScripts(dir) {
  const src = path.resolve(__dirname, '..', '..', 'core', 'scripts');
  fs.copyFileSync(path.join(src, 'follow-up-policy.cjs'), path.join(dir, 'follow-up-policy.cjs'));
  fs.mkdirSync(path.join(dir, 'lib'), { recursive: true });
  for (const f of ['follow-up-rules.cjs', 'ticket-lookup.cjs', 'repo-selectors.cjs', 'ticket-id.cjs']) fs.copyFileSync(path.join(src, 'lib', f), path.join(dir, 'lib', f));
}

module.exports = { makeScriptsDir, installScripts, DEFAULT_POLICY, POLICY_REL };
