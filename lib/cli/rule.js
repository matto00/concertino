'use strict';

// `concertino rule <escalation-id> <option> --reason "..." [--out=DIR]`
// (CON-340): the driver session's own ruling on a delegated decision.
// Parsed by hand, like `answer`: a reason is free text after its flag.

const fs = require('fs');
const path = require('path');
const { red, green } = require('./shared');
const { printUsage } = require('./help');
const { mainCheckout } = require('../ask/common');
const { rule, RuleError } = require('../ask/rule');

const USAGE = 'usage: concertino rule <escalation-id> <option> --reason "<why>" [--out=DIR]';

function parseRuleArgv(argv) {
  const pos = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) { pos.push(argv[i]); continue; }
    const eq = /^--([a-z]+)=([\s\S]*)$/.exec(argv[i]);
    const name = eq ? eq[1] : argv[i].slice(2);
    if (name !== 'reason' && name !== 'out') throw new RuleError('unknown option --' + name + '. ' + USAGE);
    if (Object.prototype.hasOwnProperty.call(flags, name)) throw new RuleError('--' + name + ' was given twice');
    const value = eq ? eq[2] : argv[++i];
    if (value === undefined) throw new RuleError('--' + name + ' needs a value');
    flags[name] = value;
  }
  if (pos.length !== 2) throw new RuleError('expected an escalation id and one option. ' + USAGE);
  return { id: pos[0], option: pos[1], reason: flags.reason, out: flags.out };
}

function cmdRule(argv) {
  if (argv.includes('--help') || argv.includes('-h')) { printUsage('rule'); return; }
  try {
    const args = parseRuleArgv(argv);
    const dir = path.resolve(args.out || '.');
    const found = mainCheckout(dir);
    if (!found) throw new RuleError(dir + ' is in no git repository, so the run logs cannot be found');
    const { ticket } = rule(fs.realpathSync(found), args);
    console.log(green('ruled') + ' ' + ticket + ' \u2014 recorded as the driver\'s ruling, not the owner\'s');
  } catch (e) {
    if (!(e instanceof RuleError)) throw e;
    console.error(red('error: ') + e.message + ' \u2014 nothing was recorded');
    process.exit(e.code);
  }
}

module.exports = { cmdRule, parseRuleArgv };
