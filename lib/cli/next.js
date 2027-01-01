'use strict';

// `concertino next <ID>` and `concertino done <ID> <action-id>` (CON-331): the
// one thing a run has to do now, and whether it happened. Both read the run's
// record and its worktree and write nothing. Exit status: 0 an action (or
// done), 3 not covered (or not done), 1 usage error.

const fs = require('fs');
const { resolveOut } = require('./shared');
const { printUsage } = require('./help');
const { resolveRoot } = require('./fleet');
const { clean } = require('./ticket');
const { filedId } = require('./filed-id');
const { gather } = require('../next/facts');
const { decide } = require('../next/decide');
const { check } = require('../next/done');

const USAGE_LINE = {
  next: 'usage: concertino next <ID> [--json] [--out DIR]',
  done: 'usage: concertino done <ID> <action-id> [--json] [--out DIR]',
};

function parseArgv(command, argv) {
  const opts = { json: false };
  const words = [];
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith('--')) { words.push(token); continue; }
    const eq = token.indexOf('=');
    const flag = eq < 0 ? token : token.slice(0, eq);
    if (flag === '--json' && eq < 0) { opts.json = true; continue; }
    if (flag !== '--out') throw new Error('unknown option "' + token + '"; ' + USAGE_LINE[command]);
    const value = eq < 0 ? argv[++i] : token.slice(eq + 1);
    if (!value || value.startsWith('--')) throw new Error(flag + ' needs a value');
    opts.out = value;
  }
  if (words.length !== (command === 'next' ? 1 : 2)) throw new Error(USAGE_LINE[command]);
  return { ticket: filedId(opts.out, words[0].trim().toUpperCase()), id: words[1], opts };
}

function rootOf(out) {
  const dir = resolveOut({ out });
  let isDir = false;
  try { isDir = fs.statSync(dir).isDirectory(); } catch { /* reported below */ }
  if (!isDir) throw new Error(dir + ' is not a directory');
  return resolveRoot(dir);
}

// Values in the inputs may come from the log: no control bytes to the terminal.
const shown = (v) => clean(v !== null && typeof v === 'object' ? JSON.stringify(v) : String(v));

function renderNext(answer) {
  if (!answer.covered) return answer.ticket + ': ' + answer.part + ' is not covered (' + clean(answer.why) + ')';
  const what = [answer.action, answer.role, answer.gate].filter(Boolean).join(' ');
  const lines = [answer.ticket + ': ' + what, '  why   ' + clean(answer.why), '  id    ' + answer.id,
    '  done  ' + answer.done_when];
  for (const [name, value] of Object.entries(answer.inputs)) {
    if (value !== null && value !== undefined && value !== '') lines.push('  ' + name + ': ' + shown(value));
  }
  return lines.join('\n');
}

function cmdNext(argv) {
  if (argv.includes('--help') || argv.includes('-h')) { printUsage('next'); return; }
  const { ticket, opts } = parseArgv('next', argv);
  const answer = decide(gather(rootOf(opts.out), ticket));
  console.log(opts.json ? JSON.stringify(answer) : renderNext(answer));
  process.exitCode = answer.covered ? 0 : 3;
}

function cmdDone(argv) {
  if (argv.includes('--help') || argv.includes('-h')) { printUsage('done'); return; }
  const { ticket, id, opts } = parseArgv('done', argv);
  const result = check(gather(rootOf(opts.out), ticket), id);
  const answer = { ticket, id, done: result.done, missing: result.missing };
  console.log(opts.json ? JSON.stringify(answer)
    : [ticket + ': ' + (answer.done ? 'done' : 'not done')].concat(answer.missing.map((m) => '  missing: ' + clean(m))).join('\n'));
  process.exitCode = answer.done ? 0 : 3;
}

module.exports = { cmdNext, cmdDone };
