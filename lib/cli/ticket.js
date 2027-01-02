'use strict';

// `concertino ticket check <ID>` (CON-336): says whether a ticket can be worked on
// without asking anyone. It reads the ticket and writes nothing. Exit status: 0
// ready, 3 not ready, 2 could not be checked, 1 usage error.

const fs = require('fs');
const { resolveOut } = require('./shared');
const { printUsage } = require('./help');
const { resolveRoot, readConfig } = require('./fleet');
const { checkTicket } = require('../ticket/check');
const { readTicket, Unread } = require('../ticket/read');

const EXIT = { ready: 0, 'not-ready': 3, unread: 2 };
const FORMAT_AT = '.concertino/ticket.md';

// Ticket text reaches the output: keep control and direction bytes off the terminal.
const clean = (s) => String(s).replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u2028-\u202e\u2066-\u2069]+/g, ' ');

const providerKind = (config) => (config && config.ticketProvider && config.ticketProvider.kind) || null;

// Reads and checks one ticket. Never throws for a ticket that could not be read.
async function checkOne({ config, root, id, env = process.env }) {
  const answer = { ticket: id, result: 'unread', reasons: [], warnings: [], error: null };
  const key = env.LINEAR_API_KEY;
  const safe = (s) => clean(key ? String(s).split(key).join('[key]') : s);
  try {
    const ticket = await readTicket({ kind: providerKind(config), id, root, env });
    const found = checkTicket(ticket);
    answer.result = found.reasons.length ? 'not-ready' : 'ready';
    answer.reasons = found.reasons.map(safe);
    answer.warnings = found.warnings.map(safe);
    return { answer, missing: found.missing, own: false };
  } catch (e) {
    if (!(e instanceof Unread)) throw e;
    answer.error = safe(e.message);
    return { answer, missing: 0, own: e.own };
  }
}

function render(answer) {
  const lines = [];
  if (answer.result === 'ready') lines.push(answer.ticket + ' is ready');
  else if (answer.result === 'unread') lines.push(answer.ticket + ' could not be checked: ' + answer.error);
  else {
    lines.push(answer.ticket + ' is not ready:');
    for (const reason of answer.reasons) lines.push('  - ' + reason);
  }
  for (const warning of answer.warnings) lines.push('warning: ' + warning);
  if (answer.result === 'not-ready') lines.push('The format is in ' + FORMAT_AT + '.');
  return lines.join('\n');
}

const USAGE_LINE = 'usage: concertino ticket check <ID> [--json] [--out DIR] [--config PATH]';

function parseArgv(argv) {
  const rest = argv.slice();
  if (rest.shift() !== 'check') throw new Error(USAGE_LINE);
  const opts = { json: false };
  const words = [];
  for (let i = 0; i < rest.length; i++) {
    const token = rest[i];
    if (!token.startsWith('--')) { words.push(token); continue; }
    const eq = token.indexOf('=');
    const flag = eq < 0 ? token : token.slice(0, eq);
    if (flag === '--json' && eq < 0) { opts.json = true; continue; }
    if (flag !== '--out' && flag !== '--config') throw new Error('unknown option "' + token + '"; ' + USAGE_LINE);
    const value = eq < 0 ? rest[++i] : token.slice(eq + 1);
    if (!value || value.startsWith('--')) throw new Error(flag + ' needs a value');
    opts[flag.slice(2)] = value;
  }
  if (words.length !== 1 || !words[0].trim()) throw new Error(USAGE_LINE);
  return { id: words[0].trim().toUpperCase(), opts };
}

async function cmdTicket(argv) {
  if (argv.includes('--help') || argv.includes('-h')) { printUsage('ticket'); return; }
  const { id, opts } = parseArgv(argv);
  const args = { out: opts.out, config: opts.config };
  const dir = resolveOut(args);
  let isDir = false;
  try { isDir = fs.statSync(dir).isDirectory(); } catch (e) { /* reported below */ }
  if (!isDir) throw new Error(dir + ' is not a directory');
  const root = resolveRoot(dir);
  // CON-308. Required here: filed-id.js needs fleet.js, as this file does.
  const { answer } = await checkOne({ config: readConfig(args, dir, root), root, id: require('./filed-id').filedId(opts.out, id) });
  console.log(opts.json ? JSON.stringify(answer) : render(answer));
  process.exitCode = EXIT[answer.result];
}

module.exports = { cmdTicket, checkOne, providerKind, clean, FORMAT_AT };
