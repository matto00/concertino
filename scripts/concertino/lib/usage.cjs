// concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/lib/usage.cjs (the next sync overwrites local edits)
'use strict';

// The body of report-cost.sh (CON-265): records Claude Code token usage from a
// transcript as `run.cost` events. It reads counts, ids, model names and the
// few markers that say which ticket a session is working on. No transcript text
// is ever written to an event, the ledger or an output stream.
//
// Usage: node usage.cjs <main checkout> <emit-event.sh> <pricing table> <dollars: 1 or empty>
// with the hook's JSON payload on stdin.
//
// The transcript format is Claude Code's own and undocumented. Anything that
// cannot be read records nothing, which the metric shows as unknown.

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { canonicalIn } = require('./ticket-id.cjs');

// CON-308: an id read from a transcript, as this project files it.
const filed = (ticket) => canonicalIn(path.resolve(__dirname, '..'), ticket);

const ROLES = ['orchestrator', 'executor', 'evaluator', 'skeptic', 'auditor'];
// The four kinds, in ledger column order: [event field, usage field, price].
const KINDS = [
  ['input_tokens', 'input_tokens', 'inputPerMTok'],
  ['cache_creation_tokens', 'cache_creation_input_tokens', 'cacheCreationPerMTok'],
  ['cache_read_tokens', 'cache_read_input_tokens', 'cacheReadPerMTok'],
  ['output_tokens', 'output_tokens', 'outputPerMTok'],
];
const TICKET = '[A-Za-z#][A-Za-z0-9_-]*[0-9]';
const TICKET_RE = new RegExp('^' + TICKET + '$');
const STRICT_TICKET_RE = /^(#[0-9]+|[A-Za-z][A-Za-z0-9_]*-[0-9]+)$/;
const ASSIGNMENT_RE = new RegExp('TICKET_ID[`*"\']*[ \\t]*[=:][ \\t]*[`*"\']*(' + TICKET + ')(?![A-Za-z0-9_-])');
const SETUP_RE = new RegExp('setup-worktree\\.sh["\']?[ \\t]+["\']?(' + TICKET + ')(?![A-Za-z0-9_-])');
const COMMAND_RE = /<command-name>\/?concertino-(?:deliver|address-failure)<\/command-name>/;
const EMIT_TICKET_RE = new RegExp('emit-event\\.sh["\']?[ \\t]+[^\\n;&|]*?(?<![A-Za-z0-9_])ticket=["\']?(' + TICKET + ')(?![A-Za-z0-9_-])', 'g');
const PATH_RE = /[^\s"'`()<>=,;]*\/[^\s"'`()<>=,;]*/g;
const STACK_INPUT_RE = /(?<![A-Za-z0-9_])STACK[`*"']*[ \t]*[=:]/;
const STACK_ID_RE = /^STACK-[0-9]+$/;

const LOCK_STALE_MS = 30000;
const LOCK_WAIT_MS = 45000;

function textOf(entry) {
  const c = entry.message && entry.message.content;
  if (typeof c === 'string') return c;
  if (!Array.isArray(c)) return '';
  return c.filter((b) => b && b.type === 'text').map((b) => b.text || '').join('\n');
}

function ticketFromAssignment(text) {
  const m = ASSIGNMENT_RE.exec(text);
  return m ? filed(m[1]) : null;
}

// The ticket a Bash call hands to setup-worktree.sh, or null.
function ticketFromSetupCall(entry) {
  const content = entry.message && entry.message.content;
  if (!Array.isArray(content)) return null;
  for (const block of content) {
    if (!block || block.type !== 'tool_use' || block.name !== 'Bash') continue;
    const command = String((block.input && block.input.command) || '');
    const m = SETUP_RE.exec(command);
    if (m) return filed(m[1]);
    if (/setup-worktree\.sh["']?[ \t]+["']?\$\{?TICKET_ID/.test(command)) return ticketFromAssignment(command);
  }
  return null;
}

// null when the entry is not a delivery command; { ticket } when it is, with a
// null ticket when it names none or several (a fleet driver's own session).
function deliveryCommand(entry) {
  if (entry.type !== 'user' || entry.isMeta) return null;
  const text = textOf(entry);
  if (!text.startsWith('<command-') || !COMMAND_RE.test(text)) return null;
  const args = /<command-args>([\s\S]*?)<\/command-args>/.exec(text);
  const tokens = (args ? args[1] : '').split(/[\s,]+/).filter(Boolean);
  let found = tokens.filter((t) => STRICT_TICKET_RE.test(t));
  if (!found.length) found = tokens.filter((t) => TICKET_RE.test(t));
  const distinct = [...new Set(found.map(filed))];
  return { ticket: distinct.length === 1 ? distinct[0] : null };
}

// A prompt a person (or an SDK caller) sent, as opposed to a tool result, an
// injected note, a task notification or a compaction summary.
function isTypedPrompt(entry) {
  if (entry.type !== 'user' || !entry.message) return false;
  if (entry.isMeta || entry.isCompactSummary || entry.isSidechain) return false;
  const c = entry.message.content;
  if (Array.isArray(c) && c.some((b) => b && b.type === 'tool_result')) return false;
  if (entry.origin) return entry.origin.kind === 'human';
  if (entry.promptSource === 'system') return false;
  const text = textOf(entry);
  return !text.startsWith('<') || text.startsWith('<command-');
}

function parseLines(raw) {
  const out = [];
  raw.split('\n').forEach((line, i) => {
    if (!line) return;
    try {
      const entry = JSON.parse(line);
      if (entry && typeof entry === 'object') out.push({ entry, line: i });
    } catch { /* a half-written last line, or not JSON */ }
  });
  return out;
}

// One record per distinct message: the maximum of each count over its lines
// (Claude Code writes one line per content block, each repeating the usage, and
// output_tokens can grow on later lines). `ticketAt` is asked once per line
// with the entry, and the ticket of the message's last line wins.
function countMessages(entries, fileName, ticketAt, skipSidechain) {
  const messages = new Map();
  for (const { entry, line } of entries) {
    if (skipSidechain && entry.isSidechain) continue;
    const ticket = ticketAt(entry);
    const usage = entry.message && entry.message.usage;
    if (entry.type !== 'assistant' || !usage || entry.message.model === '<synthetic>') continue;
    const id = String(entry.message.id || entry.uuid || fileName + ':' + line).replace(/\s/g, '_');
    let m = messages.get(id);
    if (!m) { m = { counts: [0, 0, 0, 0], model: null, ticket: null }; messages.set(id, m); }
    KINDS.forEach(([, key], i) => { m.counts[i] = Math.max(m.counts[i], Number(usage[key]) || 0); });
    if (entry.message.model) m.model = String(entry.message.model);
    m.ticket = ticket;
  }
  return messages;
}

function deliveredTimes(runsDir, ticket) {
  let raw;
  try { raw = fs.readFileSync(path.join(runsDir, ticket, 'events.jsonl'), 'utf8'); } catch { return []; }
  return parseLines(raw).map((l) => l.entry)
    .filter((e) => e.kind === 'run.end' && e.status === 'delivered' && typeof e.t === 'number')
    .map((e) => e.t);
}

// The main session's ticket, line by line: a segment begins at a delivery
// command or a setup-worktree.sh call naming a ticket that has a run directory
// (`hasRun`, so a stray word after the script name cannot take over), and ends
// at the next segment or at the first typed prompt after that ticket's
// delivered run.end.
function segmentTracker(runsDir, hasRun = (ticket) => fs.existsSync(path.join(runsDir, ticket))) {
  let current = null;
  let since = 0;
  const start = (ticket, at) => {
    if (ticket === current) return;
    current = ticket;
    since = at;
  };
  return (entry) => {
    const at = Date.parse(entry.timestamp) || 0;
    const command = deliveryCommand(entry);
    if (command) {
      start(command.ticket, at);
    } else if (current && isTypedPrompt(entry)) {
      if (deliveredTimes(runsDir, current).some((t) => t >= since && (!at || t <= at))) current = null;
    } else if (entry.type === 'assistant') {
      const ticket = ticketFromSetupCall(entry);
      if (ticket && hasRun(ticket)) start(ticket, at);
    }
    return current;
  };
}

// What else a role agent says about its own ticket: `ticket=` on its
// emit-event.sh calls, and the worktree or workflow-state.md paths in its
// prompt and tool calls. Prose mentions do not count, and naming several
// tickets (of those with a run directory) names none. A PR stack's
// orchestrator (CON-323, given the STACK input) names its members too: it takes
// the first stack it named, which a longer transcript cannot change.
function ticketFromOwnEvidence(entries, hasRun) {
  const first = entries.find((l) => l.entry.type === 'user');
  const prompt = first ? textOf(first.entry) : '';
  const named = new Set();
  const scan = (text) => {
    for (const found of text.match(PATH_RE) || []) {
      const file = found.replace(/[.:]+$/, '');
      if (!/worktrees\/|workflow-state\.md$/.test(file)) continue;
      for (const part of file.split('/')) if (TICKET_RE.test(part)) named.add(part);
    }
  };
  scan(prompt);
  for (const { entry } of entries) {
    const content = entry.type === 'assistant' && entry.message && entry.message.content;
    for (const block of Array.isArray(content) ? content : []) {
      if (!block || block.type !== 'tool_use' || !block.input) continue;
      const command = String(block.input.command || '').replace(/\\\n/g, ' ');
      for (const m of command.matchAll(EMIT_TICKET_RE)) named.add(m[1]);
      scan(command);
      scan(String(block.input.file_path || ''));
    }
  }
  const tickets = [...new Set([...named].map(filed))].filter(hasRun);
  const stack = STACK_INPUT_RE.test(prompt) && tickets.find((t) => STACK_ID_RE.test(t));
  if (stack) return stack;
  return tickets.length === 1 ? tickets[0] : null;
}

function subagentTicket(entries, agentType, hasRun) {
  const first = entries.find((l) => l.entry.type === 'user');
  const assigned = first ? ticketFromAssignment(textOf(first.entry)) : null;
  if (assigned) return assigned;
  if (agentType === 'concertino-orchestrator') {
    for (const { entry } of entries) {
      const ticket = entry.type === 'assistant' ? ticketFromSetupCall(entry) : null;
      if (ticket) return ticket;
    }
  }
  // Concertino's own agents only, not a helper met on the way up a chain.
  const ours = String(agentType).startsWith('concertino-') && roleOf(agentType);
  return ours ? ticketFromOwnEvidence(entries, hasRun) : null;
}

// A role agent whose usage went into no ticket leaves ids, counts and times
// here, so that the metric cannot call a ticket it ran during complete.
function trace(root, meta, entries, messages) {
  if (!messages.size) return;
  const times = entries.map((l) => Date.parse(l.entry.timestamp)).filter(Number.isFinite);
  const line = { agent_id: meta.agentId, role: meta.role };
  KINDS.forEach(([field], i) => { line[field] = [...messages.values()].reduce((sum, m) => sum + m.counts[i], 0); });
  line.first = times.length ? Math.min(...times) : Date.now();
  line.last = times.length ? Math.max(...times) : Date.now();
  fs.appendFileSync(path.join(root, '.concertino', 'usage-unattributed.jsonl'), JSON.stringify(line) + '\n');
}

// The role an agent type names, or null for a helper (any other agent).
function roleOf(agentType) {
  const stripped = String(agentType || '').replace(/^concertino-/, '');
  return ROLES.includes(stripped) ? stripped : null;
}

// How a sub-agent's last turn ended (CON-361): `error`, `finished` (it ended
// with output, which says nothing about the task) or `empty`. Reads what follows
// the last prompt; a resume's prompt is an `isMeta` entry with an `origin`.
function outcomeOf(entries, lastMessage) {
  let turn = [];
  for (const { entry } of entries) {
    const c = entry.message && entry.message.content;
    const toolResult = Array.isArray(c) && c.some((b) => b && b.type === 'tool_result');
    const text = textOf(entry);
    const prompt = entry.type === 'user' && !toolResult && !entry.isCompactSummary
      && (!entry.isMeta || !!entry.origin)
      && !text.startsWith('<system-reminder') && !text.startsWith('[Request interrupted');
    if (prompt) turn = [];
    else turn.push(entry);
  }
  const said = turn.filter((e) => e.type === 'assistant' && e.message);
  const last = said[said.length - 1];
  if (last && last.isApiErrorMessage) return 'error';
  const after = turn.slice(turn.lastIndexOf(last) + 1);
  if (after.some((e) => e.type === 'user' && textOf(e).startsWith('[Request interrupted'))) return 'error';
  const blocks = (e) => (Array.isArray(e.message.content) ? e.message.content : []);
  if (said.some((e) => blocks(e).some((b) => b && b.type === 'tool_use' && b.name === 'SubagentHandback'))) return 'finished';
  // One message is written as one line per content block, sharing its id.
  const wrote = last && said.some((e) => (e === last || (last.message.id && e.message.id === last.message.id)) && textOf(e).trim());
  return wrote || String(lastMessage || '').trim() ? 'finished' : 'empty';
}

// What emit-event.sh needs from this process to write `agent.return`, by name:
// the tools on the path, git's home, and the two values it stamps on an event.
const RETURN_PASSTHROUGH = ['PATH', 'HOME', 'CONCERTINO_PROJECT', 'CLAUDE_CODE_SESSION_ID'];

// `agent.return`, for a concertino role agent only.
function recordReturn({ root, emit, ticket, role, agentId, outcome }) {
  const env = {};
  for (const name of RETURN_PASSTHROUGH) {
    if (process.env[name] !== undefined) env[name] = process.env[name];
  }
  try {
    execFileSync(emit, ['agent.return', 'ticket=' + ticket, 'role=script', 'agent=' + role,
      'agent_id=' + agentId, 'outcome=' + outcome], { cwd: root, env, stdio: 'ignore', timeout: 20000 });
  } catch { /* telemetry never fails a session */ }
}

function readEntries(file) {
  try { return parseLines(fs.readFileSync(file, 'utf8')); } catch { return []; }
}

// Claude Code writes `agent-<id>.meta.json` beside each sub-agent transcript.
function readMeta(transcript) {
  try {
    const meta = JSON.parse(fs.readFileSync(transcript.replace(/\.jsonl$/, '.meta.json'), 'utf8'));
    return meta && typeof meta === 'object' ? meta : null;
  } catch { return null; }
}

// The ticket the main session was working on when it made this tool call.
function ticketAtCall(mainTranscript, toolUseId, runsDir, hasRun) {
  let raw;
  try { raw = fs.readFileSync(mainTranscript, 'utf8'); } catch { return null; }
  if (!/setup-worktree\.sh|concertino-/.test(raw)) return null;
  const ticketAt = segmentTracker(runsDir, hasRun);
  for (const { entry } of parseLines(raw)) {
    if (entry.isSidechain) continue;
    const ticket = ticketAt(entry);
    const content = entry.message && entry.message.content;
    if (Array.isArray(content) && content.some((b) => b && b.type === 'tool_use' && b.id === toolUseId)) return ticket;
  }
  return null;
}

// Who spawned a helper: the nearest role above it (the main session counts as
// the orchestrator) and the ticket found on the way up. `parentAgentId` leads
// from sub-agent to sub-agent; the one without it was spawned by the main
// session, which names its ticket by the segment holding that tool call.
function spawnerOf(transcript, mainTranscript, runsDir, hasRun = (ticket) => fs.existsSync(path.join(runsDir, ticket))) {
  const found = { role: null, ticket: null };
  const seen = new Set();
  let meta = readMeta(transcript);
  while (meta && meta.parentAgentId) {
    const id = String(meta.parentAgentId);
    if (!/^[A-Za-z0-9_-]+$/.test(id) || seen.has(id)) return found;
    seen.add(id);
    const file = path.join(path.dirname(transcript), 'agent-' + id + '.jsonl');
    meta = readMeta(file);
    if (!meta) return found;
    found.role = found.role || roleOf(meta.agentType);
    found.ticket = found.ticket || subagentTicket(readEntries(file), meta.agentType, hasRun);
    if (found.role && found.ticket) return found;
  }
  if (!meta || meta.spawnDepth > 1) return found;
  found.role = found.role || 'orchestrator';
  if (!found.ticket && meta.toolUseId) found.ticket = ticketAtCall(mainTranscript, meta.toolUseId, runsDir, hasRun);
  return found;
}

function sleep(ms) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }

// A `mkdir` lock per ticket, so two hooks cannot count the same message. A
// holder that died leaves the directory behind; it is taken over once stale.
function withLock(lockDir, fn) {
  const deadline = Date.now() + LOCK_WAIT_MS;
  for (;;) {
    try {
      fs.mkdirSync(lockDir);
      break;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      try {
        if (Date.now() - fs.statSync(lockDir).mtimeMs > LOCK_STALE_MS) { fs.rmdirSync(lockDir); continue; }
      } catch { continue; /* released between the two calls */ }
      if (Date.now() > deadline) return;
      sleep(50);
    }
  }
  try {
    fn();
  } finally {
    try { fs.rmdirSync(lockDir); } catch { /* taken over as stale */ }
  }
}

// What the ledger already holds: id -> the sum of its lines.
function readLedger(file) {
  const seen = new Map();
  let raw = '';
  try { raw = fs.readFileSync(file, 'utf8'); } catch { return seen; }
  for (const line of raw.split('\n')) {
    const [id, ...counts] = line.split('\t');
    if (!id || counts.length !== KINDS.length) continue;
    const sum = seen.get(id) || [0, 0, 0, 0];
    seen.set(id, sum.map((n, i) => n + (Number(counts[i]) || 0)));
  }
  return seen;
}

function costUsd(table, model, counts) {
  const rates = model && table && table[model];
  if (!rates || typeof rates !== 'object') return null;
  return KINDS.reduce((sum, [, , price], i) => sum + (counts[i] / 1e6) * (rates[price] || 0), 0);
}

// Emits one event per model with something new, then records those messages.
function record({ runsDir, ticket, messages, meta, emit, root, prices }) {
  const runDir = path.join(runsDir, ticket);
  const ledger = path.join(runDir, '.usage-seen');
  const lock = path.join(runDir, '.usage-lock');
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
  withLock(lock, () => {
    const seen = readLedger(ledger);
    const byModel = new Map();
    for (const [id, m] of messages) {
      const before = seen.get(id) || [0, 0, 0, 0];
      const delta = m.counts.map((n, i) => Math.max(0, n - before[i]));
      if (!delta.some((n) => n > 0)) continue;
      const group = byModel.get(m.model) || { counts: [0, 0, 0, 0], lines: [] };
      group.counts = group.counts.map((n, i) => n + delta[i]);
      group.lines.push([id, ...delta].join('\t') + '\n');
      byModel.set(m.model, group);
    }
    for (const [model, group] of byModel) {
      const args = ['run.cost', 'ticket=' + ticket, 'role=' + meta.role,
        ...KINDS.map(([field], i) => field + '=' + group.counts[i]),
        'agent_id=' + meta.agentId, 'scope=' + meta.scope, 'usage_v=2'];
      if (model) args.push('model=' + model);
      if (meta.agentType) args.push('agent_type=' + meta.agentType);
      if (meta.spawnedBy) args.push('spawned_by=' + meta.spawnedBy);
      const usd = prices ? costUsd(prices, model, group.counts) : null;
      // Fixed-point, so a tiny figure is not written in exponent notation.
      if (usd != null) args.push('cost_usd=' + usd.toFixed(6));
      try {
        // A slow holder must not look stale: each emit may take up to 20 s.
        fs.utimesSync(lock, new Date(), new Date());
        execFileSync(emit, args, { cwd: root, env, stdio: 'ignore', timeout: 20000 });
      } catch {
        continue; // not in the log: leave it uncounted for the next firing
      }
      fs.appendFileSync(ledger, group.lines.join(''));
    }
  });
}

function run(payload, [root, emit, pricingPath, dollars]) {
  const isSubagent = payload.hook_event_name === 'SubagentStop';
  const transcript = isSubagent ? payload.agent_transcript_path : payload.transcript_path;
  if (!transcript) return;
  const raw = fs.readFileSync(transcript, 'utf8');
  const envTicket = process.env.CONCERTINO_TICKET ? filed(process.env.CONCERTINO_TICKET) : null;
  // Stop fires on every turn of every session: leave before parsing when
  // nothing in the file could name a ticket. (A helper sub-agent's ticket may
  // be in its spawner's transcript, so sub-agents are always looked at.)
  if (!isSubagent && !envTicket && !/TICKET_ID|setup-worktree\.sh|concertino-/.test(raw)) return;

  const runsDir = path.join(root, '.concertino', 'runs');
  const entries = parseLines(raw);
  const agentType = payload.agent_type ? String(payload.agent_type) : null;
  const meta = { role: 'orchestrator', agentType: null, scope: isSubagent ? 'agent' : 'session' };
  meta.agentId = String((isSubagent ? payload.agent_id : payload.session_id) || path.basename(transcript, '.jsonl'));

  // The pattern also keeps a ticket from walking out of the runs directory.
  const hasRun = (ticket) => TICKET_RE.test(ticket) && fs.existsSync(path.join(runsDir, ticket));
  let ticketAt;
  let lost = false;
  if (isSubagent) {
    const role = roleOf(agentType);
    let ticket = envTicket || subagentTicket(entries, agentType, hasRun);
    if (role) {
      meta.role = role;
    } else {
      // A helper counts under whoever spawned it, and takes that ticket when
      // it names none itself.
      meta.role = 'script';
      meta.agentType = agentType;
      const main = payload.transcript_path || path.dirname(path.dirname(transcript)) + '.jsonl';
      const spawner = spawnerOf(transcript, main, runsDir);
      meta.spawnedBy = spawner.role;
      ticket = ticket || spawner.ticket;
    }
    // Concertino's own agents only; a helper's loss shows through its spawner.
    lost = !!role && agentType.startsWith('concertino-') && !(ticket && hasRun(ticket));
    ticketAt = () => ticket;
    if (role && agentType.startsWith('concertino-') && ticket && hasRun(ticket)) {
      recordReturn({ root, emit, ticket, role, agentId: meta.agentId, outcome: outcomeOf(entries, payload.last_assistant_message) });
    }
  } else {
    ticketAt = envTicket ? () => envTicket : segmentTracker(runsDir);
  }

  const byTicket = new Map();
  const counted = countMessages(entries, path.basename(transcript), ticketAt, !isSubagent);
  if (lost) trace(root, meta, entries, counted);
  for (const [id, m] of counted) {
    if (!m.ticket) continue;
    if (!byTicket.has(m.ticket)) byTicket.set(m.ticket, new Map());
    byTicket.get(m.ticket).set(id, m);
  }

  let prices = null;
  if (dollars === '1') {
    try { prices = JSON.parse(fs.readFileSync(pricingPath, 'utf8')); } catch { /* tokens only */ }
  }
  for (const [ticket, messages] of byTicket) {
    if (!hasRun(ticket)) continue;
    try {
      record({ runsDir, ticket, messages, meta, emit, root, prices });
    } catch { /* telemetry never fails a session */ }
  }
}

if (require.main === module) {
  try {
    run(JSON.parse(fs.readFileSync(0, 'utf8')), process.argv.slice(2));
  } catch { /* telemetry never fails a session */ }
  process.exit(0);
}

module.exports = { deliveryCommand, isTypedPrompt, ticketFromAssignment, ticketFromSetupCall, countMessages, spawnerOf, subagentTicket, ticketFromOwnEvidence, outcomeOf };
