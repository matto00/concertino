'use strict';

// CON-265: `concertino report tokens [--json]` — tokens per merged ticket, by
// role and speed preset, from the local event logs. Read only.

const store = require('../ui/store');
const { computeTokenMetrics, formatKinds } = require('../token-metrics');
const { readUsageTraces } = require('../usage-traces');
const { resolveOut, bold, dim } = require('./shared');

const NOTE = 'in = fresh input, cache-write and cache-read = prompt cache, out = output. The kinds are never summed.';

function readTokenMetrics(root) {
  const runs = [...store.readAll(root)].map(([ticket, parsed]) => ({ ticket, events: parsed.events }));
  return computeTokenMetrics(runs, readUsageTraces(root));
}

function renderTokens(m) {
  const lines = [bold('concertino report tokens'), '', dim(NOTE), ''];
  lines.push('merged tickets: ' + m.merged + ' (' + m.complete + ' complete, ' + m.unknown + ' unknown and left out)');
  const lost = m.unattributed;
  lines.push('unattributed role agents: ' + lost.agents +
    (lost.tickets.length ? ' (tickets unknown because one ran during them: ' + lost.tickets.join(', ') + ')' : ''));
  const { runs, tokens } = m.stacks;
  if (runs.length) {
    lines.push('stack runs (not tickets, in no ticket figure): ' + runs.map((r) => r.ticket).join(', ') + ': ' +
      (tokens ? formatKinds(tokens) : 'no usage records'));
  }
  if (!m.average) {
    lines.push('tokens per merged ticket: unknown (no merged ticket has complete records)');
  } else {
    lines.push('tokens per merged ticket: ' + formatKinds(m.average));
    lines.push('', bold('by role'));
    for (const [role, kinds] of Object.entries(m.byRole)) {
      lines.push('  ' + role + ': ' + formatKinds(kinds));
      for (const [model, k] of Object.entries(m.byRoleModel[role])) lines.push(dim('    ' + model + ': ' + formatKinds(k)));
    }
  }
  if (m.merged) {
    lines.push('', bold('by speed'));
    for (const [speed, s] of Object.entries(m.bySpeed)) {
      lines.push('  ' + speed + ' (' + s.complete + ' complete, ' + s.unknown + ' unknown): ' + (s.average ? formatKinds(s.average) : 'unknown'));
    }
  }
  const unknown = m.tickets.filter((t) => t.status === 'unknown');
  if (unknown.length) {
    lines.push('', bold('unknown tickets'));
    for (const t of unknown) lines.push('  ' + t.ticket + ': ' + t.reasons.join('; '));
  }
  return lines.join('\n');
}

function runTokens(args) {
  const model = readTokenMetrics(resolveOut(args));
  console.log(args.json ? JSON.stringify(model, null, 2) : renderTokens(model));
}

module.exports = { runTokens, renderTokens, readTokenMetrics };
