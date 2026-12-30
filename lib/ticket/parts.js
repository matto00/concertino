'use strict';

// CON-336: the parts of a ticket, under the names of the ticket definition
// (core/commands/ticket.md). test/ticket-check.test.js compares this list with
// the definition's table, so neither side can change alone.

const PARTS = [
  { name: 'First line', label: 'First line' },
  { name: 'Why', label: '**Why:**' },
  { name: 'Done when', label: '**Done when**', list: true },
  { name: 'Must not', label: '**Must not**', optional: true },
  { name: 'Decide', label: '**Decide:**' },
  { name: 'Surfaces', label: '**Surfaces:**' },
  { name: 'Check', label: '**Check:**', mechanical: true },
  { name: 'Agent notes', label: 'Agent notes', notes: true },
];

const NOTES_NAME = 'Agent notes';
// The parts that are written in the body under their own name.
const NAMED = PARTS.filter((p) => !p.notes && p.name !== 'First line').map((p) => p.name);
const MECHANICAL_LABEL = 'mechanical';
const NONE = 'none';

module.exports = { PARTS, NAMED, NOTES_NAME, MECHANICAL_LABEL, NONE };
