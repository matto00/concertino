'use strict';

// CON-308: a ticket id given on a command line, as the project at `--out` files
// it (core/scripts/lib/ticket-id.cjs). Git runs only for an id that can name a
// GitHub issue.

const path = require('path');
const { resolveOut } = require('./shared');
const { resolveRoot } = require('./fleet');
const { issueNumber, canonicalIn } = require('../../core/scripts/lib/ticket-id.cjs');

function filedId(out, id) {
  if (issueNumber(id) === null) return id;
  return canonicalIn(path.join(resolveRoot(resolveOut({ out })), 'scripts', 'concertino'), id);
}

module.exports = { filedId };
