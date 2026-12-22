#!/usr/bin/env node
// concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/lib/ci-rollup.cjs (the next sync overwrites local edits)
'use strict';

// ci-rollup.cjs: the one place that decides whether a PR's checks are green.
//
// Used by lib/ci-gate.sh (check-pr-mergeable.sh and check-merge-readiness.sh)
// through the `judge` command, and by lib/config.js through
// validateCiConfig(). It lives under core/scripts/lib/ because that is the
// only code a consuming repo receives.
//
// The module is pure apart from loadCiConfig(), which reads one file. Node
// 16 compatible: no newer APIs.

const fs = require('fs');
const path = require('path');

const CI_KEYS = ['requiredChecks', 'hasChecks'];
const RUNNING = ['', 'PENDING', 'QUEUED', 'IN_PROGRESS', 'WAITING', 'EXPECTED', 'REQUESTED', 'COMPLETED'];
const NO_CI_HINT = 'If this repo has no CI, set "ci": { "hasChecks": false } in concertino.config.json in the main checkout';

function defaultCi() {
  return { requiredChecks: [], hasChecks: true };
}

// Returns { value, errors }. `value` is the normalised block, `errors` a list
// of plain sentences; an empty list means valid. `undefined` is the default.
function validateCiConfig(ci) {
  if (ci === undefined) return { value: defaultCi(), errors: [] };
  if (ci === null || typeof ci !== 'object' || Array.isArray(ci)) {
    return { value: defaultCi(), errors: ['ci must be an object'] };
  }
  const errors = [];
  Object.keys(ci).forEach((k) => {
    if (CI_KEYS.indexOf(k) === -1) errors.push('ci.' + k + ' is not a known setting (known: ' + CI_KEYS.join(', ') + ')');
  });
  const value = defaultCi();
  if (ci.requiredChecks !== undefined) {
    if (!Array.isArray(ci.requiredChecks)) {
      errors.push('ci.requiredChecks must be an array of check names');
    } else {
      ci.requiredChecks.forEach((n, i) => {
        if (typeof n !== 'string' || n === '') {
          errors.push('ci.requiredChecks[' + i + '] must be a non-empty string');
        } else if (n !== n.trim()) {
          errors.push('ci.requiredChecks[' + i + '] must not start or end with whitespace (got ' + JSON.stringify(n) + ')');
        }
      });
      value.requiredChecks = ci.requiredChecks.slice();
    }
  }
  if (ci.hasChecks !== undefined) {
    if (typeof ci.hasChecks !== 'boolean') errors.push('ci.hasChecks must be true or false');
    else value.hasChecks = ci.hasChecks;
  }
  if (value.hasChecks === false && value.requiredChecks.length > 0) {
    errors.push('ci.hasChecks is false but ci.requiredChecks lists checks: a repo with no CI has none to require');
  }
  return { value, errors };
}

// Reads <root>/concertino.config.json. A missing file or block is the
// default (which never passes on zero checks); anything unreadable or invalid
// is an error.
function loadCiConfig(root) {
  if (!root) {
    return { error: 'could not resolve the main checkout, so concertino.config.json cannot be read' };
  }
  const file = path.join(root, 'concertino.config.json');
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (e) {
    if (e && e.code === 'ENOENT') return { ci: defaultCi() };
    return { error: 'could not read ' + file + ': ' + (e && e.message) };
  }
  let cfg;
  try {
    cfg = JSON.parse(text);
  } catch (e) {
    return { error: 'could not parse ' + file + ': ' + (e && e.message) };
  }
  if (cfg === null || typeof cfg !== 'object' || Array.isArray(cfg)) {
    return { error: file + ' must hold a JSON object' };
  }
  const r = validateCiConfig(cfg.ci);
  if (r.errors.length) return { error: 'invalid ci block in ' + file + ': ' + r.errors.join('; ') };
  return { ci: r.value };
}

function upper(v) {
  return typeof v === 'string' ? v.toUpperCase() : '';
}

function classify(entry) {
  if (entry === null || typeof entry !== 'object') {
    return { name: 'unnamed check', value: 'UNREADABLE', kind: 'failed' };
  }
  const name = (typeof entry.name === 'string' && entry.name) || (typeof entry.context === 'string' && entry.context) || 'unnamed check';
  // A check run reports `status`, and `conclusion` once it is COMPLETED: a
  // status that is present and not COMPLETED means running, whatever the
  // conclusion says. A commit status reports `state`.
  const status = upper(entry.status);
  const value = status && status !== 'COMPLETED'
    ? status
    : upper(entry.conclusion) || upper(entry.state) || status;
  let kind;
  if (value === 'SUCCESS') kind = 'success';
  else if (value === 'SKIPPED' || value === 'NEUTRAL') kind = 'neutral';
  else if (value === 'CANCELLED') kind = 'cancelled';
  else if (RUNNING.indexOf(value) !== -1) kind = 'running';
  else kind = 'failed';
  return { name, value, kind };
}

function label(c) {
  return c.name + ' (' + (c.value || 'no state reported') + ')';
}

function labels(list) {
  return list.map(label).join(', ');
}

function names(list) {
  return list.map((c) => c.name).join(', ');
}

function fail(message) {
  return { verdict: 'FAIL', message, notes: [] };
}

function unsettled(message, failMessage) {
  return { verdict: 'UNSETTLED', message, failMessage, notes: [] };
}

function short(sha) {
  return sha ? sha.slice(0, 12) : 'unknown';
}

// parsed: the parsed `gh pr view --json statusCheckRollup,headRefOid` output.
// localHead: the worktree's HEAD. ci: a validated ci block.
//
// Returns { verdict, message, notes, failMessage? } with verdict
//   PASS      green, positive evidence
//   FAIL      refuse; `message` says why
//   PENDING   something is running; `message` names it with its state
//   UNSETTLED nothing is running but there is no verdict yet; the caller
//             polls and, past its limit, fails with failMessage(secs)
function judge(parsed, localHead, ci) {
  // null counts as an empty list; a missing key or any other type is a
  // query failure.
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed) ||
      (parsed.statusCheckRollup !== null && !Array.isArray(parsed.statusCheckRollup))) {
    return fail('could not query PR status via gh: the response has no statusCheckRollup list');
  }
  const prHead = typeof parsed.headRefOid === 'string' ? parsed.headRefOid : '';
  if (!localHead || !prHead || localHead !== prHead) {
    return unsettled(
      "the pull request's checks may belong to another commit",
      () => 'local HEAD (' + (localHead || 'unknown') + ") does not match the pull request's head (" +
        (prHead || 'unresolvable') + ') — refusing to judge checks that may belong to another commit'
    );
  }

  const list = (parsed.statusCheckRollup || []).map(classify);
  const by = (k) => list.filter((c) => c.kind === k);
  const failed = by('failed');
  const running = by('running');
  const cancelled = by('cancelled');
  const neutral = by('neutral');
  const success = by('success');

  if (failed.length) {
    let msg = 'CI failed: ' + labels(failed);
    if (cancelled.length) msg += '; cancelled, no result: ' + names(cancelled);
    return fail(msg);
  }
  if (running.length) {
    return { verdict: 'PENDING', message: labels(running), notes: [] };
  }
  if (cancelled.length) {
    return fail('CI incomplete: cancelled before a result: ' + names(cancelled) +
      '; this is not a test failure, re-run the cancelled jobs');
  }

  for (let i = 0; i < ci.requiredChecks.length; i++) {
    const req = ci.requiredChecks[i];
    const entries = list.filter((c) => c.name === req);
    const notOk = entries.filter((c) => c.kind !== 'success');
    if (notOk.length) {
      return fail('required CI check did not succeed: ' + labels(notOk));
    }
  }
  const absent = ci.requiredChecks.filter((req) => !list.some((c) => c.name === req));
  if (absent.length) {
    return unsettled(
      'required check not reported yet: ' + absent.join(', '),
      (secs) => 'required CI check not reported: ' + absent.join(', ') + ' after ' + secs +
        's; check ci.requiredChecks in concertino.config.json'
    );
  }

  if (success.length === 0) {
    if (!ci.hasChecks) {
      return {
        verdict: 'PASS',
        message: '',
        notes: ['no CI was checked: concertino.config.json says this repo has no CI (ci.hasChecks is false)'],
      };
    }
    if (neutral.length === 0) {
      return unsettled(
        'no CI checks registered yet on ' + short(prHead),
        (secs) => 'no CI checks are registered on ' + short(prHead) + ' after ' + secs +
          's (this is not a check failure). ' + NO_CI_HINT
      );
    }
    return unsettled(
      'no check has succeeded yet: ' + labels(neutral),
      (secs) => 'no check succeeded on ' + short(prHead) + ' after ' + secs + 's: ' + labels(neutral) + '. ' + NO_CI_HINT
    );
  }

  const notes = [];
  if (ci.requiredChecks.length === 0) {
    notes.push('only the checks reported on this commit were judged: ci.requiredChecks is not set, ' +
      'so a check that registers later would not be noticed');
  }
  return { verdict: 'PASS', message: '', notes };
}

function readStdin() {
  try {
    return fs.readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

// judge --head <sha> --root <main checkout> --secs <n>   (gh output on stdin)
// Prints one JSON object: { verdict, message, failMessage?, notes }.
function cli(argv) {
  const cmd = argv[0];
  const opt = {};
  for (let i = 1; i < argv.length; i += 2) opt[argv[i]] = argv[i + 1];
  if (cmd !== 'judge') {
    process.stdout.write(JSON.stringify(fail('ci-rollup.cjs: unknown command ' + cmd)) + '\n');
    return;
  }
  const cfg = loadCiConfig(opt['--root'] || '');
  if (cfg.error) {
    process.stdout.write(JSON.stringify(fail(cfg.error)) + '\n');
    return;
  }
  let parsed;
  try {
    parsed = JSON.parse(readStdin());
  } catch {
    process.stdout.write(JSON.stringify(fail('could not query PR status via gh: the response is not JSON')) + '\n');
    return;
  }
  const secs = parseInt(opt['--secs'] || '0', 10) || 0;
  const r = judge(parsed, opt['--head'] || '', cfg.ci);
  const out = { verdict: r.verdict, message: r.message, notes: r.notes };
  if (r.verdict === 'UNSETTLED') out.failMessage = r.failMessage(secs);
  process.stdout.write(JSON.stringify(out) + '\n');
}

if (require.main === module) cli(process.argv.slice(2));

module.exports = { validateCiConfig, loadCiConfig, judge, classify, defaultCi };
