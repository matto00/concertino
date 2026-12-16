'use strict';
// CON-295: `concertino report parked`, the owner's monthly review list.
// No call reaches a tracker: the Linear transport and gh are stand-ins passed in
// through the same seams cli-report.test.js uses, and the key is invented.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { mkTmpDir } = require('./support/tmp');
const { buildParked } = require('../lib/cli/report-parked');
const report = require('../lib/cli/report');

const BIN = path.resolve(__dirname, '..', 'bin', 'concertino');
const KEY = 'lin_api_INVENTED_77aa11bb22cc';
const NOW = Date.parse('2026-12-16T00:00:00Z');
const day = (n) => new Date(NOW - n * 86400000).toISOString();
const POLICY = { parkedLabel: 'parked', neverParkLabels: ['Bug'] };

function project(kind, extra) {
  const dir = fs.realpathSync(mkTmpDir('con295-report-'));
  const tp = Object.assign({ kind, idExample: 'CON-1', teamKey: 'CON', followUpLabel: 'Follow-up', followUpPolicy: POLICY }, extra || {});
  fs.writeFileSync(path.join(dir, 'concertino.config.json'), JSON.stringify({ ticketProvider: tp }));
  return dir;
}
const argsFor = (dir, more) => Object.assign({ _: ['report', 'parked'], out: dir, config: path.join(dir, 'concertino.config.json') }, more || {});

// A Linear transport: answers the label query and pages of the issues query.
function transport(pages, opts) {
  const o = opts || {};
  const seen = [];
  const fn = async (req) => {
    seen.push(JSON.parse(req.body));
    const q = seen[seen.length - 1].query;
    if (o.status) return { status: o.status, body: '{}' };
    if (q.includes('issueLabels')) return { status: 200, body: JSON.stringify({ data: { issueLabels: { nodes: o.noLabel ? [] : [{ name: 'parked' }] } } }) };
    const after = seen[seen.length - 1].variables.after;
    const i = after ? Number(after) : 0;
    const nodes = pages[i];
    return { status: 200, body: JSON.stringify({ data: { issues: { pageInfo: { hasNextPage: i + 1 < pages.length, endCursor: String(i + 1) }, nodes } } }) };
  };
  fn.seen = seen;
  return fn;
}
const issue = (id, over) => Object.assign({
  identifier: id, title: 'Title ' + id, url: 'https://linear.example/' + id, priority: 4, createdAt: day(10),
  parent: null, labels: { nodes: [{ name: 'Follow-up' }, { name: 'parked' }], pageInfo: { hasNextPage: false } },
}, over || {});

test('linear: lists every open parked ticket, oldest first, with priority, age, title and link', async () => {
  const dir = project('linear');
  process.env.LINEAR_API_KEY = KEY;
  const t = transport([[issue('CON-7', { createdAt: day(5) }), issue('CON-3', { createdAt: day(40), priority: 0 })], [issue('CON-9', { createdAt: day(20) })]]);
  const text = await buildParked(argsFor(dir, { __transport: t }), NOW);
  const lines = text.split('\n');
  const rows = lines.filter((l) => /^CON-/.test(l));
  assert.deepEqual(rows.map((l) => l.split('  ')[0]), ['CON-3', 'CON-9', 'CON-7']);
  assert.match(rows[0], /priority none/);
  assert.match(rows[0], /40 d/);
  assert.match(rows[0], /Title CON-3/);
  assert.match(rows[0], /https:\/\/linear\.example\/CON-3/);
  assert.match(text, /3 open parked ticket/);
  assert.equal(t.seen.filter((s) => s.query.includes('issues(')).length, 2, 'both pages were read');
  assert.ok(!text.includes(KEY));
  const q = t.seen.find((s) => s.query.includes('issues('));
  assert.deepEqual({ teamKey: q.variables.teamKey, parked: q.variables.parked }, { teamKey: 'CON', parked: 'parked' });
  assert.match(q.query, /completed.*canceled/);
});
test('linear: a ticket that breaks the policy is marked: a never-park label, a priority that is not parked, a parent', async () => {
  const dir = project('linear');
  process.env.LINEAR_API_KEY = KEY;
  const bug = issue('CON-1', { labels: { nodes: [{ name: 'parked' }, { name: 'Bug' }], pageInfo: { hasNextPage: false } } });
  const high = issue('CON-2', { priority: 2 });
  const child = issue('CON-3', { parent: { identifier: 'CON-100' } });
  const fine = issue('CON-4');
  const text = await buildParked(argsFor(dir, { __transport: transport([[bug, high, child, fine]]) }), NOW);
  const rowOf = (id) => text.split('\n').find((l) => l.startsWith(id));
  assert.match(rowOf('CON-1'), /\[carries never-park label Bug\]/);
  assert.match(rowOf('CON-2'), /\[priority high is not a parked priority\]/);
  assert.match(rowOf('CON-3'), /\[has parent CON-100\]/);
  assert.doesNotMatch(rowOf('CON-4'), /\[/);
});
test('linear: no parked tickets is said only after a complete read; a missing label is said', async () => {
  const dir = project('linear');
  process.env.LINEAR_API_KEY = KEY;
  const ok = await buildParked(argsFor(dir, { __transport: transport([[]]) }), NOW);
  assert.match(ok, /no open ticket carries the label "parked"\. The read was complete\./);
  const gone = await buildParked(argsFor(dir, { __transport: transport([[]], { noLabel: true }) }), NOW);
  assert.match(gone, /no label named "parked" exists in Linear/);
});
test('linear: a failed or cut-off read is an error, never "no parked tickets"', async () => {
  const dir = project('linear');
  process.env.LINEAR_API_KEY = KEY;
  const cut = issue('CON-1', { labels: { nodes: [{ name: 'parked' }], pageInfo: { hasNextPage: true } } });
  const cases = [
    [{ __transport: transport([[]], { status: 500 }) }, /HTTP 500/],
    [{ __transport: async () => { throw new Error('socket hang up for ' + KEY); } }, /request to Linear failed/],
    [{ __transport: transport([[cut]]) }, /cut off or missing/],
    [{ __transport: async (r) => (JSON.parse(r.body).query.includes('issueLabels') ? { status: 200, body: '{"data":{"issueLabels":{"nodes":[]}}}' } : { status: 200, body: '{"data":{"issues":{"nodes":[{"identifier":"CON-1","labels":{"nodes":[],"pageInfo":{"hasNextPage":false}}}],"pageInfo":{"hasNextPage":true}}}}' }) }, /no next page cursor/],
  ];
  for (const [more, re] of cases) {
    await assert.rejects(() => buildParked(argsFor(dir, more), NOW), (e) => { assert.match(e.message, re); assert.ok(!e.message.includes(KEY)); return true; });
  }
});
test('linear: no key and no team are errors', async () => {
  const dir = project('linear');
  delete process.env.LINEAR_API_KEY;
  await assert.rejects(() => buildParked(argsFor(dir, { __transport: transport([[]]) }), NOW), /LINEAR_API_KEY is not set/);
  process.env.LINEAR_API_KEY = KEY;
  const noTeam = project('linear', { teamKey: undefined, idExample: 'placeholder' });
  delete process.env.LINEAR_TEAM_KEY;
  await assert.rejects(() => buildParked(argsFor(noTeam, { __transport: transport([[]]) }), NOW), /teamKey/);
});

test('github: lists open issues with the label through gh, and a full page is reported as cut off', async () => {
  const dir = project('github');
  const gh = (list) => (a) => { assert.deepEqual(a.slice(0, 4), ['issue', 'list', '--label', 'parked']); return JSON.stringify(list); };
  const items = [
    { number: 12, title: 'Older', url: 'https://gh.example/12', createdAt: day(30), labels: [{ name: 'parked' }, { name: 'Follow-up' }] },
    { number: 14, title: 'Newer', url: 'https://gh.example/14', createdAt: day(3), labels: [{ name: 'parked' }, { name: 'Bug' }] },
  ];
  const text = await buildParked(argsFor(dir, { __runGh: gh(items) }), NOW);
  const rows = text.split('\n').filter((l) => /^#/.test(l));
  assert.deepEqual(rows.map((l) => l.split('  ')[0]), ['#12', '#14']);
  assert.match(rows[0], /30 d/);
  assert.match(rows[1], /never-park label Bug/);
  await assert.rejects(() => buildParked(argsFor(dir, { __runGh: gh(new Array(1000).fill(items[0])) }), NOW), /cut off/);
  await assert.rejects(() => buildParked(argsFor(dir, { __runGh: () => { throw new Error('gh: not logged in'); } }), NOW), /gh failed/);
  await assert.rejects(() => buildParked(argsFor(dir, { __runGh: () => 'nope' }), NOW), /not JSON/);
});

test('with no policy set, or a broken one, the report is an error naming why', async () => {
  const dir = fs.realpathSync(mkTmpDir('con295-report-'));
  fs.writeFileSync(path.join(dir, 'concertino.config.json'), JSON.stringify({ ticketProvider: { kind: 'linear', idExample: 'CON-1' } }));
  await assert.rejects(() => buildParked(argsFor(dir), NOW), /no follow-up policy is set/);
  fs.writeFileSync(path.join(dir, 'concertino.config.json'), JSON.stringify({ ticketProvider: { kind: 'linear', followUpLabel: 'F', followUpPolicy: { parkedLabel: 'F', neverParkLabels: [] } } }));
  await assert.rejects(() => buildParked(argsFor(dir), NOW), /parkedLabel/);
  await assert.rejects(() => buildParked(argsFor(dir, { config: path.join(dir, 'missing.json') }), NOW), /no config at/);
});

test('the local provider (and its old name) is refused with the not-supported reason, before anything is read', async () => {
  for (const kind of ['local', 'manual']) {
    const dir = project(kind);
    await assert.rejects(() => buildParked(argsFor(dir), NOW), (e) => /not supported yet with ticketProvider.kind "local" \(tickets in local files\)\. Remove followUpPolicy, or use linear or github\./.test(e.message) && !e.reading);
  }
});

test('the CLI: report parked is a known report, exits 1 with an error on a failed read, and writes nothing', () => {
  assert.ok(report.cmdReport);
  const dir = project('github');
  const scratch = fs.realpathSync(mkTmpDir('con295-cli-'));
  const bin = path.join(scratch, 'bin');
  fs.mkdirSync(bin);
  fs.copyFileSync(path.resolve(__dirname, 'support', 'stub-gh.sh'), path.join(bin, 'gh'));
  fs.chmodSync(path.join(bin, 'gh'), 0o755);
  const before = fs.readdirSync(dir).sort();
  const go = (out) => {
    fs.writeFileSync(path.join(scratch, 'out'), out);
    return spawnSync(process.execPath, [BIN, 'report', 'parked', '--out=' + dir, '--config=' + path.join(dir, 'concertino.config.json')], { encoding: 'utf8', env: { PATH: bin, HOME: scratch, NO_COLOR: '1', CON295_GH_DIR: scratch } });
  };
  const ok = go(JSON.stringify([{ number: 1, title: 'T', url: 'https://gh.example/1', createdAt: day(3), labels: [{ name: 'parked' }] }]));
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /#1/);
  const bad = go('nope');
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /not "no parked tickets"/);
  assert.doesNotMatch(bad.stdout, /no open ticket carries/);
  assert.deepEqual(fs.readdirSync(dir).sort(), before);
  const help = spawnSync(process.execPath, [BIN, 'report', '--help'], { encoding: 'utf8' });
  assert.match(help.stdout, /parked/);
  const unknown = spawnSync(process.execPath, [BIN, 'report', 'nope', '--out=' + dir], { encoding: 'utf8' });
  assert.match(unknown.stderr, /known: followup-survival, parked/);
});

test('github: the default gh runner clears every GIT_* variable, GH_REPO and GH_HOST (a stand-in gh logs what it saw)', async () => {
  const dir = project('github');
  const scratch = fs.realpathSync(mkTmpDir('con295-ghenv-'));
  const bin = path.join(scratch, 'bin');
  fs.mkdirSync(bin);
  fs.copyFileSync(path.resolve(__dirname, 'support', 'stub-gh.sh'), path.join(bin, 'gh'));
  fs.chmodSync(path.join(bin, 'gh'), 0o755);
  fs.writeFileSync(path.join(scratch, 'out'), '[]');
  const real = spawnSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).stdout.trim();
  fs.symlinkSync(real, path.join(bin, 'git'));
  const keep = {};
  const set = { PATH: bin, CON295_GH_DIR: scratch, GIT_DIR: path.join(scratch, 'nowhere'), GIT_WORK_TREE: scratch, GH_REPO: 'someone/else', GH_HOST: 'ghe.example.test' };
  for (const k of Object.keys(set)) { keep[k] = process.env[k]; process.env[k] = set[k]; }
  try {
    await buildParked(argsFor(dir), NOW);
  } finally {
    for (const k of Object.keys(set)) { if (keep[k] === undefined) delete process.env[k]; else process.env[k] = keep[k]; }
  }
  const log = fs.readFileSync(path.join(scratch, 'log'), 'utf8');
  for (const name of ['GH_REPO', 'GH_HOST', 'GIT_DIR', 'GIT_WORK_TREE']) assert.match(log, new RegExp('^' + name + '=<unset>$', 'm'), name);
  assert.match(log, /ARGS=issue list/);
});

// ---------- near misses of the parked label ---------------------------------------------
const lbl = (...names) => ({ nodes: names.map((name) => ({ name })), pageInfo: { hasNextPage: false } });

test('linear: the query asks for names that contain the parked name in any case, and the code keeps exact names and near misses only', async () => {
  const dir = project('linear');
  process.env.LINEAR_API_KEY = KEY;
  const t = transport([[
    issue('CON-1', { labels: lbl('Follow-up', 'parked') }),
    issue('CON-2', { labels: lbl('Follow-up', 'Parked') }),
    issue('CON-3', { labels: lbl('Follow-up', 'parked ') }),
    issue('CON-4', { labels: lbl('Follow-up', 'unparked') }),
    issue('CON-5', { labels: lbl('Follow-up', 'parked-later') }),
    issue('CON-6', { labels: lbl('Follow-up') }),
  ]]);
  const text = await buildParked(argsFor(dir, { __transport: t }), NOW);
  const q = t.seen.find((s) => s.query.includes('issues('));
  assert.match(q.query, /containsIgnoreCase/);
  assert.doesNotMatch(q.query, /name: \{ eq: \$parked \} \} \}, state/);
  const rows = text.split('\n').filter((l) => /^CON-/.test(l));
  assert.deepEqual(rows.map((l) => l.split('  ')[0]).sort(), ['CON-1', 'CON-2', 'CON-3']);
  assert.doesNotMatch(text, /CON-4|CON-5|CON-6/);
  const row = (id) => rows.find((l) => l.startsWith(id));
  assert.doesNotMatch(row('CON-1'), /near miss/);
  assert.match(row('CON-2'), /carries "Parked", a near miss of the parked label "parked" \(names match exactly\): dispatch refuses this ticket until the spelling is fixed/);
  assert.ok(row('CON-3').includes('carries "parked "'), 'the space shows: ' + row('CON-3'));
});
test('linear: the totals say which tickets are parked and which only have a near-miss spelling, and "none open" is never printed above listed near misses', async () => {
  const dir = project('linear');
  process.env.LINEAR_API_KEY = KEY;
  const only = await buildParked(argsFor(dir, { __transport: transport([[issue('CON-2', { labels: lbl('Parked') })]]) }), NOW);
  assert.doesNotMatch(only, /no open ticket carries/);
  assert.doesNotMatch(only, /none open/);
  assert.match(only, /0 open parked ticket\(s\) and 1 open ticket\(s\) with a near-miss spelling of the label, which dispatch refuses/);
  const mixed = await buildParked(argsFor(dir, { __transport: transport([[issue('CON-1'), issue('CON-2', { labels: lbl('Parked') })]]) }), NOW);
  assert.match(mixed, /1 open parked ticket\(s\) and 1 open ticket\(s\) with a near-miss spelling/);
  const none = await buildParked(argsFor(dir, { __transport: transport([[issue('CON-4', { labels: lbl('unparked') })]]) }), NOW);
  assert.match(none, /no open ticket carries the label "parked"\. The read was complete\./);
});
test('linear: a label entry without a name is a failed read', async () => {
  const dir = project('linear');
  process.env.LINEAR_API_KEY = KEY;
  const odd = issue('CON-1', { labels: { nodes: [{ name: 'parked' }, {}], pageInfo: { hasNextPage: false } } });
  await assert.rejects(() => buildParked(argsFor(dir, { __transport: transport([[odd]]) }), NOW), /entry without a name/);
});

test('github: near misses are listed with a note, other labels are dropped, and a label list that cannot be read is a failed read', async () => {
  const dir = project('github');
  const gh = (list) => () => JSON.stringify(list);
  const item = (number, ...names) => ({ number, title: 'T' + number, url: 'https://gh.example/' + number, createdAt: day(number), labels: names.map((name) => ({ name })) });
  const text = await buildParked(argsFor(dir, { __runGh: gh([item(1, 'parked'), item(2, 'Parked'), item(3, 'parked '), item(4, 'unparked')]) }), NOW);
  const rows = text.split('\n').filter((l) => /^#/.test(l));
  assert.deepEqual(rows.map((l) => l.split('  ')[0]).sort(), ['#1', '#2', '#3']);
  assert.match(rows.find((l) => l.startsWith('#2')), /carries "Parked", a near miss of the parked label "parked"/);
  assert.match(text, /1 open parked ticket\(s\) and 2 open ticket\(s\) with a near-miss spelling/);
  for (const bad of [{ number: 5, title: 'x', labels: null }, { number: 6, title: 'x' }, { number: 7, title: 'x', labels: [{ name: 'parked' }, {}] }, null]) {
    await assert.rejects(() => buildParked(argsFor(dir, { __runGh: gh([item(1, 'parked'), bad]) }), NOW), (e) => /cannot be told whether it is parked/.test(e.message) && e.reading === true, JSON.stringify(bad));
  }
});

test('a ticket with the exact parked label and a near miss is not told that fixing the spelling makes dispatch pass', async () => {
  const dir = project('linear');
  process.env.LINEAR_API_KEY = KEY;
  const both = issue('CON-1', { labels: lbl('parked', 'Parked') });
  const text = await buildParked(argsFor(dir, { __transport: transport([[both, issue('CON-2', { labels: lbl('Parked') })]]) }), NOW);
  const row = (id) => text.split('\n').find((l) => l.startsWith(id));
  assert.match(row('CON-1'), /carries "Parked", a near miss of the parked label "parked" \(names match exactly\), besides the parked label itself/);
  assert.doesNotMatch(row('CON-1'), /dispatch refuses|until the spelling/);
  assert.match(row('CON-2'), /dispatch refuses this ticket until the spelling is fixed/);
});
