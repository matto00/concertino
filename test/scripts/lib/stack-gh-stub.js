#!/usr/bin/env node
'use strict';
// A `gh` stub for the PR-stack suites (CON-323), shaped on the probe's answers.
// State is $GH_MOCK_DIR/state.json; "GitHub's" repository is $GH_MOCK_ORIGIN.
// Every call is logged to $GH_MOCK_DIR/calls.log, one line per call.
//
// It does what GitHub did in the probe: a stack merge succeeds although the
// base moved ahead, and although a lower head moved back to an ancestor; it is
// refused when a lower head is not an ancestor of the one above; it makes one
// squash commit per PR and moves the base once.
//
// Where it differs from GitHub, or guesses: after a partial merge it does not
// push the PRs above again, as GitHub does; its error body for a wrong sha is a
// guess; and its answer for a pending request (409) follows GitHub's API
// description, which no saved answer confirms. The scripts refuse either way.
//
// Controls, files in $GH_MOCK_DIR:
//   hooks.txt     `<args, `*` at the end for a prefix>|<nth>|<bash script>`
//   merge-outcome `pending` (never ends) | `failed:<message>`
//   link-fail     the link call fails

const fs = require('fs');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');

const D = process.env.GH_MOCK_DIR;
const ORIGIN = process.env.GH_MOCK_ORIGIN;
const args = process.argv.slice(2);
const line = args.join(' ');
fs.appendFileSync(path.join(D, 'calls.log'), line + '\n');

const has = (f) => fs.existsSync(path.join(D, f));
const slurp = (f) => fs.readFileSync(path.join(D, f), 'utf8').trim();

if (has('hooks.txt')) {
  const nth = fs.readFileSync(path.join(D, 'calls.log'), 'utf8').split('\n');
  slurp('hooks.txt').split('\n').forEach((h) => {
    const [pat, n, script] = h.split('|');
    const match = (l) => (pat.endsWith('*') ? l.startsWith(pat.slice(0, -1)) : l === pat);
    if (match(line) && nth.filter((l) => l !== '' && match(l)).length === Number(n)) {
      spawnSync('bash', [script], { stdio: 'ignore' });
    }
  });
}

const load = () => (has('state.json') ? JSON.parse(slurp('state.json')) : { prs: {}, stacks: {}, runs: {}, checks: {}, next: 1, run: 1000, requests: {} });
const state = load();
const save = () => fs.writeFileSync(path.join(D, 'state.json'), JSON.stringify(state, null, 1));
const out = (v, code) => { save(); if (v !== undefined) process.stdout.write(typeof v === 'string' ? v : JSON.stringify(v)); process.exit(code || 0); };
const die = (msg) => { save(); process.stderr.write('gh: ' + msg + '\n'); process.exit(1); };

const git = (...a) => execFileSync('git', ['--git-dir=' + ORIGIN, ...a], { encoding: 'utf8' }).trim();
const tip = (ref) => { try { return git('rev-parse', '--verify', '--quiet', 'refs/heads/' + ref); } catch { return null; } };
const isAncestor = (a, b) => spawnSync('git', ['--git-dir=' + ORIGIN, 'merge-base', '--is-ancestor', a, b]).status === 0;
const now = () => new Date().toISOString();

// GitHub keeps a PR's head at its branch while it is open.
function headOf(pr) {
  // a fork's branch is in the fork: the same name here says nothing about it
  if (pr.state === 'OPEN' && !pr.isCrossRepository) pr.headRefOid = tip(pr.headRefName) || pr.headRefOid;
  return pr.headRefOid;
}

// One workflow run with one check on a head.
function addRun(sha) {
  const id = ++state.run;
  (state.runs[sha] = state.runs[sha] || []).push({ id, workflow_id: 1, name: 'CI', event: 'pull_request', status: 'completed', conclusion: 'success', head_sha: sha, run_attempt: 1, created_at: now() });
  (state.checks[sha] = state.checks[sha] || []).push({ __typename: 'CheckRun', name: 'build', status: 'COMPLETED', conclusion: 'SUCCESS', detailsUrl: 'https://github.com/o/r/actions/runs/' + id + '/job/1' });
}

function stackJson(s) {
  return {
    id: 1, number: s.number, base: { ref: s.base }, open: s.open, created_at: s.created_at,
    pull_requests: s.prs.map((n) => {
      const pr = state.prs[n];
      return { number: n, state: pr.state === 'OPEN' ? 'open' : 'closed', draft: pr.isDraft, head: { ref: pr.headRefName, sha: headOf(pr) }, base: { ref: pr.baseRefName } };
    }),
  };
}

function view(pr) {
  const head = headOf(pr);
  const hidden = has('no-merge-commit') ? { mergeCommit: null } : {};
  const seen = Object.assign({}, pr, { headRefOid: head, statusCheckRollup: pr.rollup || state.checks[head] || [] }, hidden);
  // Control `drop-field`: the answer lacks that field.
  if (has('drop-field')) delete seen[slurp('drop-field')];
  return seen;
}

const opt = (name) => { const i = args.indexOf(name); return i === -1 ? undefined : args[i + 1]; };
const stdin = () => fs.readFileSync(0, 'utf8');

if (args[0] === 'pr') {
  const verb = args[1];
  if (verb === 'view') {
    const pr = state.prs[args[2]] || Object.values(state.prs).find((p) => p.headRefName === args[2] && p.state === 'OPEN');
    if (!pr) die('no pull requests found');
    out(view(pr));
  }
  if (verb === 'list') {
    // as gh does: by branch name only, so a fork's PR matches; newest first, 30
    out(Object.values(state.prs).filter((p) => p.headRefName === opt('--head') && (opt('--state') === 'all' || p.state === 'OPEN'))
      .sort((a, b) => b.number - a.number).slice(0, 30).map(view));
  }
  if (verb === 'create') {
    const head = opt('--head');
    if (!tip(head)) die('head branch does not exist');
    const number = state.next++;
    state.prs[number] = {
      number, state: 'OPEN', headRefName: head, baseRefName: opt('--base'), headRefOid: tip(head), title: opt('--title'),
      body: fs.readFileSync(opt('--body-file'), 'utf8'), isDraft: false, isCrossRepository: false, mergeCommit: null,
      mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN', reviewDecision: null,
    };
    addRun(tip(head));
    out('https://github.com/o/r/pull/' + number + '\n');
  }
  if (verb === 'close') {
    // Control `close-fails`: closing that PR fails and leaves it open.
    if (has('close-fails') && slurp('close-fails') === args[2]) die('could not close');
    state.prs[args[2]].state = 'CLOSED';
    out('closed\n');
  }
  die('stub: unhandled ' + line);
}

if (args[0] !== 'api') die('stub: unhandled ' + line);
const method = opt('-X') || 'GET';
const url = args.find((a) => a.startsWith('repos/{owner}/{repo}/'));
const rest = url ? url.slice('repos/{owner}/{repo}/'.length) : '';
let m;

// The PRs whose head is `<this owner>:<branch>`: a fork's never matches.
// Control `list-includes-forks` returns them all the same, `list-no-repo` drops
// the head repository (both only to show the script's own checks). The query
// and these fields were tried on a public repository; there `gh pr list --head`
// returned a fork's PR and `gh pr view <branch>` did not.
if (method === 'GET' && (m = /^pulls\?head=\{owner\}:([^&]*)&state=all&per_page=(\d+)$/.exec(rest.split('#')[0]))) {
  const branch = decodeURIComponent(m[1]);
  out(Object.values(state.prs)
    .filter((p) => p.headRefName === branch && (!p.isCrossRepository || has('list-includes-forks')))
    .sort((a, b) => b.number - a.number).slice(0, Number(m[2]))
    .map((p) => ({
      number: p.number, state: p.state === 'OPEN' ? 'open' : 'closed', merged_at: p.state === 'MERGED' ? '2026-01-01T00:00:00Z' : null,
      head: { ref: p.headRefName, sha: headOf(p), repo: has('list-no-repo') ? null : { full_name: p.isCrossRepository ? 'stranger/r' : 'o/r' } },
      base: { ref: p.baseRefName, repo: { full_name: 'o/r' } },
    })));
}
if (method === 'GET' && (m = /^actions\/runs\?head_sha=([0-9a-f]+)/.exec(rest))) {
  const runs = state.runs[m[1]] || [];
  out({ total_count: runs.length, workflow_runs: runs });
}
if (method === 'GET' && (m = /^stacks\?pull_request=(\d+)$/.exec(rest))) {
  out(Object.values(state.stacks).filter((s) => s.open && s.prs.indexOf(Number(m[1])) !== -1).map(stackJson));
}
if (method === 'POST' && rest === 'stacks') {
  if (has('link-fail')) die('link refused');
  const prs = JSON.parse(stdin()).pull_requests;
  prs.forEach((n, i) => {
    if (i && state.prs[n].baseRefName !== state.prs[prs[i - 1]].headRefName) die('pull requests do not form a stack');
  });
  const number = state.next++;
  state.stacks[number] = { number, open: true, base: state.prs[prs[0]].baseRefName, prs, created_at: now() };
  prs.slice(1).forEach((n) => addRun(headOf(state.prs[n])));
  out(stackJson(state.stacks[number]));
}
if (method === 'GET' && (m = /^stacks\/(\d+)$/.exec(rest))) out(stackJson(state.stacks[m[1]]));
if (method === 'POST' && (m = /^stacks\/(\d+)\/unstack$/.exec(rest))) {
  state.stacks[m[1]].open = false;
  out();
}

// The PRs a merge of `number` takes: it and every open one below it.
function below(number) {
  const s = Object.values(state.stacks).find((x) => x.open && x.prs.indexOf(number) !== -1);
  if (!s) return null;
  return { s, prs: s.prs.slice(0, s.prs.indexOf(number) + 1).filter((n) => state.prs[n].state === 'OPEN') };
}
const failed = (message, code) => out({ status: 'failed', details: { message } }, code);

function perform(request) {
  const got = below(request.pr);
  if (!got) return { status: 'failed', details: { message: 'not in a stack' } };
  const heads = got.prs.map((n) => headOf(state.prs[n]));
  for (let i = 1; i < heads.length; i++) {
    if (!isAncestor(heads[i - 1], heads[i])) {
      return { status: 'failed', details: { message: "PR #" + got.prs[i] + "'s branch is not a linear descendant of PR #" + got.prs[i - 1] + "'s branch." } };
    }
  }
  const base = tip(got.s.base);
  let prev = base;
  const env = Object.assign({}, process.env, { GIT_AUTHOR_NAME: 'gh', GIT_AUTHOR_EMAIL: 'gh@t.test', GIT_COMMITTER_NAME: 'gh', GIT_COMMITTER_EMAIL: 'gh@t.test' });
  got.prs.forEach((n, i) => {
    const tree = git('merge-tree', '--write-tree', base, heads[i]).split('\n')[0];
    prev = execFileSync('git', ['--git-dir=' + ORIGIN, 'commit-tree', tree, '-p', prev, '-m', state.prs[n].title + ' (#' + n + ')'], { encoding: 'utf8', env }).trim();
    state.prs[n].state = 'MERGED';
    state.prs[n].mergeCommit = { oid: prev };
  });
  git('update-ref', 'refs/heads/' + got.s.base, prev, base);
  if (got.s.prs.every((n) => state.prs[n].state === 'MERGED')) got.s.open = false;
  return { status: 'merged', details: { sha: prev } };
}

if (method === 'PUT' && (m = /^pulls\/(\d+)\/merge-async$/.exec(rest))) {
  const number = Number(m[1]);
  const body = JSON.parse(stdin());
  const pending = Object.values(state.requests).find((r) => r.pr === number && !r.result);
  if (pending) out({ status: 'pending', details: pending.details }, 1);
  if (body.sha !== headOf(state.prs[number])) failed('Pull request head branch was modified.', 1);
  const uuid = 'u' + state.next++;
  const details = { uuid, merge_method: body.merge_method, merge_action: body.merge_action, expected_head_sha: body.sha };
  state.requests[uuid] = { pr: number, details, result: null };
  // `put-lost`: the merge happens, and the answer never arrives
  if (has('put-lost')) {
    state.requests[uuid].result = perform(state.requests[uuid]);
    out('<html>502 Bad Gateway</html>', 1);
  }
  out({ status: 'pending', details });
}
if (method === 'GET' && (m = /^pulls\/(\d+)\/merge-async\/(\w+)$/.exec(rest))) {
  const request = state.requests[m[2]];
  if (!request) die('Not Found');
  if (!request.result) {
    const outcome = has('merge-outcome') ? slurp('merge-outcome') : '';
    if (outcome === 'pending') out({ status: 'pending', details: request.details });
    // `lie`: GitHub says merged, and no PR shows it
    request.result = outcome === 'lie' ? { status: 'merged', details: {} }
      : outcome.startsWith('failed:') ? { status: 'failed', details: { message: outcome.slice(7) } } : perform(request);
  }
  out(request.result);
}
die('stub: unhandled ' + line);
