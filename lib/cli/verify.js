'use strict';

// `concertino verify <escalation-id> [--out=DIR]` (CON-339): did the owner
// answer this? Prints one JSON line; the exit status says which of four cases.

const fs = require('fs');
const path = require('path');
const { red } = require('./shared');
const { printUsage } = require('./help');
const { mainCheckout } = require('../ask/common');
const { verify, EXIT } = require('../../core/scripts/lib/answer-verify.cjs');

const USAGE = 'usage: concertino verify <escalation-id> [--out=DIR]';

function parseVerifyArgv(argv) {
  const ids = [];
  let out;
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) { ids.push(argv[i]); continue; }
    const eq = /^--out=([\s\S]*)$/.exec(argv[i]);
    if (!eq && argv[i] !== '--out') throw new Error('unknown option ' + argv[i]);
    out = eq ? eq[1] : argv[++i];
    if (out === undefined) throw new Error('--out needs a value');
  }
  if (ids.length !== 1) throw new Error('expected one escalation id, got ' + ids.length);
  return { id: ids[0], out };
}

function cmdVerify(argv) {
  if (argv.includes('--help') || argv.includes('-h')) { printUsage('verify'); return; }
  let args;
  try {
    args = parseVerifyArgv(argv);
  } catch (e) {
    console.error(red('error: ') + e.message + '. ' + USAGE);
    process.exit(1);
  }
  let result;
  try {
    const dir = path.resolve(args.out || '.');
    const found = mainCheckout(dir);
    if (!found) throw new Error(dir + ' is in no git repository, so the run logs cannot be found');
    result = verify(fs.realpathSync(found), args.id);
  } catch (e) {
    // Anything that stops the check is "no match", never a usage error.
    result = { id: args.id, ticket: null, status: 'mismatch', options: [], answers: [], notes: [], head_sha: null, reason: e.message };
  }
  const { id, ticket, status, options, answers, notes, head_sha: headSha, reason } = result;
  console.log(JSON.stringify({ id, ticket, status, options, answers, notes, head_sha: headSha, reason }));
  process.exitCode = EXIT[status];
}

module.exports = { cmdVerify, parseVerifyArgv };
