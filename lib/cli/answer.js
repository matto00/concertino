'use strict';

// `concertino answer <ticket> <value> [--escalation-id <id>] [--sub <index> --total <n>] [--out=DIR]`
// (CON-76 design.md Decision 4 / escalation-answer-cli spec) — a thin CLI
// wrapper over lib/ui/store.js's existing writeAnswer/writeSubAnswer, so a
// chat-given answer resolves through the exact same O_EXCL/rename-guarded
// authority the dashboard's own escalation.js controller already uses. No
// independent answer.json construction, locking, or JSON-shape logic here —
// see the escalation-answer-cli spec's "thin CLI wrapper" requirement.
//
// Argument shape is deliberately parsed by hand here rather than via
// shared.js's parseArgs: `--sub <index> --total <n>` are value-bearing flags
// interleaved with two positionals (ticket, value) — parseArgs' `--k=v`-only
// convention (every other command's flags: `--out=DIR`, `--config=PATH`)
// can't represent a space-separated `--sub 1` without losing the association
// between the flag and its value. This parser accepts both `--sub 1` and
// `--sub=1` for every flag it recognizes, so either form works.
const path = require('path');
const { spawnSync } = require('child_process');
const { red, green, yellow, dim } = require('./shared');
const { printUsage } = require('./help');
const store = require('../ui/store');
const E = require('../ui/escalations');

// CON-216: the command names the escalation it answers (`--escalation-id`),
// refuses to guess when several are open, and works on the one log that
// emit-event.sh writes to (the main checkout, ticket in upper case). Which
// escalations are open is lib/ui/escalations.js's job.
const OPTIONS = ['sub', 'total', 'channel', 'out', 'escalation-id'];
const LEGAL_CHANNELS = ['dashboard', 'cli', 'chat'];
const TICKET_RE = /^[A-Za-z#][A-Za-z0-9_-]*[0-9]$/; // what emit-event.sh accepts
const USAGE = 'usage: concertino answer <ticket> <value> [--escalation-id <id>] [--sub <index> --total <n>]'
  + ' [--channel=<dashboard|cli|chat>] [--out=DIR]';

// Every refusal goes through here: it says that nothing was recorded.
function refuse(msg, code) {
  const tail = /nothing was recorded/.test(msg) ? '' : ' \u2014 nothing was recorded';
  console.error(red('error: ') + msg + tail);
  process.exit(code || 1);
}

function alreadyAnswered(detail) {
  console.log(yellow('already answered') + dim(' \u2014 ' + detail + 'nothing was recorded'));
}

const isKnownOption = (a) => /^--(sub|total|channel|out|escalation-id|help)(=|$)/.test(a);

// Parsed by hand: `--sub 1` (a space before the value) is as legal as
// `--sub=1`. Known options are matched first. Any other `--word` is refused,
// so a misspelled `--escalation_id` can never be dropped silently, unless it
// holds white space, which makes it an answer text ("--squash merge, yes").
function parseAnswerArgv(argv) {
  const pos = [];
  const flags = {};
  const errors = [];
  const set = (name, value) => {
    if (Object.prototype.hasOwnProperty.call(flags, name)) errors.push('--' + name + ' was given twice');
    else flags[name] = value;
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const eq = /^--([a-z-]+)=([\s\S]*)$/.exec(a);
    if (eq && OPTIONS.includes(eq[1])) { set(eq[1], eq[2]); continue; }
    const bare = /^--([a-z-]+)$/.exec(a);
    if (bare && OPTIONS.includes(bare[1])) {
      const next = argv[i + 1];
      if (next === undefined || isKnownOption(next)) {
        // An empty id is its own refusal below (it lists the open escalations).
        if (bare[1] === 'escalation-id') set('escalation-id', '');
        else errors.push('--' + bare[1] + ' needs a value');
        continue;
      }
      set(bare[1], next);
      i += 1;
      continue;
    }
    if (a.startsWith('--') && !/\s/.test(a)) {
      errors.push('unknown option ' + a.split('=')[0]);
      continue;
    }
    pos.push(a);
  }
  return { pos, flags, errors };
}

// The repository root emit-event.sh writes to: the parent of git's common
// dir, asked from `dir`. Same method as that script's main_checkout().
function mainCheckout(dir) {
  const r = spawnSync('git', ['rev-parse', '--git-common-dir'], { cwd: dir, encoding: 'utf8' });
  const common = r.status === 0 ? r.stdout.trim() : '';
  return common ? path.dirname(path.resolve(dir, common)) : null;
}

// Where the answer goes: { root, ticket, script }, or a refusal.
function locate(outFlag, ticketArg) {
  if (!TICKET_RE.test(ticketArg)) {
    refuse('"' + ticketArg + '" is not a ticket id that emit-event.sh accepts');
  }
  const dir = path.resolve(outFlag || '.');
  const root = mainCheckout(dir);
  if (!root) refuse(dir + ' is in no git repository, so the run\'s log cannot be found');
  const fs = require('fs');
  const script = [root, dir]
    .map((d) => path.join(d, 'scripts', 'concertino', 'emit-event.sh'))
    .find((f) => fs.existsSync(f));
  if (!script) refuse('no scripts/concertino/emit-event.sh in ' + root + ' or ' + dir + ', so no event could be written');
  return { root, ticket: ticketArg.toUpperCase(), script };
}

// Print why no escalation was chosen, then exit.
function refuseTarget(pick, ctx) {
  const { kind, code, open } = pick.refuse;
  const list = () => console.error(E.formatOpenList(open, ctx).join('\n'));
  if (kind === 'unknown') {
    const what = ctx.id === '' ? 'the escalation id is empty' : 'no escalation with id ' + JSON.stringify(ctx.id) + ' in the log of ' + ctx.ticket;
    console.error(red('error: ') + what + ' \u2014 nothing was recorded');
    console.error(open.length ? 'Open escalations:' : 'No escalation is open.');
    if (open.length) list();
    process.exit(code);
  }
  if (kind === 'several') {
    console.error(red('error: ') + open.length + ' escalations are open and the answer names none \u2014 nothing was recorded.');
    console.error('Open escalations, each with the command that answers it:');
    list();
    process.exit(code);
  }
  // 'answered' (an id) and 'latest-answered' (no id): the same exit 2 as a lost race.
  alreadyAnswered(kind === 'answered' ? 'escalation ' + ctx.id + ' has its answer; ' : 'the latest escalation has its answer; ');
  if (kind === 'latest-answered') {
    console.error('The value you gave belonged to the question already answered.');
  }
  if (open.length) {
    console.error('Older escalations still open (check that the value fits before you run one):');
    list();
  }
  process.exit(code);
}

// After a write that resolves the escalation, record `escalation.answered`
// through emit-event.sh's generic event write (CON-76 Decision 4a): this file
// builds no JSON line of its own. Returns { ok, reason }: the emitter exits
// non-zero, with its reason on stderr, when the event is not in the log
// (CON-215). An older render still exits 0 on a lost write; this can only
// report what the emitter tells it.
function recordAnswered(place, extraArgs) {
  const args = ['escalation.answered', 'ticket=' + place.ticket, 'role=orchestrator'].concat(extraArgs);
  const r = spawnSync(place.script, args, { cwd: place.root, encoding: 'utf8', stdio: ['ignore', 'ignore', 'pipe'] });
  if (r.status === 0) return { ok: true };
  const lines = String(r.stderr || '').trim().split('\n').filter(Boolean);
  const reason = lines.length ? lines[lines.length - 1] : (r.error ? r.error.message : 'emit-event.sh exited ' + r.status);
  return { ok: false, reason };
}

// The answer is stored but its event is not in the log: say so and exit 3
// (1 means nothing was recorded, 2 means already answered). Nothing on stdout
// says "recorded" or "answered". Re-running this command would report
// "already answered" and write no event, so the recovery is by hand.
function reportLostEvent(ticket, result) {
  console.error(red('error: ') + 'the answer for ' + ticket + ' is stored in answer.json, but escalation.answered was NOT logged: '
    + result.reason);
  console.error('The gate it would clear stays closed until the event exists. Running this command again will only say "already answered"'
    + ' and write no event. Restore write access to the run\'s events.jsonl, then tell the driver, who records the answer by hand.');
  process.exit(3);
}

// Refuse an answer whose event line emit-event.sh would cut (it would drop the
// text and the id): checked before anything is written.
function checkSize(place, fields) {
  const project = process.env.CONCERTINO_PROJECT || path.basename(place.root);
  if (E.answeredLineBytes({ project, ticket: place.ticket, fields }) > E.MAX_EVENT_LINE) {
    refuse('the answer is too long for one event line (limit ' + E.MAX_EVENT_LINE + ' bytes); shorten it');
  }
}

async function cmdAnswer(argv) {
  // `--help`/`-h` are looked for in the raw argv first (CON-76 Decision 2).
  if (argv.includes('--help') || argv.includes('-h')) { printUsage('answer'); process.exit(0); }
  const { pos, flags, errors } = parseAnswerArgv(argv);
  if (errors.length) refuse(errors.join('; ') + '. ' + USAGE);
  if (pos.length > 2) {
    refuse('expected a ticket and one value but got ' + pos.length + ' words (' + pos.slice(2).map((w) => JSON.stringify(w)).join(', ')
      + ' \u2026): quote the value, and write options as --name value. ' + USAGE);
  }
  const [ticketArg, value] = pos;
  if (!ticketArg || value === undefined) refuse(USAGE);

  // CON-188: an explicit channel, default `cli`; an unknown one is refused
  // before any write.
  const channel = flags.channel === undefined ? 'cli' : flags.channel;
  // CON-340: a driver's own decision is never recorded through here.
  if (channel === 'self-approved') {
    refuse('--channel=self-approved is no longer accepted: a driver records its own decision with '
      + '`concertino rule <escalation-id> <option> --reason "..."`, and everything else is the owner\'s');
  }
  if (!LEGAL_CHANNELS.includes(channel)) {
    refuse('invalid --channel ' + JSON.stringify(channel) + ' (must be one of: ' + LEGAL_CHANNELS.join(', ') + ')');
  }
  const place = locate(flags.out, ticketArg);
  const { root, ticket } = place;
  const hasSub = flags.sub !== undefined || flags.total !== undefined;

  // Which escalation is answered (design.md Decision 2). The shape checks
  // below use THAT escalation's own raise, never what the caller claims.
  const list = E.listEscalations(store.readEvents(root, ticket).events);
  const listCtx = { ticket, value, channel: flags.channel, sub: flags.sub, out: flags.out, id: flags['escalation-id'] };
  const pick = E.pickTarget(list, flags['escalation-id']);
  if (pick.refuse) refuseTarget(pick, listCtx);
  const raise = pick.raise;
  // CON-342: nothing typed here stands for the owner on a form question.
  if (raise && raise.form) {
    refuse(raise.id + ' was raised for the form: answer it with `concertino ask ' + raise.id + '` and the form');
  }
  const shape = E.shapeOf(raise);
  const target = raise ? { escalationId: raise.id, raisedAt: raise.t, allowOlder: true } : undefined;
  const label = raise && raise.id ? raise.id : ticket;

  if (shape.found && shape.multiPart && !hasSub) {
    refuse(label + ' is a multi-part escalation (' + shape.total
      + ' sub-questions) \u2014 answer it with --sub <index> (1-based), e.g. --sub 1 for the first');
  }
  if (shape.found && !shape.multiPart && hasSub) {
    refuse(label + ' is a single-question escalation \u2014 do not pass --sub/--total');
  }

  if (hasSub) {
    // CON-151: `--sub` is 1-based for humans and converted to the 0-based
    // slot only here, right before store.writeSubAnswer.
    const humanIndex = Number(flags.sub);
    if (!Number.isInteger(humanIndex)) refuse('--sub <index> (1-based) must be an integer');

    // CON-156: --total is checked against, and when omitted taken from, the
    // chosen raise's real sub-question count. A wrong --total would resize
    // the stored answers and drop the ones already recorded. It is required
    // only when the log holds no raise to learn the count from.
    let total;
    if (flags.total !== undefined) {
      total = Number(flags.total);
      if (!Number.isInteger(total)) refuse('--total <n> must be an integer');
      if (shape.found && shape.multiPart && total !== shape.total) {
        refuse('--total ' + total + ' does not match ' + label + "'s real sub-question count (" + shape.total
          + ') \u2014 a mismatched --total would resize the stored answers and could drop the ones already recorded');
      }
    } else if (shape.found && shape.multiPart) {
      total = shape.total;
    } else {
      refuse('--total <n> is required (no escalation.raised event found for ' + ticket
        + ' to derive the real sub-question count from)');
    }
    if (humanIndex < 1 || humanIndex > total) {
      refuse('sub-question index out of range: ' + humanIndex + ' (valid range: 1-' + total + ')');
    }
    const slot = humanIndex - 1;

    // CON-179: the sub-question's own text rides along in the stored file,
    // taken from the raise, never from the caller; the full list lets the
    // store recover from a file that belongs to another raise.
    const question = (shape.found && shape.multiPart && shape.subQuestions[slot])
      ? shape.subQuestions[slot].question
      : undefined;

    // Refuse before writing when the final event line would be cut: the
    // parts already stored count, the missing ones are counted as empty.
    const stored = store.readSubAnswers(root, ticket, target);
    const values = Array.from({ length: total }, (_, i) => {
      const v = stored && stored.subAnswers[i] != null ? store.subAnswerValue(stored.subAnswers[i]) : null;
      return v == null ? '' : v;
    });
    values[slot] = value;
    checkSize(place, [['sub_answers', JSON.stringify(values)], ['resolution_channel', channel],
      ['escalation_id', raise && raise.id ? raise.id : '']]);

    const result = store.writeSubAnswer(root, ticket, slot, value, total, question, shape.subQuestions, target, channel);
    if (!result.ok && result.reason === 'answered') {
      alreadyAnswered('');
      process.exit(2);
    }
    if (!result.ok) refuse(result.error);

    // CON-179: a discard of earlier answers is never silent.
    if (result.discarded) {
      console.log(yellow('warning: ') + 'a previous answer for ' + ticket
        + ' did not match the currently-raised escalation and was discarded ('
        + result.discardedCount + ' prior answer' + (result.discardedCount === 1 ? '' : 's')
        + ' lost) \u2014 starting this escalation over from this answer');
    }

    const now = store.readSubAnswers(root, ticket, target);
    if (result.complete) {
      const done = ((now && now.subAnswers) || []).map(store.subAnswerValue);
      // CON-188: the channel rides along; the id only when the raise has one.
      const extraArgs = ['sub_answers=' + JSON.stringify(done), 'resolution_channel=' + channel];
      if (shape.escalationId) extraArgs.push('escalation_id=' + shape.escalationId);
      const logged = recordAnswered(place, extraArgs);
      if (!logged.ok) reportLostEvent(ticket, logged);
      console.log(green('answered') + ' ' + ticket + ' (sub ' + humanIndex + '/' + total + ') \u2014 escalation.answered recorded');
      process.exit(0);
    }

    const missing = ((now && now.subAnswers) || []).map((a, i) => (store.subAnswerValue(a) == null ? i + 1 : 0)).filter(Boolean);
    console.log(green('recorded') + ' ' + ticket + ' (sub ' + humanIndex + '/' + total
      + ') \u2014 escalation still open, not yet resolved; still missing: ' + (missing.length ? missing.join(', ') : 'none'));
    process.exit(0);
  }

  checkSize(place, [['answer', value], ['resolution_channel', channel],
    ['escalation_id', raise && raise.id ? raise.id : '']]);
  const result = store.writeAnswer(root, ticket, value, target, 'cli', channel);
  if (!result.ok && result.reason === 'answered') {
    alreadyAnswered('');
    process.exit(2);
  }
  if (!result.ok) refuse(result.error);

  const extraArgs = ['answer=' + value, 'resolution_channel=' + channel];
  if (shape.escalationId) extraArgs.push('escalation_id=' + shape.escalationId);
  const logged = recordAnswered(place, extraArgs);
  if (!logged.ok) reportLostEvent(ticket, logged);
  console.log(green('answered') + ' ' + ticket + ' \u2014 escalation.answered recorded');
  process.exit(0);
}

module.exports = { cmdAnswer, parseAnswerArgv };
