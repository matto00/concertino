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

// CON-323: `agentMerge.stackLowerChecks`, the checks a lower PR of a stack
// needs. It sits in `agentMerge` because older rendered scripts refuse unknown
// keys in `ci` and ignore them there. Set, it must leave at least one name of
// ci.requiredChecks out, or a light result could not be told from a full one.
function validateStackLowerChecks(lower, requiredChecks) {
  if (lower === undefined) return [];
  if (!Array.isArray(lower) || lower.some((n) => typeof n !== 'string' || n === '' || n !== n.trim())) {
    return ['agentMerge.stackLowerChecks must be an array of check names'];
  }
  if (!(requiredChecks || []).some((n) => lower.indexOf(n) === -1)) {
    return ['agentMerge.stackLowerChecks is set, so ci.requiredChecks must name at least one check that is ' +
      'not in it: otherwise a light result on a lower PR cannot be told from a full one'];
  }
  return [];
}

// { lower: [...] | null } or { error }. Call after loadCiConfig succeeded.
function loadStackLowerChecks(root, ci) {
  const file = path.join(root, 'concertino.config.json');
  let cfg = {};
  try {
    cfg = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    if (!e || e.code !== 'ENOENT') return { error: 'could not read ' + file + ': ' + (e && e.message) };
  }
  const am = cfg && cfg.agentMerge;
  const lower = am ? am.stackLowerChecks : undefined;
  const errors = validateStackLowerChecks(lower, ci.requiredChecks);
  if (errors.length) return { error: 'invalid config in ' + file + ': ' + errors.join('; ') };
  return { lower: lower === undefined ? null : lower.slice() };
}

// CON-323, stack PRs only: leave out what a newer workflow run replaced.
// A run is superseded when a run with a higher id exists for the same workflow,
// head and event (linking a stack starts new runs on an unchanged head) AND
// that newer run really ran a check: at least one entry that is not skipped or
// neutral. From a superseded run, successful and neutral entries are left out,
// so an older success never covers a newer light run.
//
// CON-358: its failed, cancelled and running entries are left out only when the
// same check ran again: a newer run of that workflow, head and event has at
// least as many entries of that name as the older run has, none of them skipped
// or neutral. An entry without a name is never left out, and nor is one of a run
// with more than one attempt (it may have run after the newer run).
//
// A run that is still not completed is added as a running check of its own.
//
// CON-366: a run has its own end too, which its checks may not show. A completed
// run whose conclusion is not success, skipped or neutral is added as a check,
// unless one of its kept checks already is failed, cancelled or running. A newer
// run of that workflow, head and event clears the end of a one-attempt run that
// was cancelled, or that ended failure or timed_out and had a check that ran:
// it must be completed as success, have a successful check, and have run again
// (as above) every check that ran in the older run; a check without a name that
// ran cannot be matched. While a newer run is not completed, such an end is
// judged later. No other end is cleared.
//
// Entries of no listed run all count.
//
// answer: GitHub's `actions/runs?head_sha=` answer. Returns { entries } or
// { error }.
function dropSuperseded(entries, answer, head) {
  const bad = (what) => ({ error: 'could not read the workflow runs of ' + short(head) + ': ' + what });
  if (!answer || !Array.isArray(answer.workflow_runs) || typeof answer.total_count !== 'number') {
    return bad('the response has no total_count and workflow_runs list');
  }
  if (answer.total_count > answer.workflow_runs.length) {
    return bad(answer.total_count + ' runs, and only ' + answer.workflow_runs.length + ' were listed');
  }
  const keys = {};
  const once = {}; // run id -> the run had one attempt
  for (const r of answer.workflow_runs) {
    if (!r || typeof r.id !== 'number' || typeof r.workflow_id !== 'number' || typeof r.event !== 'string' ||
        typeof r.status !== 'string' || typeof r.run_attempt !== 'number' || r.head_sha !== head) {
      return bad('a run lacks id, workflow_id, event, status, run_attempt or this head_sha');
    }
    keys[r.id] = r.workflow_id + ' ' + r.event;
    once[r.id] = r.run_attempt === 1;
  }
  const runOf = (e) => {
    const m = /\/actions\/runs\/(\d+)(?:[/?]|$)/.exec((e && e.detailsUrl) || '');
    return m ? Number(m[1]) : null;
  };
  const nameOf = (e) => (e && typeof e.name === 'string' && e.name ? e.name : null);
  // the newest run of each key that really ran a check
  const ran = {};
  // only a check that really ran shows how a run went
  const seen = {};
  const succeeded = {}; // run id -> it has a successful check
  const unnamedRan = {}; // run id -> a check without a name ran
  // run id -> check name -> how many entries, whether all ran and whether any did
  const named = new Map();
  entries.forEach((e) => {
    const id = runOf(e);
    if (id === null || keys[id] === undefined) return;
    const kind = classify(e).kind;
    const didRun = kind !== 'neutral';
    if (didRun) {
      seen[id] = true;
      if (!ran[keys[id]] || id > ran[keys[id]]) ran[keys[id]] = id;
    }
    if (kind === 'success') succeeded[id] = true;
    const name = nameOf(e);
    if (name === null) {
      if (didRun) unnamedRan[id] = true;
      return;
    }
    if (!named.has(id)) named.set(id, new Map());
    const n = named.get(id).get(name) || { count: 0, allRan: true, anyRan: false };
    named.get(id).set(name, { count: n.count + 1, allRan: n.allRan && didRun, anyRan: n.anyRan || didRun });
  });
  const superseded = (id) => ran[keys[id]] !== undefined && id < ran[keys[id]];
  // did run `other` run the check `name` of run `id` again?
  const ranAgainIn = (other, id, name) => {
    const n = named.has(other) ? named.get(other).get(name) : undefined;
    return other > id && keys[other] === keys[id] && !!n && n.allRan && n.count >= named.get(id).get(name).count;
  };
  const ranAgain = (id, name) => Array.from(named.keys()).some((other) => ranAgainIn(other, id, name));
  const kept = entries.filter((e) => {
    const id = runOf(e);
    if (id === null || keys[id] === undefined || !superseded(id)) return true;
    const kind = classify(e).kind;
    if (kind === 'success' || kind === 'neutral') return false;
    const name = nameOf(e);
    return !once[id] || name === null || !ranAgain(id, name);
  });
  const shown = {}; // run id -> a kept check of it already stands in the way
  kept.forEach((e) => {
    const id = runOf(e);
    if (id === null) return;
    const kind = classify(e).kind;
    if (kind !== 'success' && kind !== 'neutral') shown[id] = true;
  });
  const newerThan = (r) => answer.workflow_runs.filter((o) => o.id > r.id && keys[o.id] === keys[r.id]);
  const redoneBy = (r, o) => upper(o.status) === 'COMPLETED' && upper(o.conclusion) === 'SUCCESS' && !!succeeded[o.id] &&
    !unnamedRan[r.id] && Array.from(named.get(r.id) || []).every(([name, n]) => !n.anyRan || ranAgainIn(o.id, r.id, name));
  answer.workflow_runs.forEach((r) => {
    const name = 'workflow ' + (r.name || r.workflow_id);
    if (upper(r.status) !== 'COMPLETED') {
      // never let an odd status word be read as a result
      kept.push({ name, status: RUNNING.indexOf(upper(r.status)) !== -1 ? r.status : 'IN_PROGRESS' });
      return;
    }
    const conclusion = upper(r.conclusion);
    if (['SUCCESS', 'SKIPPED', 'NEUTRAL'].indexOf(conclusion) !== -1 || shown[r.id]) return;
    const clearable = once[r.id] && (conclusion === 'CANCELLED' ||
      (!!seen[r.id] && (conclusion === 'FAILURE' || conclusion === 'TIMED_OUT')));
    if (clearable && newerThan(r).some((o) => upper(o.status) !== 'COMPLETED' || redoneBy(r, o))) return;
    kept.push({ name, status: 'COMPLETED', conclusion: RUNNING.indexOf(conclusion) === -1 ? r.conclusion : 'UNREADABLE' });
  });
  return { entries: kept };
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
//
// opts.runs (CON-323, stack PRs only): the workflow runs of the head. It turns
// on the superseded-run rule, and a required check that is only SKIPPED is then
// "not reported yet" (a stack PR that is not linked yet skips its jobs).
function judge(parsed, localHead, ci, opts) {
  const stack = !!(opts && opts.runs !== undefined);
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

  let entries = parsed.statusCheckRollup || [];
  if (stack) {
    const r = dropSuperseded(entries, opts.runs, prHead);
    if (r.error) return fail(r.error);
    entries = r.entries;
  }
  const list = entries.map(classify);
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

  const onlySkipped = [];
  for (let i = 0; i < ci.requiredChecks.length; i++) {
    const req = ci.requiredChecks[i];
    const found = list.filter((c) => c.name === req);
    const notOk = found.filter((c) => c.kind !== 'success');
    if (notOk.length) {
      if (stack && notOk.length === found.length && found.every((c) => c.kind === 'neutral')) {
        onlySkipped.push(req);
        continue;
      }
      return fail('required CI check did not succeed: ' + labels(notOk));
    }
  }
  const absent = ci.requiredChecks.filter((req) => onlySkipped.indexOf(req) !== -1 || !list.some((c) => c.name === req));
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
// For a stack PR (CON-323): --runs <file with the workflow runs of the head>,
// and --list top|lower (lower needs agentMerge.stackLowerChecks when set).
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
  let ci = cfg.ci;
  let opts;
  if (opt['--runs'] !== undefined) {
    const stackCfg = loadStackLowerChecks(opt['--root'], cfg.ci);
    if (stackCfg.error) {
      process.stdout.write(JSON.stringify(fail(stackCfg.error)) + '\n');
      return;
    }
    if (opt['--list'] === 'lower' && stackCfg.lower !== null) {
      ci = { requiredChecks: stackCfg.lower, hasChecks: cfg.ci.hasChecks };
    }
    let runs = null;
    try {
      runs = JSON.parse(fs.readFileSync(opt['--runs'], 'utf8'));
    } catch {
      runs = null;
    }
    opts = { runs };
  }
  const r = judge(parsed, opt['--head'] || '', ci, opts);
  const out = { verdict: r.verdict, message: r.message, notes: r.notes };
  if (r.verdict === 'UNSETTLED') out.failMessage = r.failMessage(secs);
  process.stdout.write(JSON.stringify(out) + '\n');
}

if (require.main === module) cli(process.argv.slice(2));

module.exports = { validateCiConfig, loadCiConfig, judge, classify, defaultCi, validateStackLowerChecks, loadStackLowerChecks, dropSuperseded };
