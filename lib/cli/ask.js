'use strict';

// `concertino ask <escalation-id> --question "<wording>" --option "<label>=<option>"
// [--means "<text>"] ... [--out=DIR]` (CON-335). Prints the form input as JSON.
// `concertino ask <escalation-id> --show` (CON-342) prints the open question.
// Parsed by hand: flags repeat and their order groups them.

const path = require('path');
const { red } = require('./shared');
const { printUsage } = require('./help');
const { mainCheckout } = require('../ask/common');
const { register, show, AskError } = require('../ask/register');

const FLAGS = ['--question', '--option', '--means', '--out'];

function parseAskArgv(argv) {
  const groups = [];
  const ids = [];
  let out;
  let option = null;
  let showing = false;
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) { ids.push(argv[i]); continue; }
    if (argv[i] === '--show') { showing = true; continue; }
    const eq = /^(--[a-z]+)=([\s\S]*)$/.exec(argv[i]);
    const flag = eq ? eq[1] : argv[i];
    if (!FLAGS.includes(flag)) throw new AskError('unknown option ' + flag);
    const value = eq ? eq[2] : argv[++i];
    if (value === undefined) throw new AskError(flag + ' needs a value');
    const group = groups[groups.length - 1];
    if (flag === '--out') {
      out = value;
    } else if (flag === '--question') {
      groups.push({ wording: value, options: [] });
      option = null;
    } else if (flag === '--option') {
      if (!group) throw new AskError('--option comes after its --question');
      const at = value.lastIndexOf('=');
      if (at < 0) throw new AskError('--option takes "<label>=<option>", got ' + JSON.stringify(value));
      option = { label: value.slice(0, at), token: value.slice(at + 1) };
      group.options.push(option);
    } else {
      if (!option) throw new AskError('--means comes after its --option');
      if (option.means !== undefined) throw new AskError('--means was given twice for ' + JSON.stringify(option.label));
      option.means = value;
    }
  }
  if (ids.length !== 1) throw new AskError('expected one escalation id, got ' + ids.length);
  if (showing) {
    if (groups.length) throw new AskError('--show takes no --question');
    return { id: ids[0], groups, out, show: true };
  }
  if (!groups.length) throw new AskError('give at least one --question');
  return { id: ids[0], groups, out };
}

function cmdAsk(argv) {
  if (argv.includes('--help') || argv.includes('-h')) { printUsage('ask'); return; }
  try {
    const { id, groups, out, show: showing } = parseAskArgv(argv);
    const dir = path.resolve(out || '.');
    const root = mainCheckout(dir);
    if (!root) throw new AskError(dir + ' is in no git repository, so the run logs cannot be found');
    console.log(JSON.stringify(showing ? show(root, id) : register(root, id, groups)));
  } catch (e) {
    if (!(e instanceof AskError)) throw e;
    console.error(red('error: ') + e.message + ' \u2014 nothing was registered');
    process.exit(1);
  }
}

module.exports = { cmdAsk, parseAskArgv };
