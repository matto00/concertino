'use strict';

// CON-265: the role agents whose usage went into no ticket, as
// report-cost.sh leaves them (ids, counts and times only).

const fs = require('fs');
const path = require('path');

// A missing or unreadable file is no traces; a half-written line is skipped.
function readUsageTraces(root) {
  let raw;
  try { raw = fs.readFileSync(path.join(root, '.concertino', 'usage-unattributed.jsonl'), 'utf8'); } catch { return []; }
  const out = [];
  for (const line of raw.split('\n')) {
    if (!line) continue;
    try { out.push(JSON.parse(line)); } catch { /* skipped */ }
  }
  return out;
}

module.exports = { readUsageTraces };
