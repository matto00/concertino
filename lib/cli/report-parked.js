'use strict';

// CON-295: `concertino report parked` — the owner's monthly review list.
//
// Open tickets that carry the parked label, oldest first: id, priority, age in
// days, title, link, and a note when a ticket breaks the follow-up policy. On
// Linear the notes are a never-park label, a priority that is not parked and a
// parent; on GitHub, a never-park label or a near miss only (no priority or parent is read).
// A ticket whose label is a near miss of the parked label (`Parked`, `"parked "`)
// is listed too, with a note, because `dispatch` refuses it. Read only. A failed
// or cut-off read is an error, never "no parked tickets". No code closes a stale
// parked ticket; the owner reads this list and closes or unparks them.
//
// Linear is read by teamKey with every page; the query asks for label names that
// contain the parked name in any case, and the code keeps exact names and near
// misses only. GitHub through `gh issue list` (a full page at the limit is
// reported as cut off), run with GIT_*, GH_REPO and GH_HOST removed so it lists
// this checkout's repository. Linear and GitHub only: the policy does not support
// tickets in local files yet.

const path = require('path');
const { execFileSync } = require('child_process');
const R = require('../../core/scripts/lib/follow-up-rules.cjs');
const { withoutRepoSelectors } = require('../../core/scripts/lib/repo-selectors.cjs');
const linear = require('../ui/linear');
const { resolveOut, resolveConfigPath, exists, read, red, dim, bold } = require('./shared');

const PAGE = 100;
const MAX_PAGES = 50;
const GH_LIMIT = 1000;
const DAY_MS = 86400000;

const LINEAR_QUERY = 'query ParkedReport($teamKey: String!, $parked: String!, $after: String, $pageSize: Int!) {' +
  ' issues(first: $pageSize, after: $after, filter: { team: { key: { eq: $teamKey } }, labels: { some: { name: { containsIgnoreCase: $parked } } }, state: { type: { nin: ["completed", "canceled"] } } }) {' +
  ' pageInfo { hasNextPage endCursor }' +
  ' nodes { identifier title url priority createdAt parent { identifier } labels(first: 250) { nodes { name } pageInfo { hasNextPage } } } } }';
const LABEL_QUERY = 'query ParkedLabel($parked: String!) { issueLabels(filter: { name: { eq: $parked } }, first: 1) { nodes { name } } }';

class ReportError extends Error {}
const fail = (m) => { throw new ReportError(m); };

async function post(transport, apiKey, query, variables) {
  let res;
  try {
    res = await transport({ url: linear.API_URL, headers: { 'Content-Type': 'application/json', Authorization: apiKey }, body: JSON.stringify({ query, variables }), timeoutMs: 30000 });
  } catch (e) {
    fail('the request to Linear failed (' + String(e && e.message).split(apiKey).join('[key]').slice(0, 200) + ')');
  }
  if (!res || typeof res.status !== 'number') fail('Linear gave no HTTP status');
  if (res.status < 200 || res.status >= 300) fail('Linear answered HTTP ' + res.status);
  let json;
  try { json = JSON.parse(res.body); } catch (_) { fail('the answer from Linear was not JSON'); }
  if (json && Array.isArray(json.errors) && json.errors.length) fail('Linear returned an error (' + String((json.errors[0] && json.errors[0].message) || 'GraphQL error').split(apiKey).join('[key]').slice(0, 200) + ')');
  if (!json || !json.data) fail('the answer from Linear has no data');
  return json.data;
}

async function readLinear(c, policy, args, env) {
  const apiKey = env.LINEAR_API_KEY;
  if (!apiKey) fail('LINEAR_API_KEY is not set, so the parked tickets cannot be read');
  const team = linear.teamKeyFromConfig(c, env);
  if (!team.key) fail('no ticketProvider.teamKey is configured (and no LINEAR_TEAM_KEY), so the team to read is not known');
  const transport = args.__transport || linear.httpsTransport;
  const labelData = await post(transport, apiKey, LABEL_QUERY, { parked: policy.parkedLabel });
  const known = labelData.issueLabels && Array.isArray(labelData.issueLabels.nodes) ? labelData.issueLabels.nodes : fail('the answer does not say whether the label exists');
  const labelExists = known.some((n) => n && n.name === policy.parkedLabel);
  const rows = [];
  let after = null;
  for (let page = 0; ; page++) {
    if (page >= MAX_PAGES) fail('more than ' + MAX_PAGES + ' pages of parked tickets; the list is cut off');
    const data = await post(transport, apiKey, LINEAR_QUERY, { teamKey: team.key, parked: policy.parkedLabel, after, pageSize: PAGE });
    const conn = data.issues;
    if (!conn || !Array.isArray(conn.nodes) || !conn.pageInfo) fail('the answer has no issues list');
    for (const n of conn.nodes) {
      if (!n.labels || !Array.isArray(n.labels.nodes) || !n.labels.pageInfo || n.labels.pageInfo.hasNextPage !== false) fail('the labels of ' + n.identifier + ' are cut off or missing');
      if (!n.labels.nodes.every((l) => l && typeof l.name === 'string')) fail('the labels of ' + n.identifier + ' have an entry without a name');
      if (!isParkedOrNearMiss(n.labels.nodes.map((l) => l.name), policy)) continue;
      rows.push({
        id: n.identifier, title: n.title || '', url: n.url || null,
        priority: R.existingPriorityWord(n.priority) || 'unknown',
        createdAt: n.createdAt ? Date.parse(n.createdAt) : null,
        labels: n.labels.nodes.map((l) => l && l.name),
        parent: n.parent && n.parent.identifier ? n.parent.identifier : null,
      });
    }
    if (!conn.pageInfo.hasNextPage) break;
    if (!conn.pageInfo.endCursor || conn.pageInfo.endCursor === after) fail('Linear gave no next page cursor; the list is cut off');
    after = conn.pageInfo.endCursor;
  }
  return { rows, labelExists, source: 'Linear team ' + team.key };
}

function readGithub(policy, args, root) {
  const run = args.__runGh || ((a) => execFileSync('gh', a, { cwd: root, env: withoutRepoSelectors(process.env), encoding: 'utf8', timeout: 60000, stdio: ['ignore', 'pipe', 'pipe'] }));
  let out;
  try {
    out = run(['issue', 'list', '--label', policy.parkedLabel, '--state', 'open', '--json', 'number,title,url,createdAt,labels', '--limit', String(GH_LIMIT)]);
  } catch (e) {
    fail('gh failed (' + String((e && e.stderr) || (e && e.message) || 'error').trim().split('\n')[0].slice(0, 200) + ')');
  }
  let list;
  try { list = JSON.parse(out); } catch (_) { fail('the answer from gh was not JSON'); }
  if (!Array.isArray(list)) fail('the answer from gh is not a list');
  if (list.length >= GH_LIMIT) fail('gh returned ' + GH_LIMIT + ' issues, the limit, so the list is cut off');
  for (const i of list) {
    if (!i || !Array.isArray(i.labels) || !i.labels.every((l) => l && typeof l.name === 'string')) fail('the labels of issue ' + (i && i.number) + ' are missing or unreadable, so it cannot be told whether it is parked');
  }
  const rows = list.filter((i) => isParkedOrNearMiss(i.labels.map((l) => l.name), policy)).map((i) => ({
    id: '#' + i.number, title: i.title || '', url: i.url || null, priority: null,
    createdAt: i.createdAt ? Date.parse(i.createdAt) : null, labels: i.labels.map((l) => l.name), parent: null,
  }));
  return { rows, labelExists: null, source: 'GitHub issues' };
}

// Exactly the parked label, or a near miss of it (case or white space around it).
function isParkedOrNearMiss(labels, policy) {
  return labels.some((l) => l === policy.parkedLabel || R.nearMiss(l, [policy.parkedLabel]));
}

// The note on a ticket that breaks the policy, or ''.
function notes(row, policy) {
  const out = [];
  const near = row.labels.filter((l) => R.nearMiss(l, [policy.parkedLabel]));
  const exact = row.labels.includes(policy.parkedLabel);
  if (near.length) out.push('carries ' + near.map((l) => JSON.stringify(l)).join(', ') + ', a near miss of the parked label ' + JSON.stringify(policy.parkedLabel) + ' (names match exactly)' + (exact ? ', besides the parked label itself' : ': dispatch refuses this ticket until the spelling is fixed'));
  const never = row.labels.filter((l) => policy.neverParkLabels.includes(l));
  if (never.length) out.push('carries never-park label ' + never.join(', '));
  if (row.priority !== null && !policy.parkPriorities.includes(row.priority)) out.push('priority ' + row.priority + ' is not a parked priority');
  if (row.parent) out.push('has parent ' + row.parent);
  return out;
}

function order(rows) {
  const num = (r) => (typeof r.number === 'number' ? r.number : Number((/(\d+)$/.exec(r.id) || [0, 0])[1]));
  return rows.slice().sort((a, b) => {
    if (a.createdAt !== null && b.createdAt !== null && a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
    return num(a) - num(b);
  });
}

function render(result, policy, now) {
  const rows = order(result.rows);
  const lines = [bold('Parked tickets') + dim(' (' + result.source + ', label "' + policy.parkedLabel + '", ' + (rows.length ? 'oldest first' : 'none open') + ')')];
  if (result.labelExists === false) lines.push('note: no label named "' + policy.parkedLabel + '" exists in Linear (names match exactly, case included), so nothing can carry it. Check parkedLabel in concertino.config.json.');
  if (rows.length === 0) lines.push('no open ticket carries the label "' + policy.parkedLabel + '". The read was complete.');
  for (const r of rows) {
    const age = r.createdAt === null ? 'age unknown' : Math.floor((now - r.createdAt) / DAY_MS) + ' d';
    const n = notes(r, policy);
    lines.push([r.id, r.priority === null ? 'priority -' : 'priority ' + r.priority, age, r.title].join('  ') + (r.url ? '  ' + r.url : '') + (n.length ? '  [' + n.join('; ') + ']' : ''));
  }
  if (rows.length) {
    const nearOnly = rows.filter((r) => !r.labels.includes(policy.parkedLabel)).length;
    const total = (rows.length - nearOnly) + ' open parked ticket(s)' + (nearOnly ? ' and ' + nearOnly + ' open ticket(s) with a near-miss spelling of the label, which dispatch refuses' : '');
    lines.push(dim(total + '. The monthly review is the owner\'s: take the label off a ticket to have it worked, or close it.'));
  }
  return lines.join('\n');
}

// Pure of process exit: returns the text, or throws a ReportError.
async function buildParked(args, now) {
  const out = resolveOut(args);
  const cfgPath = resolveConfigPath(args, out);
  if (!exists(cfgPath)) fail('no config at ' + cfgPath);
  let c;
  try { c = JSON.parse(read(cfgPath)); } catch (_) { fail('the config at ' + cfgPath + ' is not valid JSON'); }
  const tp = (c && c.ticketProvider) || {};
  const { policy, errors } = R.normalizePolicy(tp);
  if (!policy) fail(errors.length ? errors[0].message : 'no follow-up policy is set (ticketProvider.followUpPolicy), so there is no parked label to list');
  const kind = tp.kind;
  let result;
  try {
    if (kind === 'linear') result = await readLinear(c, policy, args, process.env);
    else if (kind === 'github') result = readGithub(policy, args, path.resolve(out));
    else fail('unknown ticketProvider.kind ' + JSON.stringify(tp.kind));
  } catch (e) {
    if (e instanceof ReportError) e.reading = true;
    throw e;
  }
  return render(result, policy, now === undefined ? Date.now() : now);
}

async function runParked(args) {
  try {
    console.log(await buildParked(args));
    process.exit(0);
  } catch (e) {
    if (!(e instanceof ReportError)) throw e;
    console.error(red('error: ') + e.message + (e.reading ? '. The list is not complete, and this is not "no parked tickets".' : ''));
    process.exit(1);
  }
}

module.exports = { runParked, buildParked, ReportError, notes, order };
