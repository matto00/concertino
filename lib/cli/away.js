'use strict';

// `concertino away [open|close] [--out=DIR]` (CON-365): the owner's away period,
// and with no action the state and every driver ruling since it opened.

const fs = require('fs');
const path = require('path');
const { red } = require('./shared');
const { printUsage } = require('./help');
const { mainCheckout } = require('../ask/common');
const A = require('../ask/away');

const USAGE = 'usage: concertino away [open|close] [--out=DIR]';

// Agents write these texts, so no control character reaches the terminal.
const line = (v) => String(v === undefined || v === null || v === '' ? '(not recorded)' : v)
  .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ');
const when = (t) => new Date(t).toISOString();

function report(root) {
  const { away, since, until, why } = A.state(root);
  const out = [away ? 'away since ' + when(since) + ', at most until ' + when(until) : 'not away: ' + why];
  if (since !== null) {
    const rulings = A.rulingsSince(root, since);
    out.push('driver rulings since ' + when(since) + ': ' + (rulings.length || 'none'));
    for (const r of rulings) {
      out.push('', line(r.ticket) + '  ' + when(r.t) + '  ' + line(r.id),
        '  question: ' + line(r.question),
        '  choice:   ' + line(r.choice),
        '  reason:   ' + line(r.reason),
        '  undo:     ' + line(r.undo));
    }
  }
  return out.join('\n');
}

function cmdAway(argv) {
  if (argv.includes('--help') || argv.includes('-h')) { printUsage('away'); return; }
  try {
    const words = [];
    let out;
    for (let i = 0; i < argv.length; i++) {
      const eq = /^--out=([\s\S]*)$/.exec(argv[i]);
      if (eq) out = eq[1];
      else if (argv[i] === '--out') out = argv[++i];
      else words.push(argv[i]);
    }
    if (words.length > 1 || (words.length && !['open', 'close'].includes(words[0]))) throw new A.AwayError(USAGE);
    const dir = path.resolve(out || '.');
    const found = mainCheckout(dir);
    if (!found) throw new A.AwayError(dir + ' is in no git repository, so the run logs cannot be found');
    const root = fs.realpathSync(found);
    if (words[0] === 'open') console.log('ESCALATION ' + A.open(root));
    else if (words[0] === 'close') { A.close(root); console.log('away is closed'); }
    else console.log(report(root));
  } catch (e) {
    if (!(e instanceof A.AwayError)) throw e;
    console.error(red('error: ') + e.message);
    process.exit(1);
  }
}

module.exports = { cmdAway };
