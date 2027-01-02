'use strict';

// CON-44: the local ticket store — `tickets/<ID>.md`, tracked in the repo.
//
// Unlike `.concertino/cache/`, these files are the SOURCE OF TRUTH, not a
// cache of someone else's board: gitignoring them would mean a backlog that
// dies with the checkout, with no remote to re-fetch it from. That is why
// they live at a tracked top-level `tickets/` and not under `.concertino/`,
// whose own gitignore comment declares it "never committed".
//
// The contract this module exists to satisfy: emit exactly the shape
// linear.js's normaliseTicket() emits, so a reader of one ticket need not know
// which provider it came from.

const fs = require('fs');
const path = require('path');
const { looksLikeTicket } = require('../ticket');

const TICKETS_DIR = 'tickets';

// Linear's own `state.type` vocabulary, verbatim. Exported — CON-94's
// test/scripts/ticket-state-vocabulary.test.sh requires this module and reads
// `.STATES` directly, to byte-compare this vocabulary against
// core/scripts/set-ticket-state.sh's own copy, so this is a real testing
// seam, not a dead export.
const STATES = ['backlog', 'unstarted', 'started', 'completed', 'canceled'];

// linear.js's contract: state.type is what code branches on, state.name is what
// a human reads. Linear supplies Backlog/Todo/In Progress/Done/Canceled for the
// latter; this map makes local tickets match.
const STATE_NAMES = {
  backlog: 'Backlog',
  unstarted: 'Todo',
  started: 'In Progress',
  completed: 'Done',
  canceled: 'Canceled',
};

const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

// Deliberately not a YAML parser. This project has zero runtime dependencies
// and is not taking one on for a handful of scalar fields, so the accepted
// grammar is exactly: `key: value` per line, plus one inline-array form
// `labels: [a, b]`. Anything richer is a malformed ticket.
function parseFrontmatter(raw) {
  const m = FRONTMATTER_RE.exec(raw);
  if (!m) return null;

  const fields = {};
  for (const line of m[1].split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const idx = line.indexOf(':');
    if (idx < 1) return null; // a frontmatter line that is not key: value at all
    fields[line.slice(0, idx).trim()] = parseValue(line.slice(idx + 1));
  }
  return { fields, body: raw.slice(m[0].length) };
}

function unquote(s) {
  return s.replace(/^["']|["']$/g, '');
}

function parseValue(v) {
  const s = v.trim();
  if (s.startsWith('[') && s.endsWith(']')) {
    return s.slice(1, -1).split(',').map((x) => unquote(x.trim())).filter(Boolean);
  }
  return unquote(s);
}

// `concertino fleet --tickets` (fleet pane v2): the pane's ticket view reads
// what a state means, it never branches on it, so a state outside STATES is
// shown rather than rejected. Matches a state.type (STATES plus Linear's
// `triage`, which local tickets never get from set-ticket-state.sh but a hand
// edit may carry) or a STATE_NAMES display name, case-insensitively; anything
// else keeps its raw text as the name with type null.
const META_STATE_TYPES = STATES.concat(['triage']);
const META_STATE_NAMES = Object.assign({ triage: 'Triage' }, STATE_NAMES);
function metaState(value) {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw) return { name: null, type: null };
  const lower = raw.toLowerCase();
  let type = META_STATE_TYPES.includes(lower) ? lower : null;
  if (!type) type = META_STATE_TYPES.find((t) => META_STATE_NAMES[t].toLowerCase() === lower) || null;
  return type ? { name: META_STATE_NAMES[type], type } : { name: raw, type: null };
}

// The filename stem is the identifier — it is what `/concertino-deliver`
// takes and what a branch name is built from. A frontmatter `id:` is optional
// and purely for readability when the file is open; if it is present and
// disagrees, the file is malformed rather than silently resolved one way,
// because either resolution produces a ticket that cannot be addressed by
// one of the two ids written down for it. The state is never a reason to
// reject: see metaState. Null when malformed.
function parseTicketLenient(stem, raw, mtimeMs) {
  // Under `linear` the id shape was structurally guaranteed — the provider
  // issued it. Here the id is a filename anyone can type, so the project's
  // canonical pattern (ticket.js's TICKET_RE, the same one assert-phase.sh and
  // friends carry) is enforced at this seam instead.
  if (!looksLikeTicket(stem)) return null;

  const parsed = parseFrontmatter(raw);
  if (!parsed) return null;
  const f = parsed.fields;

  if (f.id && f.id !== stem) return null;

  const title = typeof f.title === 'string' ? f.title.trim() : '';
  if (!title) return null;

  // `0` is a real priority ("None"), so this can never use `||` — the exact
  // trap linear.js's normaliseTicket() documents. Absent is null;
  // present-but-invalid is a malformed file, never a silent null.
  let priority = null;
  if (f.priority !== undefined && f.priority !== '') {
    if (!/^[0-4]$/.test(String(f.priority))) return null;
    priority = Number(f.priority);
  }

  const epic = typeof f.epic === 'string' && f.epic ? f.epic : null;
  const numMatch = /-(\d+)$/.exec(stem);

  return {
    id: stem,
    identifier: stem,
    number: numMatch ? Number(numMatch[1]) : null,
    title,
    description: parsed.body,
    // Local tickets have no URL. Null, not '' — as for a Linear ticket that
    // lacks one.
    url: null,
    state: metaState(f.state),
    // Linear concepts with no local meaning. They normalise to null exactly
    // as they do for a Linear ticket that does not set them.
    estimate: null,
    assignee: null,
    priority,
    labels: Array.isArray(f.labels) ? f.labels : [],
    epicId: epic,
    epicName: epic,
    // The file's own mtime — there is no remote to report an updatedAt.
    updatedAt: typeof mtimeMs === 'number' ? mtimeMs : null,
    // Comments are deferred to a child ticket of CON-44. Empty, never absent.
    comments: [],
    commentCount: 0,
    commentsTruncated: false,
  };
}

// Fleet pane v2: `concertino fleet --tickets` reads one local ticket in full
// for the pane's ticket view. Synchronous (a file read is cheap; no cache);
// throws an Error with a short message for a missing or malformed file.
function readTicket(root, id) {
  // Checked before the read: `id` comes from the command line and is joined
  // into a path.
  if (!looksLikeTicket(id)) throw new Error('local: "' + id + '" is not a ticket id');
  const rel = path.join(TICKETS_DIR, id + '.md');
  let raw;
  let mtimeMs = null;
  try {
    const file = path.join(root || '.', rel);
    raw = fs.readFileSync(file, 'utf8');
    try { mtimeMs = fs.statSync(file).mtimeMs; } catch (e) { /* mtime is optional */ }
  } catch (e) {
    throw new Error('local: ' + rel + ' not found');
  }
  const ticket = parseTicketLenient(id, raw, mtimeMs);
  if (!ticket) throw new Error('local: ' + rel + ' is malformed \u2014 check its frontmatter');
  return ticket;
}

module.exports = {
  STATES,
  STATE_NAMES,
  parseFrontmatter,
  parseTicketLenient,
  metaState,
  readTicket,
};
