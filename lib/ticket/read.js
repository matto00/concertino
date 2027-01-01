'use strict';

// CON-336: read a ticket for `concertino ticket check`. Linear by API key through
// the transport of ticket-lookup.cjs (one fixed URL), GitHub through `gh` run from
// the checkout. It only reads. Every failure throws Unread, so "could not be read"
// can never be taken for an answer. `own` marks a failure that is this ticket's
// alone; any other failure would hit the next ticket too.

const { execFile } = require('child_process');
const { linearRequest, scrub, ID_RE } = require('../../core/scripts/lib/ticket-lookup.cjs');
const { withoutRepoSelectors } = require('../../core/scripts/lib/repo-selectors.cjs');
const { issueNumber } = require('../../core/scripts/lib/ticket-id.cjs');
const { blockedBy } = require('./check');

const TIMEOUT_MS = 15000;
const PAGE = 250;
const SETTLED = ['completed', 'canceled', 'duplicate'];

const LINEAR_QUERY = 'query TicketCheck($id: String!) { issue(id: $id) { identifier description' +
  ' labels(first: ' + PAGE + ') { nodes { name } pageInfo { hasNextPage } }' +
  ' inverseRelations(first: ' + PAGE + ') { nodes { type issue { identifier state { type } } } pageInfo { hasNextPage } } } }';

class Unread extends Error {
  constructor(message, own = false) {
    super(message);
    this.own = own;
  }
}
const fail = (message) => { throw new Unread(message); };
const failOwn = (message) => { throw new Unread(message, true); };

// ---------- Linear -----------------------------------------------------------------

function complete(conn, what) {
  if (!conn || !Array.isArray(conn.nodes) || !conn.pageInfo) fail('the answer from Linear has no complete ' + what + ' list');
  if (conn.pageInfo.hasNextPage !== false) failOwn('the ' + what + ' list is cut off after ' + PAGE);
  return conn.nodes;
}

async function readLinear(id, env) {
  if (!ID_RE.test(id) || id.startsWith('#')) failOwn('"' + scrub(id, null) + '" is not a Linear ticket id');
  const key = env.LINEAR_API_KEY;
  if (!key) fail('LINEAR_API_KEY is not set');
  let res;
  try {
    res = await linearRequest(key, { query: LINEAR_QUERY, variables: { id } });
  } catch (e) {
    fail('the request to Linear failed (' + scrub(e && e.message, key) + ')');
  }
  if (!res || typeof res.status !== 'number') fail('Linear gave no HTTP status');
  let json = null;
  try { json = JSON.parse(res.body); } catch { /* reported below */ }
  const error = json && Array.isArray(json.errors) && json.errors.length ? String((json.errors[0] && json.errors[0].message) || 'GraphQL error') : null;
  if (error && error.startsWith('Entity not found')) failOwn('Linear has no ticket ' + id);
  if (res.status === 401 || res.status === 403) fail('Linear rejected the key (HTTP ' + res.status + ')');
  if (error) fail('Linear returned an error (' + scrub(error, key) + ')');
  if (res.status < 200 || res.status >= 300) fail('Linear answered HTTP ' + res.status);
  if (!json || !json.data) fail('the answer from Linear was not the expected JSON');
  const issue = json.data.issue;
  if (!issue) failOwn('Linear has no ticket ' + id);
  if (typeof issue.identifier !== 'string' || issue.identifier.toUpperCase() !== id.toUpperCase()) {
    failOwn('Linear answered for another ticket (' + scrub(issue.identifier, key) + ')');
  }
  if (issue.description !== null && typeof issue.description !== 'string') fail('the answer from Linear has no description');
  const labels = complete(issue.labels, 'label').map((n) => n && n.name);
  if (!labels.every((n) => typeof n === 'string')) fail('the label list has an entry without a name');
  const openBlockers = [];
  for (const rel of complete(issue.inverseRelations, 'blocker')) {
    if (!rel || typeof rel.type !== 'string') fail('a relation in the answer from Linear has no type');
    if (rel.type !== 'blocks') continue;
    const other = rel.issue;
    if (!other || typeof other.identifier !== 'string' || !other.state || typeof other.state.type !== 'string') {
      fail('a blocker in the answer from Linear has no state');
    }
    if (!SETTLED.includes(other.state.type)) openBlockers.push(other.identifier);
  }
  return { description: issue.description || '', labels, openBlockers, unreadableBlockers: [] };
}

// ---------- GitHub -----------------------------------------------------------------

function ghView(number, fields, root, env) {
  return new Promise((resolve, reject) => {
    execFile('gh', ['issue', 'view', String(number), '--json', fields],
      { cwd: root, env: withoutRepoSelectors(env), encoding: 'utf8', timeout: TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024 },
      (e, out, err) => {
        if (e) {
          if (e.code === 'ENOENT') return reject(new Unread('gh is not installed'));
          if (e.killed) return reject(new Unread('gh timed out after ' + TIMEOUT_MS / 1000 + ' s'));
          let said = String(err || '').trim().split('\n')[0] || e.message;
          for (const token of [env.GH_TOKEN, env.GITHUB_TOKEN]) said = scrub(said, token);
          if (/Could not resolve to an issue or pull request/i.test(said)) return reject(new Unread('GitHub has no issue #' + number, true));
          return reject(new Unread('gh failed (' + said + ')'));
        }
        let json = null;
        try { json = JSON.parse(out); } catch { /* reported below */ }
        if (!json || Number(json.number) !== Number(number)) return reject(new Unread('gh gave no answer for issue #' + number));
        return resolve(json);
      });
  });
}

async function readGithub(id, root, env) {
  const number = issueNumber(id);
  if (number === null) failOwn('"' + scrub(id, null) + '" is not a GitHub issue number');
  const issue = await ghView(number, 'number,body,labels', root, env);
  if (typeof issue.body !== 'string') fail('the answer from gh has no body');
  if (!Array.isArray(issue.labels) || !issue.labels.every((l) => l && typeof l.name === 'string')) fail('the answer from gh has no label list');
  const blockers = blockedBy(issue.body);
  const openBlockers = [];
  for (const number of blockers.numbers) {
    const state = (await ghView(number, 'number,state', root, env)).state;
    if (state === 'OPEN') openBlockers.push('#' + number);
    else if (state !== 'CLOSED' && state !== 'MERGED') fail('gh gave no state for issue #' + number);
  }
  return { description: issue.body, labels: issue.labels.map((l) => l.name), openBlockers, unreadableBlockers: blockers.unreadable };
}

// Resolves to what checkTicket takes, or throws Unread.
async function readTicket({ kind, id, root, env = process.env }) {
  if (kind === 'linear') return readLinear(id, env);
  if (kind === 'github') return readGithub(id, root, env);
  if (!kind) return fail('no ticket provider is configured: set ticketProvider.kind in concertino.config.json');
  if (kind === 'local' || kind === 'manual') return fail('local tickets are not supported by ticket check');
  return fail('the ticket provider "' + scrub(kind, null) + '" is not supported');
}

module.exports = { readTicket, Unread, LINEAR_QUERY };
