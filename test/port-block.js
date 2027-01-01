'use strict';

// CON-230: runs setup-worktree.sh's own port arithmetic, cut out from between
// its BEGIN and END marker lines, for many ticket ids in one bash process.
// Creating a worktree per ticket would be far too slow for a wide range.

const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

// The test's own copy of the ports browsers refuse, on purpose: a list taken
// from the code under test would agree with it about a missing port.
const BLOCKED = new Set(`
  0 1 7 9 11 13 15 17 19 20 21 22 23 25 37 42 43 53 69 77 79 87 95 101 102 103 104 109
  110 111 113 115 117 119 123 135 137 139 143 161 179 389 427 465 512 513 514 515 526
  530 531 532 540 548 554 556 563 587 601 636 989 990 993 995 1719 1720 1723 2049 3659
  4045 4190 5060 5061 6000 6566 6665 6666 6667 6668 6669 6679 6697 10080
`.trim().split(/\s+/).map(Number));

const SCRIPTS = ['core/scripts/setup-worktree.sh', 'scripts/concertino/setup-worktree.sh'];

function portBlock(script) {
  const text = fs.readFileSync(path.join(__dirname, '..', script), 'utf8');
  const match = /^# BEGIN port derivation.*\n([\s\S]*?)^# END port derivation$/m.exec(text);
  assert.ok(match, `${script} has no marked port block`);
  return match[1];
}

// [{ devPort, backendPort }] in the order of `ids`.
function scriptPorts(ids, frontendBase, backendBase, script = SCRIPTS[0]) {
  const program = [
    'set -euo pipefail',
    `FRONTEND_PORT_BASE=${frontendBase}`,
    `BACKEND_PORT_BASE=${backendBase}`,
    'while read -r TICKET_ID; do',
    portBlock(script),
    'echo "$DEV_PORT $BACKEND_PORT"',
    'done',
  ].join('\n');
  const out = execFileSync('bash', ['-c', program], {
    input: `${ids.join('\n')}\n`, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024,
  });
  const ports = out.trim().split('\n').map((line) => {
    const [devPort, backendPort] = line.split(' ').map(Number);
    return { devPort, backendPort };
  });
  assert.equal(ports.length, ids.length);
  return ports;
}

// Team offset plus ticket number, worked out apart from the code under test:
// before CON-230 a port was its base plus this.
function offsetOf(id) {
  const dash = id.lastIndexOf('-');
  let hash = 0;
  for (const c of id.slice(0, Math.max(dash, 0))) hash = (hash * 31 + c.charCodeAt(0)) % 1000;
  return (hash % 8) * 37 + Number(id.slice(dash + 1));
}

const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

// Default bases, configured ones, and pairs on both sides of the 19000..21000
// band in which the step changes.
const BASES = [
  [5173, 8080], [3000, 4000], [6000, 6600], [6600, 6000], [100, 10000],
  [5173, 25173], [26000, 6000], [6000, 24999], [6000, 25000], [6000, 27000], [6000, 27001],
];

const PREFIXES = ['CON', 'HEL', 'RAMA', 'A', 'MY-TEAM', 'X'];

// Bare numbers over a wide range, plus, for every listed port and each prefix,
// the tickets whose dev or backend port would be that port or next to it.
function ticketIds(frontendBase, backendBase) {
  const ids = new Set(range(1, 700).map(String));
  for (const prefix of PREFIXES) {
    const teamOffset = offsetOf(`${prefix}-0`);
    for (const port of BLOCKED) {
      for (const base of [frontendBase, backendBase]) {
        const n = port - base - teamOffset;
        for (const near of [n - 1, n, n + 1]) if (near >= 0) ids.add(`${prefix}-${near}`);
      }
    }
  }
  return [...ids];
}

module.exports = { BLOCKED, SCRIPTS, BASES, scriptPorts, offsetOf, ticketIds, range };
