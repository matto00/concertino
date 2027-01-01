#!/usr/bin/env node
// concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/lib/plan-fixes.cjs (the next sync overwrites local edits)
'use strict';
// plan-fixes.cjs (CON-370): small named plan fixes that go on to building
// without another plan review, and what the code review must answer for them.
//
//   carried <TICKET>   exit 0 only when the latest design verdict is a refusal
//                      that passes the design gate; prints the fixes
//   list <TICKET>      the fixes the code review answers, one per line
//   pr <TICKET>        the section for the pull request body; nothing if none
//
// All three are run from inside the worktree. Only the design reviewer marks a
// finding small (`fix=`), and only the emitter decides `carried`: everything
// else reads the log. Anything that cannot be read means not carried.

const fs = require('fs');
const path = require('path');

const MAX_FIX = 500;
const NO_FIX_CLASSES = ['security', 'record'];

// Required when used: gate-verdicts.cjs requires this file.
const designs = (events) => require('./gate-verdicts.cjs').verdictsOf(events, 'skeptic', 'design');
const lastReview = (events) => {
  const start = events.map((e) => e.kind).lastIndexOf('run.start');
  return require('./gate-verdicts.cjs').verdictsOf(events.slice(start + 1), 'evaluator', null).pop();
};
const oneLine = (v) => String(v).replace(/[\p{Cc}\u2028\u2029`]/gu, ' ');

// --- what the emitter takes from the arguments -------------------------------

// The findings, each design-gate one with the `fix=` that directly follows it.
// On an evaluator or final-gate verdict `fix=` is ignored, so those refuse as
// they always did. Throws on a fix the design reviewer may not give.
function withFixes(args, parseFinding, { role, gate, verdict }) {
  const design = role === 'skeptic' && gate === 'design';
  const findings = [];
  args.forEach((arg, i) => {
    if (arg.startsWith('finding=')) findings.push(parseFinding(arg.slice('finding='.length)));
    if (!design || !arg.startsWith('fix=')) return;
    const fix = arg.slice('fix='.length);
    const no = (why) => { throw new Error('fix= refused: ' + why); };
    if (verdict !== 'REFUTE') no('only a design-gate REFUTE names a fix');
    if (i === 0 || !args[i - 1].startsWith('finding=')) no('it must directly follow the finding= it fixes');
    if (!fix.trim()) no('it is empty');
    if (/[\r\n\u2028\u2029]/.test(fix)) no('it has more than one line');
    if (fix.length > MAX_FIX) no(`it is over ${MAX_FIX} characters`);
    const finding = findings[findings.length - 1];
    if (NO_FIX_CLASSES.includes(finding.class)) no(`a ${finding.class} finding takes no fix`);
    finding.fix = fix;
  });
  return findings;
}

// --- is a design refusal carried ---------------------------------------------

const readReport = (ref) => { try { return fs.readFileSync(ref, 'utf8'); } catch { return null; } };

const escaped = (text) => text.replace(/[^A-Za-z0-9_ #-]/g, '\\$&');

// An entry is read as written and with the markup that can split a word or a name
// taken out. Whatever either reading finds counts, so a second one only refuses more.
const unmarked = (text) => text.replace(/\]\([^)]*\)|\]\[[^\]]*\]|<[^<>]*>/g, '').replace(/&#?\w+;/g, ' ')
  .replace(/[\u2010-\u2015\u2212]/g, '-').replace(/[\p{Cf}*_`~\\[\]]/gu, '');
const readings = (text) => [text, unmarked(text)];

// Bounded by letters: `\b` sees no boundary next to `_`.
const HALF_RESOLVED = /(?<![A-Za-z])(not|partially|partly)[^A-Za-z]*resolved(?![A-Za-z])/i;
const OPEN = /(?<![A-Za-z])un[^A-Za-z]*resolved(?![A-Za-z])/i;

// A design report is named only with its request's number directly after it.
const numberless = (text) => [...text.matchAll(/skeptic-design-\p{Nd}+/giu)]
  .some((m) => !/^skeptic-design-[0-9]+\.md[`'"]?\s*#[0-9]/.test(text.slice(m.index)));

// The requests a text mentions, a bare `#<n>` being one of the entry's own report
// `file`. A name with no space before `#` is read both as that name and as bare.
const mentions = (text, file) => [/(?:([A-Za-z0-9_.-]+\.md)[`'"]?\s+)?#([0-9]+)/g,
  /(?:([A-Za-z0-9_.-]+\.md)[`'"]?\s*)?#([0-9]+)/g]
  .flatMap((pattern) => [...text.matchAll(pattern)].map((m) => `${m[1] || file} #${m[2]}`));

// Does the report allow carrying `count` blocking findings? Its change requests
// must be exactly that many numbered items, and every earlier request it marks
// as open must be named by one of them.
function reportAllows(report, count) {
  const text = report.replace(/\r\n/g, '\n');
  if (/[\r\u2028\u2029]/.test(text)) return false;
  const lines = text.split('\n');
  const only = (heading) => {
    const at = lines.indexOf(heading);
    return at === lines.lastIndexOf(heading) ? at : -1;
  };
  const requests = only('### Change Requests');
  const prior = only('### Prior change requests');
  const drift = only('### Criterion drift');
  if (requests === -1 || prior === -1 || drift <= prior) return false;

  // Markdown shows a list marker indented 1-2 spaces as a request of its own.
  const sibling = /^ {1,2}([-*+]|[0-9]+[.)])(\s|$)/;

  const section = [];
  let items = 0;
  for (const line of lines.slice(requests + 1)) {
    if (line === '### Fix before merge' || line.startsWith('### Non-blocking notes')) break;
    section.push(line);
    if (!line.trim()) continue;
    const numbered = /^([0-9]+)\. /.exec(line);
    if (numbered) {
      items += 1;
      if (numbered[1] !== String(items)) return false;
    } else if (!items || !/^[ \t]/.test(line) || sibling.test(line)) return false;
  }
  if (items !== count) return false;

  // The disposition is read at one place, the start of the entry, never searched for.
  const entries = [];
  for (const line of lines.slice(prior + 1, drift)) {
    if (!line.trim()) continue;
    const entry = /^- (([A-Za-z0-9_.-]+\.md) #[0-9]+): (RESOLVED|UNRESOLVED)(?=$| [-—] )/.exec(line);
    if (entry) entries.push({ name: entry[1], file: entry[2], open: entry[3] === 'UNRESOLVED', text: line });
    else if (entries.length && /^[ \t]/.test(line)) entries[entries.length - 1].text += '\n' + line;
    else return false;
  }
  if (!entries.length) return false;
  const heads = new Set(entries.map((e) => e.name));
  const asked = section.join('\n');
  const restated = (name) => new RegExp('(?<![A-Za-z0-9_.-])' + escaped(name) + '(?![0-9])').test(asked);
  return entries.every((e) => {
    const read = readings(e.text);
    if (read.some((t) => HALF_RESOLVED.test(t) || numberless(t))) return false;
    // Every request an entry names is checked: it has an entry of its own, and
    // it is restated when the entry that names it holds anything open.
    const named = read.flatMap((t) => mentions(t, e.file));
    if (!named.every((name) => heads.has(name))) return false;
    return !(e.open || read.some((t) => OPEN.test(t))) || named.every(restated);
  });
}

// For a design REFUTE about to be recorded: `events` is the whole log, `ref` its
// report, `problemOf` why a report does not count.
function carries(events, findings, ref, problemOf) {
  // A plan that was ever confirmed or built is never carried again. A review of
  // code says it was built, whether or not an executor event was written.
  const { verdictsOf, reportUsed } = require('./gate-verdicts.cjs');
  const built = (e) => ['agent.spawn', 'agent.resume', 'agent.return'].includes(e.kind) && e.agent === 'executor';
  if (events.some(built) || verdictsOf(events, 'evaluator', null).length || verdictsOf(events, 'skeptic', 'final').length
    || designs(events).some((e) => e.verdict === 'CONFIRM')) return false;
  if (problemOf(ref)) return false;
  const report = readReport(ref);
  // A new review means a new report.
  if (!report || reportUsed(events, ref)) return false;
  const start = events.map((e) => e.kind).lastIndexOf('run.start');
  if (start === -1) return false;
  // At least the second refusal: an earlier one that counts.
  const second = designs(events.slice(start + 1)).some((e) => e.verdict === 'REFUTE' && !problemOf(e.ref));
  const blocking = findings.filter((f) => f.class !== 'record');
  return second && blocking.length > 0 && blocking.every((f) => f.fix) && reportAllows(report, blocking.length);
}

// --- the list and the code review's answers ----------------------------------

// Every fix of every carried refusal of this delivery, identical ones once. It
// only ever grows until the run is delivered, so an id never changes.
function fixList(events) {
  const from = events.reduce((at, e, i) => (e.kind === 'run.end' && e.status === 'delivered' ? i + 1 : at), 0);
  const list = new Map();
  for (const e of designs(events.slice(from))) {
    if (e.carried !== true) continue;
    for (const f of [].concat(e.findings || [])) {
      if (!f || typeof f.fix !== 'string') continue;
      const files = [].concat(f.files || []);
      const key = JSON.stringify([f.class, files, f.fix]);
      if (!list.has(key)) list.set(key, { id: 'F' + (list.size + 1), class: f.class, files, fix: f.fix });
    }
  }
  return [...list.values()];
}

// What the evaluator verdict `ev` of the log `events` records as checked. Only a
// clean review with its own report checked anything (CON-352); `dirs` are the
// run's record folders, which that report has to be in.
function checksOf(events, ev, dirs) {
  const { reportProblem, cleanProblem, reportUsedBefore } = require('./gate-verdicts.cjs');
  if (!ev || reportProblem(ev.ref, dirs) || cleanProblem(events, ev) || reportUsedBefore(events, ev)) return [];
  return [].concat(ev.checked || []);
}

// The listed ids that the evaluator verdict `ev` does not record as checked.
function unchecked(events, ev, dirs) {
  const done = new Set(checksOf(events, ev, dirs).map((c) => c && c.id));
  return fixList(events).filter((f) => !done.has(f.id)).map((f) => f.id);
}

// A regular file tracked at the reviewed commit, outside openspec/.
// `git` runs one command in the worktree and returns its output.
function trackedTest(git, head, file) {
  if (!/^[0-9a-f]{40}$/i.test(head || '')) return false;
  if (path.posix.isAbsolute(file) || path.posix.normalize(file) !== file || /^(\.\.|openspec)(\/|$)/.test(file)) return false;
  let found;
  try { found = git(['ls-tree', '--full-tree', '-z', head, '--', file]).split('\0').filter(Boolean); } catch { return false; }
  return found.length === 1 && /^100(644|755) blob /.test(found[0]) && found[0].endsWith('\t' + file);
}

// What an evaluator verdict records as checked, from its `fixcheck=<id>:yes:<test
// file>` and `fixcheck=<id>:no` answers. A PASS is refused (throws) unless every
// listed fix is answered once with a good test; a FAIL is never refused here, and
// an answer that is not good is simply not recorded.
function checkedBy(args, list, verdict, isTest) {
  const answers = new Map();
  const wrong = [];
  for (const arg of args.filter((a) => a.startsWith('fixcheck='))) {
    const m = /^(F[0-9]+):(?:no|yes:(.+))$/.exec(arg.slice('fixcheck='.length));
    if (!m) { wrong.push('unreadable answer ' + oneLine(arg).slice(0, 100)); continue; }
    if (!list.some((f) => f.id === m[1])) wrong.push(m[1] + ' is not a listed fix');
    answers.set(m[1], (answers.get(m[1]) || []).concat(m[2] || ''));
  }
  const checked = [];
  for (const { id } of list) {
    const given = answers.get(id) || [];
    if (given.length !== 1) wrong.push(id + (given.length ? ' is answered more than once' : ' is not answered'));
    else if (!given[0]) wrong.push(id + ' is answered no');
    else if (!isTest(given[0])) wrong.push(id + ': its test is not a tracked file outside openspec/ at the reviewed commit');
    else checked.push({ id, test: given[0] });
  }
  if (verdict === 'PASS' && wrong.length) {
    throw new Error('a PASS needs every plan fix checked (plan-fixes.cjs list): ' + wrong.join('; '));
  }
  return checked;
}

// --- command line -------------------------------------------------------------

const line = (f) => `${f.id} ${f.class}${f.files.length ? ' ' + oneLine(f.files.join(',')) : ''}: ${oneLine(f.fix)}`;

// A code span, so that reviewer text cannot mention or format anything.
const code = (text) => '`' + oneLine(text) + '`';

function prSection(events, dirs) {
  const list = fixList(events);
  if (!list.length) return [];
  const review = lastReview(events);
  const checked = checksOf(events, review, dirs);
  return ['## Plan fixes carried without another plan review', ''].concat(list.map((f) => {
    const found = checked.find((c) => c && c.id === f.id);
    return `- ${f.id} (${f.class}${f.files.length ? ', ' + code(f.files.join(',')) : ''}): ${code(f.fix)}: `
      + (found ? `checked by the code review, test ${code(found.test)}` : 'not recorded as checked');
  }));
}

function main(argv) {
  const [mode, given] = argv;
  if (argv.length !== 2 || !['carried', 'list', 'pr'].includes(mode)) {
    throw new Error('usage: plan-fixes.cjs carried|list|pr <TICKET>');
  }
  const { worktreeRoot, mainCheckout } = require('./verdict-findings.cjs');
  const { canonicalIn } = require('./ticket-id.cjs');
  const { judge, readEvents, recordDirs, GATES } = require('./gate-verdicts.cjs');
  const root = mainCheckout(worktreeRoot());
  const ticket = canonicalIn(path.resolve(__dirname, '..'), given).toUpperCase();
  const runs = path.join(root, '.concertino', 'runs');
  const events = readEvents(path.join(runs, ticket, 'events.jsonl'));
  if (mode === 'carried') {
    const latest = designs(events.slice(events.map((e) => e.kind).lastIndexOf('run.start') + 1)).pop();
    const status = judge(events, recordDirs(runs, ticket), GATES.find((g) => g.id === 'design'), { root, ticket }).split('|')[2];
    if (!latest || latest.verdict !== 'REFUTE' || latest.carried !== true || status !== 'ok') {
      console.error('plan-fixes: the latest design verdict is not a carried refusal');
      return 1;
    }
  }
  const out = mode === 'pr' ? prSection(events, recordDirs(runs, ticket)) : fixList(events).map(line);
  process.stdout.write(out.map((l) => l + '\n').join(''));
  return 0;
}

module.exports = { withFixes, carries, fixList, unchecked, trackedTest, checkedBy };

if (require.main === module) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (e) {
    console.error(`plan-fixes: ${e.stderr || e.message}`);
    process.exitCode = 2;
  }
}
