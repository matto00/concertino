'use strict';

// The launch pipeline: everything between "start ticket X" and the actual
// tmux spawn lives behind this one seam. Every spawn site in the dashboard —
// the queue tick, force-start, the `n` prompt, draft-then-launch and restart
// — routes through a launcher instance.
//
// The tests' require-cache fakes flow through here naturally: the `session`
// object is created by watch.js (from whichever ./session module is in the
// require cache when watch.js is loaded) and passed in, never re-required.

const path = require('path');
const { execFileSync } = require('child_process');
const cache = require('./cache');
const harnessCmd = require('./harness');
const { submitTicket } = require('./prompt');

// Resolves the speed -> budgets/models/flags preview via resolve-speed.sh,
// synchronously, following the exact one-time, plan-creation-time
// child-process precedent `commitSha` set in watch.js's `open-launchplan`
// handler (same `stdio: ['ignore','pipe','ignore']` discipline — never leak
// the child's stderr onto a screen that is otherwise pure). Returns the parsed
// JSON, or `null` on ANY error (missing script, bad tier, a project predating
// this feature) — never thrown up to the human as a crash; `launchplan.js`
// renders `null` as "models unknown".
function resolveModelsForPlan(rootDir, speed) {
  try {
    const script = path.join(rootDir, 'scripts', 'concertino', 'resolve-speed.sh');
    const out = execFileSync(script, [speed || 'default'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return JSON.parse(out);
  } catch (e) { return null; }
}

// One launcher per dashboard process, built once in watch() alongside the
// session. `launchCommand` is the resolved process-wide default ("what `n`
// runs"): config wins; otherwise the built-in Claude Code command.
function createLauncher({ root, session, cfg }) {
  const dashCfg = cfg || {};
  const launchCommand = dashCfg.launchCommand || harnessCmd.LAUNCH_TEMPLATE;

  // A custom dashboard.launchCommand pins the command outright. Otherwise the
  // session is named after the ticket it is delivering; the ticket cache is
  // read fresh per spawn (a spawn is far rarer than a frame). A ticket missing
  // from the cache still gets its id, which beats an auto-generated name.
  function specFor(ticketId, baseCommand) {
    if (dashCfg.launchCommand) return { command: baseCommand, env: null };
    const t = (cache.read(root).tickets || []).find((x) => x.identifier === ticketId);
    const command = harnessCmd.withSessionName(
      baseCommand, harnessCmd.sessionNameFor(ticketId, t && t.title));
    return { command, env: null };
  }

  function commandFor(ticketId, baseCommand) {
    return specFor(ticketId, baseCommand).command;
  }

  // The one spawn entry point. `ticketInput` may be a bare id or the `n`
  // prompt's full typed value (id plus a trailing agent-merge/speed token
  // submitTicket itself parses) — specFor() always gets the BARE id; an
  // unparseable value degrades to the base command and is then rejected by
  // submitTicket exactly as before. `baseCommand` defaults to the
  // process-wide launch command.
  function launch(ticketInput, baseCommand) {
    const typedId = String(ticketInput || '').trim().split(/\s+/)[0];
    const spec = specFor(typedId, baseCommand || launchCommand);
    return submitTicket(ticketInput, spec.command, session, spec.env);
  }

  // CON-69: spawns a queue record's pre-baked per-row spec verbatim — the
  // launch plan's confirm already resolved the speed for this ticket.
  function launchSpec(ticketInput, spec) {
    return submitTicket(ticketInput, spec.command, session, spec.env || null);
  }

  return { launchCommand, commandFor, specFor, launch, launchSpec };
}

module.exports = { createLauncher, resolveModelsForPlan };
