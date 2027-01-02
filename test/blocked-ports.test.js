'use strict';

// CON-230: setup-worktree.sh never derives a port that browsers refuse.

const { test } = require('node:test');
const assert = require('node:assert');
const {
  BLOCKED, SCRIPTS, BASES, scriptPorts, offsetOf, ticketIds, range,
} = require('./port-block');

const stepFor = (f, b) => (Math.abs(b - f) >= 19000 && Math.abs(b - f) <= 21000 ? 40000 : 20000);

// A listed port moves by the step, every other port is kept, and no result is
// listed. Returns how many ports moved.
function checkPorts(ids, frontendBase, backendBase) {
  const ports = scriptPorts(ids, frontendBase, backendBase);
  let moved = 0;
  ids.forEach((id, i) => {
    for (const [kind, base] of [['devPort', frontendBase], ['backendPort', backendBase]]) {
      const plain = base + offsetOf(id);
      const got = ports[i][kind];
      if (BLOCKED.has(plain)) moved++;
      const want = BLOCKED.has(plain) ? plain + stepFor(frontendBase, backendBase) : plain;
      if (got !== want || BLOCKED.has(got) || got > 65535) {
        assert.fail(`${id} ${kind} with bases ${frontendBase}/${backendBase}: got ${got}, want ${want}`);
      }
    }
  });
  return moved;
}

for (const [frontendBase, backendBase] of BASES) {
  test(`no blocked port, other ports kept, bases ${frontendBase}/${backendBase}`, () => {
    const moved = checkPorts(ticketIds(frontendBase, backendBase), frontendBase, backendBase);
    assert.ok(moved > 0, 'no ticket here had a listed port, so nothing was tested');
  });
}

test('every ticket number up to 5000 with the default bases', () => {
  // 6000, 6566, 6665..6669, 6679, 6697 and 10080 are in reach of one base or both.
  assert.ok(checkPorts(range(1, 5000).map(String), 5173, 8080) >= 10);
});

test('the reported tickets and the Firefox-only ports', () => {
  // Dev ports that would be 6665, 6667 and (Firefox only) 6679 with the default bases.
  assert.deepEqual(scriptPorts(['HEL-1233', 'HEL-1235', '1506'], 5173, 8080).map((p) => p.devPort),
    [26665, 26667, 26679]);
  assert.deepEqual(scriptPorts(['190'], 4000, 8080), [{ devPort: 24190, backendPort: 8270 }]);
});

test('the same ticket id gives the same ports again', () => {
  const ids = ['HEL-1233', '1494', 'CON-55'];
  assert.deepEqual(scriptPorts(ids, 5173, 8080), scriptPorts(ids, 5173, 8080));
});

test('the tracked render derives the same ports as the core script', () => {
  for (const [f, b] of [[5173, 8080], [6000, 25000]]) {
    const ids = ticketIds(f, b);
    assert.deepEqual(scriptPorts(ids, f, b, SCRIPTS[1]), scriptPorts(ids, f, b, SCRIPTS[0]));
  }
});

test('a moved port is not the port of any ticket with a nearby number', () => {
  let checked = 0;
  for (const [frontendBase, backendBase] of BASES) {
    const bases = [frontendBase, backendBase];
    // [ticket number, which of its two ports] for every listed port.
    const cases = [...BLOCKED].flatMap((port) => bases
      .map((base, side) => [port - base, side])
      .filter(([n]) => n >= 0));
    const ports = scriptPorts(cases.map(([n]) => String(n)), frontendBase, backendBase);
    cases.forEach(([n, side], i) => {
      const moved = side === 0 ? ports[i].devPort : ports[i].backendPort;
      // m is the only number whose unmoved port on this base is `moved`. The
      // window of 699 covers any team offset (0..259) on top.
      for (const otherBase of bases) {
        const m = moved - otherBase;
        if (m >= 0 && Math.abs(m - n) < 700) {
          assert.fail(`${n}: ${bases[side] + n} moved to ${moved}, the port of ${m} (bases ${bases})`);
        }
      }
      checked++;
    });
  }
  // Only a listed port at or above a base can be derived from it.
  assert.ok(checked > 150, `only ${checked} moved ports checked`);
});

test('two moved ports meet only if they met before the move', () => {
  for (const [frontendBase, backendBase] of BASES) {
    const numbers = new Set();
    for (const port of BLOCKED) {
      for (const base of [frontendBase, backendBase]) if (port >= base) numbers.add(port - base);
    }
    const ids = [...numbers].map(String);
    const before = new Map();
    scriptPorts(ids, frontendBase, backendBase).forEach((ports, i) => {
      for (const [kind, base] of [['devPort', frontendBase], ['backendPort', backendBase]]) {
        const plain = base + offsetOf(ids[i]);
        if (!BLOCKED.has(plain)) continue;
        const port = ports[kind];
        if (before.has(port)) assert.equal(plain, before.get(port), `${ids[i]} ${kind} at ${port}`);
        before.set(port, plain);
      }
    });
  }
});
