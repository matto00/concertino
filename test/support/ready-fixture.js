'use strict';

// CON-336: invented tickets and stubbed trackers for the readiness tests. No test
// reaches a real tracker: https is replaced by stub-https.cjs, `gh` by a script,
// and the Linear key is always the fake one below.

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const F = require('../queue-fixture');

const FAKE_KEY = 'lin_api_FAKE_readiness_key';
const STUB = path.resolve(__dirname, 'stub-https.cjs');

const GOOD = [
  'A reading list can be exported as a file.',
  '',
  '**Why:** Readers copy the titles by hand. `reported`',
  '',
  '**Done when**',
  '* The file holds every title on the list.',
  '',
  '**Decide:** none',
  '**Surfaces:** none',
].join('\n');

const OLD = '## Context\n\nExporting is missing.\n\n## Acceptance criteria\n\n* A file downloads.\n';

const issue = (id, over = {}) => Object.assign({
  identifier: id,
  description: GOOD,
  labels: { nodes: [], pageInfo: { hasNextPage: false } },
  inverseRelations: { nodes: [], pageInfo: { hasNextPage: false } },
}, over);
const found = (id, over) => ({ body: { data: { issue: issue(id, over) } } });
const blocker = (id, state, type = 'blocks') => ({ type, issue: { identifier: id, state: { type: state } } });
// What Linear answers for an id it has no ticket for (HTTP 200).
const UNKNOWN = { body: { data: null, errors: [{ message: 'Entity not found: Issue', extensions: { code: 'INPUT_ERROR' } }] } };

// A temporary project of the given provider kind; `linear(root, answer)` sets
// what the stubbed API says, `gh(root, issues)` what the stubbed gh says.
function project(kind = 'linear') {
  const root = F.project();
  fs.writeFileSync(path.join(root, 'concertino.config.json'), JSON.stringify(kind ? { ticketProvider: { kind } } : {}));
  return root;
}

const linear = (root, answer) => fs.writeFileSync(path.join(root, 'linear.json'), JSON.stringify(answer));

// `issues` maps a number to { body, labels, state }, or to { error } for stderr.
function gh(root, issues) {
  const bin = path.join(root, 'stub-bin');
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(root, 'gh.json'), JSON.stringify(issues));
  fs.writeFileSync(path.join(bin, 'gh'), `#!${process.execPath}
    const fs = require('fs');
    const args = process.argv.slice(2);
    fs.appendFileSync(${JSON.stringify(path.join(root, 'gh.log'))}, args.join(' ') + '\\n');
    const found = JSON.parse(fs.readFileSync(${JSON.stringify(path.join(root, 'gh.json'))}, 'utf8'))[args[2]];
    if (!found) {
      process.stderr.write('GraphQL: Could not resolve to an issue or pull request with the number of ' + args[2] + '. (repository.issue)\\n');
      process.exit(1);
    }
    if (found.error) { process.stderr.write(found.error + '\\n'); process.exit(1); }
    const all = Object.assign({ number: Number(args[2]), body: '', labels: [], state: 'OPEN' }, found);
    console.log(JSON.stringify(Object.fromEntries(args[4].split(',').map((k) => [k, all[k]]))));
  `, { mode: 0o755 });
}

function env(root, over = {}) {
  const e = F.cleanEnv();
  delete e.GH_TOKEN;
  delete e.GITHUB_TOKEN;
  Object.assign(e, {
    LINEAR_API_KEY: FAKE_KEY,
    NODE_OPTIONS: '--require ' + STUB,
    CON295_HTTPS_STUB: path.join(root, 'linear.json'),
    CON295_HTTPS_LOG: path.join(root, 'linear.log'),
    PATH: path.join(root, 'stub-bin') + path.delimiter + process.env.PATH,
  }, over);
  for (const k of Object.keys(e)) if (e[k] === null) delete e[k];
  return e;
}

function run(root, args, over) {
  const r = spawnSync(process.execPath, [F.BIN, ...args, '--out', root], { encoding: 'utf8', env: env(root, over) });
  return { status: r.status, out: r.stdout, err: r.stderr };
}

const log = (root, name) => {
  const file = path.join(root, name);
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n').filter(Boolean) : [];
};
const requests = (root) => log(root, 'linear.log').map((l) => JSON.parse(l));

module.exports = { FAKE_KEY, GOOD, OLD, UNKNOWN, issue, found, blocker, project, linear, gh, env, run, log, requests };
