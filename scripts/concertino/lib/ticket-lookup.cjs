// concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/lib/ticket-lookup.cjs (the next sync overwrites local edits)
'use strict';
// CON-295: read a ticket's labels from the tracker, for follow-up-policy.cjs.
//
// The caller never supplies the labels. Every failure is a refusal with a reason,
// so "could not read" can never be taken for "not parked". The reasons never
// contain the Linear key. The lookup is anchored to the checkout this script
// belongs to (scriptDir/../..), not to the caller's current directory.
//
// Linear: one GraphQL request to the fixed URL, with LINEAR_API_KEY. No variable
// changes the URL. GitHub: `gh issue view`, run from the checkout, with every GIT_*
// variable and GH_REPO and GH_HOST cleared (repo-selectors.cjs): gh finds its repository
// through git, and an inherited GIT_DIR beats the directory. There is no local-file provider:
// the policy is for Linear and GitHub only.

const path = require('path');
const https = require('https');
const { execFileSync } = require('child_process');
const { existingPriorityWord } = require('./follow-up-rules.cjs');
const { withoutRepoSelectors } = require('./repo-selectors.cjs');
const { issueNumber, canonicalTicketId } = require('./ticket-id.cjs');

const LINEAR_HOST = 'api.linear.app';
const LINEAR_PATH = '/graphql';
const TIMEOUT_MS = 15000;
const ID_RE = /^[A-Za-z#][A-Za-z0-9_-]*[0-9]$/; // the shape check-gate-verdicts.sh demands
const LABEL_PAGE = 250;

const LINEAR_QUERY = 'query FollowUpLookup($id: String!, $parked: String!) {' +
  ' issue(id: $id) { identifier priority parent { identifier } labels(first: ' + LABEL_PAGE + ') { nodes { name } pageInfo { hasNextPage } } }' +
  ' issueLabels(filter: { name: { eq: $parked } }, first: 1) { nodes { name } } }';

class LookupError extends Error {}
const fail = (reason) => { throw new LookupError(reason); };

function scrub(text, secret) {
  let s = String(text);
  if (secret) s = s.split(secret).join('[key]');
  return s.length > 200 ? s.slice(0, 200) + '...' : s;
}

// ---------- Linear -----------------------------------------------------------------
function linearRequest(key, body) {
  return new Promise((resolve, reject) => {
    const payload = Buffer.from(JSON.stringify(body), 'utf8');
    const req = https.request({
      protocol: 'https:', hostname: LINEAR_HOST, port: 443, path: LINEAR_PATH, method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: key, 'Content-Length': String(payload.length) },
    }, (res) => {
      let raw = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { raw += c; });
      res.on('end', () => resolve({ status: res.statusCode, body: raw }));
      res.on('error', reject);
    });
    req.setTimeout(TIMEOUT_MS, () => req.destroy(new Error('timed out after ' + TIMEOUT_MS / 1000 + ' s')));
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

async function lookupLinear(id, policy, env) {
  const key = env.LINEAR_API_KEY;
  if (!key) fail('LINEAR_API_KEY is not set');
  let res;
  try {
    res = await linearRequest(key, { query: LINEAR_QUERY, variables: { id, parked: policy.parkedLabel } });
  } catch (e) {
    fail('the request to Linear failed (' + scrub(e && e.message, key) + ')');
  }
  if (!res || typeof res.status !== 'number') fail('Linear gave no HTTP status');
  if (res.status < 200 || res.status >= 300) fail('Linear answered HTTP ' + res.status);
  let json;
  try { json = JSON.parse(res.body); } catch { fail('the answer from Linear was not JSON'); }
  if (json && Array.isArray(json.errors) && json.errors.length) fail('Linear returned an error (' + scrub((json.errors[0] && json.errors[0].message) || 'GraphQL error', key) + ')');
  const data = json && json.data;
  const issue = data && data.issue;
  if (!issue) fail('Linear has no ticket ' + id);
  if (typeof issue.identifier !== 'string' || issue.identifier.toUpperCase() !== id.toUpperCase()) fail('Linear answered for another ticket (' + scrub(issue.identifier, key) + ')');
  const conn = issue.labels;
  if (!conn || !Array.isArray(conn.nodes) || !conn.pageInfo) fail('the answer has no complete label list');
  if (conn.pageInfo.hasNextPage !== false) fail('the label list is cut off after ' + LABEL_PAGE + ' labels');
  const labels = conn.nodes.map((n) => n && n.name);
  if (!labels.every((n) => typeof n === 'string')) fail('the label list has an entry without a name');
  const known = data.issueLabels && Array.isArray(data.issueLabels.nodes) ? data.issueLabels.nodes : null;
  if (known === null) fail('the answer does not say whether the label "' + policy.parkedLabel + '" exists');
  const priority = existingPriorityWord(issue.priority);
  if (priority === null) fail('the ticket has a priority this tool does not know');
  return {
    identifier: issue.identifier,
    labels,
    priority,
    parent: issue.parent && issue.parent.identifier ? String(issue.parent.identifier) : null,
    parentKnown: true,
    parkedLabelExists: known.some((n) => n && n.name === policy.parkedLabel),
    parkedLabelChecked: true,
  };
}

// ---------- GitHub ---------------------------------------------------------------------
function lookupGithub(id, repoRoot, env) {
  const number = issueNumber(id);
  if (number === null) fail('"' + scrub(id, null) + '" is not a GitHub issue number (like "#12")');
  const childEnv = withoutRepoSelectors(env);
  let out;
  try {
    out = execFileSync('gh', ['issue', 'view', number, '--json', 'number,labels'], { cwd: repoRoot, env: childEnv, encoding: 'utf8', timeout: TIMEOUT_MS, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    if (e && e.code === 'ENOENT') fail('gh is not installed');
    fail('gh failed (' + scrub((e && e.stderr ? String(e.stderr).trim().split('\n')[0] : '') || (e && e.message) || 'error', null) + ')');
  }
  let json;
  try { json = JSON.parse(out); } catch { fail('the answer from gh was not JSON'); }
  if (!json || Number(json.number) !== Number(number)) fail('gh answered for another ticket');
  if (!Array.isArray(json.labels) || !json.labels.every((l) => l && typeof l.name === 'string')) fail('the answer has no complete label list');
  return { identifier: id, labels: json.labels.map((l) => l.name), priority: null, parent: null, parentKnown: false, parkedLabelExists: null, parkedLabelChecked: false };
}

// Resolves to the ticket's facts, or throws a LookupError with the reason.
async function lookupTicket({ kind, id: given, policy, scriptDir, env }) {
  // CON-308: `12` is a ticket id on GitHub only, once it is spelled `GH-12`.
  const id = canonicalTicketId(given, kind);
  if (typeof id !== 'string' || !ID_RE.test(id)) fail('"' + scrub(id, null) + '" is not a ticket id');
  const repoRoot = path.resolve(scriptDir, '..', '..');
  const e = env || process.env;
  if (kind === 'linear') return lookupLinear(id, policy, e);
  if (kind === 'github') return lookupGithub(id, repoRoot, e);
  return fail('unknown provider kind ' + scrub(kind, null));
}

// linearRequest and scrub are also `concertino ticket check`'s (CON-336).
module.exports = { lookupTicket, LookupError, linearRequest, scrub, ID_RE };
