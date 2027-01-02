'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const local = require('../lib/ui/tickets/local');
const { mkTmpDir } = require('./support/tmp');

function tmpRoot() {
  return mkTmpDir('concertino-local-');
}

function seed(root, files) {
  const dir = path.join(root, 'tickets');
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, body] of Object.entries(files)) {
    fs.writeFileSync(path.join(dir, name), body);
  }
  return root;
}

const GOOD = `---
id: CON-12
title: Launch pad refuses non-linear providers
state: unstarted
priority: 2
epic: local-tickets
labels: [harness:codex, ui]
---

## Description

The gate is hard-wired.
`;

const parse = local.parseTicketLenient;

// --- parsing ---------------------------------------------------------------

test('a well-formed ticket normalises to linear.js\'s ticket shape', () => {
  const t = parse('CON-12', GOOD, 1700000000000);
  assert.equal(t.identifier, 'CON-12');
  assert.equal(t.id, 'CON-12');
  assert.equal(t.number, 12);
  assert.equal(t.title, 'Launch pad refuses non-linear providers');
  assert.equal(t.state.type, 'unstarted');
  assert.equal(t.state.name, 'Todo');
  assert.equal(t.priority, 2);
  assert.equal(t.epicId, 'local-tickets');
  assert.equal(t.epicName, 'local-tickets');
  assert.deepEqual(t.labels, ['harness:codex', 'ui']);
  assert.equal(t.updatedAt, 1700000000000);
  assert.match(t.description, /The gate is hard-wired\./);
  assert.doesNotMatch(t.description, /^---/);
});

test('local tickets carry no url, comments, estimate or assignee', () => {
  const t = parse('CON-12', GOOD, null);
  assert.equal(t.url, null);
  assert.equal(t.estimate, null);
  assert.equal(t.assignee, null);
  assert.deepEqual(t.comments, []);
  assert.equal(t.commentCount, 0);
  assert.equal(t.commentsTruncated, false);
});

test('priority 0 survives as 0, not null — 0 is a real "None"', () => {
  assert.equal(parse('CON-1', '---\ntitle: T\nstate: backlog\npriority: 0\n---\n\nbody\n', null).priority, 0);
});

test('an absent priority is null, not 0', () => {
  assert.equal(parse('CON-1', '---\ntitle: T\nstate: backlog\n---\n\nbody\n', null).priority, null);
});

test('an absent epic leaves epicId null', () => {
  const t = parse('CON-1', '---\ntitle: T\nstate: backlog\n---\n\nbody\n', null);
  assert.equal(t.epicId, null);
  assert.equal(t.epicName, null);
});

// CON-93 item 2: state.name must read as the human label linear.js's own
// contract (state.type = what code branches on, state.name = what a human
// reads) promises, not the raw lowercase machine value.
test('state.name is a human-readable label for all five states, while state.type stays raw', () => {
  const expected = {
    backlog: 'Backlog',
    unstarted: 'Todo',
    started: 'In Progress',
    completed: 'Done',
    canceled: 'Canceled',
  };
  for (const [s, name] of Object.entries(expected)) {
    const t = parse('CON-1', `---\ntitle: T\nstate: ${s}\n---\n\nb\n`, null);
    assert.equal(t.state.type, s, s);
    assert.equal(t.state.name, name, s);
  }
});

// --- malformed files -------------------------------------------------------

test('no frontmatter is malformed', () => {
  assert.equal(parse('CON-1', '# just a heading\n', null), null);
});

test('a missing title is malformed', () => {
  assert.equal(parse('CON-1', '---\nstate: backlog\n---\n\nb\n', null), null);
});

test('an unknown state is shown as written, not rejected', () => {
  assert.deepEqual(parse('CON-1', '---\ntitle: T\nstate: in-review\n---\n\nb\n', null).state,
    { name: 'in-review', type: null });
});

test('an id that disagrees with the filename is malformed', () => {
  assert.equal(parse('CON-1', '---\nid: CON-99\ntitle: T\nstate: backlog\n---\n\nb\n', null), null);
});

test('an out-of-range priority is malformed', () => {
  assert.equal(parse('CON-1', '---\ntitle: T\nstate: backlog\npriority: 9\n---\n\nb\n', null), null);
});

test('an omitted id is fine — the filename is authoritative', () => {
  assert.equal(parse('CON-7', '---\ntitle: T\nstate: backlog\n---\n\nb\n', null).identifier, 'CON-7');
});

// --- the canonical ticket-id shape (CON-44) --------------------------------
// Under `linear` the id shape was structurally guaranteed — the provider
// issued it. Here the id is a filename anyone can type, so ticket.js's
// TICKET_RE is enforced at this seam.
const GOOD_BODY = '---\ntitle: T\nstate: backlog\n---\n\nb\n';

test('a filename stem that is not a canonical ticket id is rejected', () => {
  for (const stem of ['fix-login', 'notes', 'CON-1.2', 'a.b_c-9', '-CON-1', '1CON-1']) {
    assert.equal(parse(stem, GOOD_BODY, null), null, stem + ' must not parse as a ticket');
  }
});

test('every shape ticket.js\'s TICKET_RE admits still parses', () => {
  for (const stem of ['CON-12', 'HEL-334', '#123', 'TICKET-1', 'a_b_c-9']) {
    const t = parse(stem, GOOD_BODY, null);
    assert.ok(t, stem + ' must parse as a ticket');
    assert.equal(t.identifier, stem);
  }
});

// --- reading one ticket ----------------------------------------------------

test('readTicket reads one ticket file', () => {
  const root = seed(tmpRoot(), { 'CON-1.md': GOOD_BODY });
  assert.equal(local.readTicket(root, 'CON-1').identifier, 'CON-1');
});

test('readTicket says when the file is missing, malformed, or the id is not one', () => {
  const root = seed(tmpRoot(), { 'CON-2.md': 'no frontmatter here\n' });
  assert.throws(() => local.readTicket(root, 'CON-1'), /not found/);
  assert.throws(() => local.readTicket(root, 'CON-2'), /malformed/);
  assert.throws(() => local.readTicket(root, '../CON-2'), /is not a ticket id/);
});
