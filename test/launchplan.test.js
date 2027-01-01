'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const {
  renderLaunchPlan, handleKey, render, derivePorts, deriveTicketNum, cycleConcurrency,
  withAgentMergeFlag, withSpeedFlag, parseLaunchCommand,
} = require('../lib/ui/screens/launchplan');
const { BLOCKED, BASES, scriptPorts, ticketIds } = require('./port-block');

// eslint-disable-next-line no-control-regex
const plain = (s) => s.replace(/\x1b\[[0-9;]*m/g, '');

function ticket(id, title) {
  return { identifier: id, title };
}

function plan(over) {
  return Object.assign({
    tickets: [ticket('CON-338', 'spec-delta-validation'), ticket('CON-341', 'csv-connector-retry'), ticket('CON-349', 'pipeline-shape-presets')],
    mode: 'parallel',
    concurrency: 2,
    baseBranch: 'main',
    commitSha: '3b2023c',
    worktreeBase: '.concertino/worktrees',
    launchCommand: 'claude "/concertino-deliver {{TICKET}}"',
    portsCfg: { frontendBase: 5173, backendBase: 8080 },
  }, over);
}

const OPTS = { cols: 78 };

// --- ports shown pre-flight --------------------------------------------------

test('derivePorts mirrors setup-worktree.sh: base + team-prefix hash offset + ticket number', () => {
  // "CON" hashes to offset 74 ((h % 8) * 37 with h = 914) — see the CON-67
  // comment inside derivePorts / setup-worktree.sh's port derivation.
  assert.deepEqual(derivePorts('CON-338', { frontendBase: 5173, backendBase: 8080 }), { devPort: 5585, backendPort: 8492 });
});

test('derivePorts defaults the bases when portsCfg is absent', () => {
  assert.deepEqual(derivePorts('CON-1', null), { devPort: 5248, backendPort: 8155 });
});

test('derivePorts separates same-numbered tickets from different teams (CON-67)', () => {
  const cfg = { frontendBase: 5173, backendBase: 8080 };
  const con = derivePorts('CON-55', cfg);
  const hel = derivePorts('HEL-55', cfg);
  assert.notEqual(con.devPort, hel.devPort);
  assert.notEqual(con.backendPort, hel.backendPort);
});

test('derivePorts is stable across calls for the same ticket id — reruns reuse ports', () => {
  assert.deepEqual(derivePorts('CON-55', null), derivePorts('CON-55', null));
  assert.deepEqual(derivePorts('CON-55', null), { devPort: 5302, backendPort: 8209 });
  assert.deepEqual(derivePorts('HEL-55', null), { devPort: 5487, backendPort: 8394 });
});

// CON-230: the preview moves the same ports as setup does.
test('derivePorts never gives a blocked port and agrees with setup-worktree.sh', () => {
  for (const [frontendBase, backendBase] of BASES) {
    const ids = ticketIds(frontendBase, backendBase);
    const previewed = ids.map((id) => derivePorts(id, { frontendBase, backendBase }));
    for (const p of previewed) assert.ok(!BLOCKED.has(p.devPort) && !BLOCKED.has(p.backendPort), JSON.stringify(p));
    assert.deepEqual(previewed, scriptPorts(ids, frontendBase, backendBase));
  }
});

test('derivePorts returns null for a ticket with no trailing number, same as setup-worktree.sh would FAIL', () => {
  assert.equal(derivePorts('adopted-window', {}), null);
});

test('deriveTicketNum reads the number after the final hyphen', () => {
  assert.equal(deriveTicketNum('CON-338'), 338);
  assert.equal(deriveTicketNum('HEL-9'), 9);
});

test('the plan renders each ticket\'s ports with no run started and no network', () => {
  const out = plain(renderLaunchPlan(plan({}), 0, OPTS));
  assert.match(out, /:5585 :8492/);
  assert.match(out, /:5588 :8495/);
  assert.match(out, /:5596 :8503/);
});

// --- concurrency: bounded, editable, never "parallel = all of them" --------

test('cycleConcurrency increments and wraps between 1 and 8', () => {
  assert.equal(cycleConcurrency(1), 2);
  assert.equal(cycleConcurrency(7), 8);
  assert.equal(cycleConcurrency(8), 1);
});

test('the plan shows the concurrency cap, not just "parallel"', () => {
  const out = plain(renderLaunchPlan(plan({ concurrency: 2 }), 0, OPTS));
  assert.match(out, /max 2 concurrent/);
});

test('c cycles the concurrency', () => {
  assert.deepEqual(handleKey('c', { plan: plan({}) }), { type: 'cycle-concurrency' });
});

// --- start now / queued, derived from the cap -------------------------------

test('sequential (concurrency 1): only the first ticket starts now, the rest are queued', () => {
  const out = plain(renderLaunchPlan(plan({ mode: 'sequential', concurrency: 1 }), 0, OPTS));
  // Anchored so this only picks up ticket ROWS, not the header line — the
  // header also contains "CON-338" (as "HEL-338 +2"-style summary text) and
  // an unanchored /CON-3/ matched that first, which was this test's own bug.
  // The ticket list now sits inside a box (design.md Decision 1), so a row
  // starts with the box's own left border character, not raw whitespace.
  const lines = out.split('\n').filter((l) => /^[│┃]\s+\d+\s+CON-3/.test(l));
  assert.match(lines[0], /start now/);
  assert.match(lines[1], /queued/);
  assert.match(lines[2], /queued/);
});

test('parallel with cap 2: the first two start now, the third is queued — the exact mockup numbers', () => {
  const out = plain(renderLaunchPlan(plan({ mode: 'parallel', concurrency: 2 }), 0, OPTS));
  // Anchored so this only picks up ticket ROWS, not the header line — the
  // header also contains "CON-338" (as "HEL-338 +2"-style summary text) and
  // an unanchored /CON-3/ matched that first, which was this test's own bug.
  // The ticket list now sits inside a box (design.md Decision 1), so a row
  // starts with the box's own left border character, not raw whitespace.
  const lines = out.split('\n').filter((l) => /^[│┃]\s+\d+\s+CON-3/.test(l));
  assert.match(lines[0], /start now/);
  assert.match(lines[1], /start now/);
  assert.match(lines[2], /queued/);
});

// --- start now: no — the whole batch held until a later, explicit confirm --

test('startNow: false labels every ticket "held", not "start now"/"queued"', () => {
  const out = plain(renderLaunchPlan(plan({ mode: 'parallel', concurrency: 2, startNow: false }), 0, OPTS));
  const lines = out.split('\n').filter((l) => /^[│┃]\s+\d+\s+CON-3/.test(l));
  assert.match(lines[0], /held/);
  assert.match(lines[1], /held/);
  assert.match(lines[2], /held/);
  // "start now" still legitimately appears in the footer hint (naming what
  // 'n' toggles TO) — the absence check is scoped to the ticket rows alone.
  for (const line of lines) assert.doesNotMatch(line, /queued|start now/);
});

test('startNow: false shows "held until confirmed" on the summary line', () => {
  const out = plain(renderLaunchPlan(plan({ startNow: false }), 0, OPTS));
  assert.match(out, /held until confirmed/);
});

test('startNow (default, unset) never shows "held until confirmed" — unchanged pre-existing behaviour', () => {
  const out = plain(renderLaunchPlan(plan({}), 0, OPTS));
  assert.doesNotMatch(out, /held until confirmed/);
});

test('startNow: false suppresses the already-active warning — nothing becomes concurrent until the later confirm', () => {
  const out = plain(renderLaunchPlan(plan({ concurrency: 2, startNow: false }), 2, OPTS));
  assert.doesNotMatch(out, /already active/);
});

test('startNow: false changes the confirm hint to name the hold, not "& launch"', () => {
  const out = plain(renderLaunchPlan(plan({ startNow: false }), 0, OPTS));
  assert.match(out, /confirm \(held\)/);
  assert.doesNotMatch(out, /confirm & launch/);
});

test('n toggles start-now, and is always advertised regardless of harness/agent-merge editability', () => {
  assert.deepEqual(handleKey('n', { plan: plan({}) }), { type: 'toggle-start-now' });
  const out = plain(renderLaunchPlan(plan({}), 0, OPTS));
  assert.match(out, /n hold/);
  const held = plain(renderLaunchPlan(plan({ startNow: false }), 0, OPTS));
  assert.match(held, /n start now/);
});

// --- lazygit-layout pass: the ticket list scrolls instead of being unbounded

function ticketAt(n) {
  return ticket('CON-' + (100 + n), 'ticket-' + n);
}

test('a batch larger than the terminal scrolls the ticket list instead of overflowing it', () => {
  const bigPlan = plan({ tickets: Array.from({ length: 30 }, (_, i) => ticketAt(i)) });
  const out = plain(renderLaunchPlan(bigPlan, 0, { cols: 78, rows: 25 }));
  const lines = out.split('\n');
  assert.ok(lines.length <= 25, `render must respect the row budget, got ${lines.length} lines`);
  assert.match(out, /showing/);
});

test('scrolling the ticket list (opts.ticketListScroll) reveals later tickets', () => {
  const bigPlan = plan({ tickets: Array.from({ length: 30 }, (_, i) => ticketAt(i)) });
  const withoutScroll = plain(renderLaunchPlan(bigPlan, 0, { cols: 78, rows: 25 }));
  assert.doesNotMatch(withoutScroll, /CON-129\b/);
  const withScroll = plain(renderLaunchPlan(bigPlan, 0, { cols: 78, rows: 25, ticketListScroll: 25 }));
  assert.match(withScroll, /CON-129\b/);
});

test('a small batch that fits is unaffected — no scroll indicator, every ticket shown', () => {
  const out = plain(renderLaunchPlan(plan({}), 0, { cols: 78, rows: 25 }));
  assert.doesNotMatch(out, /showing/);
  assert.match(out, /CON-338/);
  assert.match(out, /CON-349/);
});

// CON-69: j/k moved from free-scrolling to the ROW CURSOR (the viewport
// follows the cursor at render time); page keys keep the free scroll.
test('j/k emit move-launchplan-row; page keys keep scrolling', () => {
  assert.deepEqual(handleKey('j', { plan: plan({}) }), { type: 'move-launchplan-row', delta: 1 });
  assert.deepEqual(handleKey('k', { plan: plan({}) }), { type: 'move-launchplan-row', delta: -1 });
  assert.deepEqual(handleKey('\x1b[6~', { plan: plan({}) }), { type: 'scroll-launchplan-tickets', delta: 10 });
  assert.deepEqual(handleKey('\x1b[5~', { plan: plan({}) }), { type: 'scroll-launchplan-tickets', delta: -10 });
});

// --- lazygit-layout pass: the ticket-list box grows to fill available height
// (design.md Decision 3) ------------------------------------------------

test('a small batch grows the ticket-list box to fill available height, footer last', () => {
  const out = plain(renderLaunchPlan(plan({}), 0, { cols: 78, rows: 30 }));
  const lines = out.split('\n');
  // rows: 30 reserves the trailing-newline row (the same `rows - 1`
  // convention fleet.js's grow-to-fill computation already uses).
  assert.match(lines[lines.length - 1], /↵ confirm & launch   c concurrency   s speed   n hold   j\/k row   esc cancel/);
  assert.equal(lines.length, 29, `expected the frame to grow to fill the 30-row budget, got ${lines.length} lines`);
});

test('a small batch with the already-active warning (extra trailing rows) still grows to fill the budget', () => {
  const out = plain(renderLaunchPlan(plan({}), 3, { cols: 78, rows: 30 }));
  const lines = out.split('\n');
  assert.match(lines[lines.length - 1], /↵ confirm & launch   c concurrency   s speed   n hold   j\/k row   esc cancel/);
  assert.equal(lines.length, 29);
});

test('a large batch still windows/scrolls exactly as before growth was added — same lines visible', () => {
  const bigPlan = plan({ tickets: Array.from({ length: 30 }, (_, i) => ticketAt(i)) });
  const withoutScroll = plain(renderLaunchPlan(bigPlan, 0, { cols: 78, rows: 25 }));
  const lines = withoutScroll.split('\n');
  assert.ok(lines.length <= 24, `render must respect the row budget, got ${lines.length} lines`);
  assert.match(withoutScroll, /showing/);
  assert.match(withoutScroll, /CON-100\b/);
  assert.doesNotMatch(withoutScroll, /CON-129\b/);
});

test('with no rows budget given (0/absent), the ticket-list box is unaffected by growth', () => {
  const out = plain(renderLaunchPlan(plan({}), 0, OPTS));
  const withRows = plain(renderLaunchPlan(plan({}), 0, { cols: 78, rows: 8 }));
  // A budget below the natural height must not grow anything — same as the
  // fully-unbounded render (no regression to the existing behaviour).
  assert.equal(out, withRows);
});

// --- the fleet-wide warning, not just this batch ----------------------------

test('no warning when nothing else is active', () => {
  const out = plain(renderLaunchPlan(plan({}), 0, OPTS));
  assert.doesNotMatch(out, /already active/);
});

test('warns using the WHOLE FLEET\'s active count, not this batch\'s own tickets', () => {
  // 2 already active elsewhere + this batch's own concurrency (2 starting
  // now) = 4 concurrent — the exact numbers from the design doc's mockup.
  const out = plain(renderLaunchPlan(plan({ concurrency: 2 }), 2, OPTS));
  assert.match(out, /2 runs already active/);
  assert.match(out, /fleet would be 4 concurrent/);
});

test('render(state, opts) derives activeCount from the live fleet, not a snapshot on the plan', () => {
  const state = {
    launchPlan: plan({ concurrency: 1 }),
    runs: [{ ticket: 'HEL-1', status: 'running' }, { ticket: 'HEL-2', status: 'done' }],
  };
  const out = plain(render(state, OPTS));
  // Only HEL-1 is live; HEL-2 (done) must not count.
  assert.match(out, /1 run already active/);
  assert.match(out, /fleet would be 2 concurrent/);
});

// --- base ----------------------------------------------------------------------

test('shows the base branch @ commit, and no harness or provider row', () => {
  const out = plain(renderLaunchPlan(plan({}), 0, OPTS));
  assert.match(out, /base\s+main @ 3b2023c/);
  assert.doesNotMatch(out, /harness|provider/);
  for (const key of ['h', 'H', 'p', 'P']) assert.equal(handleKey(key, { plan: plan({ perRowEditable: true }) }), null, key);
});

// --- CON-24: agent-merge toggle, shown pre-flight like ports ----------------

test('withAgentMergeFlag inserts --agent-merge immediately after {{TICKET}}, inside the quotes', () => {
  assert.equal(
    withAgentMergeFlag('claude "/concertino-deliver {{TICKET}}"', true),
    'claude "/concertino-deliver {{TICKET}} --agent-merge"',
  );
});

test('withAgentMergeFlag inserts --no-agent-merge when disabled', () => {
  assert.equal(
    withAgentMergeFlag('claude "/concertino-deliver {{TICKET}}"', false),
    'claude "/concertino-deliver {{TICKET}} --no-agent-merge"',
  );
});

test('withAgentMergeFlag replaces a previously-set flag rather than appending a second one', () => {
  const once = withAgentMergeFlag('claude "/concertino-deliver {{TICKET}}"', true);
  const twice = withAgentMergeFlag(once, false);
  assert.equal(twice, 'claude "/concertino-deliver {{TICKET}} --no-agent-merge"');
});

test('the plan shows the resolved agent-merge value pre-flight', () => {
  const outOn = plain(renderLaunchPlan(plan({ agentMerge: true, agentMergeEditable: true }), 0, OPTS));
  assert.match(outOn, /agent-merge\s+on/);
  const outOff = plain(renderLaunchPlan(plan({ agentMerge: false, agentMergeEditable: true }), 0, OPTS));
  assert.match(outOff, /agent-merge\s+off/);
});

test('m is not advertised (or bound) when a custom launchCommand override disables editing', () => {
  const out = plain(renderLaunchPlan(plan({ agentMergeEditable: false }), 0, OPTS));
  assert.doesNotMatch(out, /m agent-merge/);
  assert.equal(handleKey('m', { plan: plan({ agentMergeEditable: false }) }), null);
});

test('m cycles agent-merge when editable', () => {
  const out = plain(renderLaunchPlan(plan({ agentMergeEditable: true }), 0, OPTS));
  assert.match(out, /m agent-merge/);
  assert.deepEqual(handleKey('m', { plan: plan({ agentMergeEditable: true }) }), { type: 'cycle-agent-merge' });
});

// --- CON-22: speed shown pre-flight + resolved models preview ---------------

test('withSpeedFlag inserts a speed token immediately after {{TICKET}}, inside the quotes', () => {
  assert.equal(
    withSpeedFlag('claude "/concertino-deliver {{TICKET}}"', 'fast'),
    'claude "/concertino-deliver {{TICKET}} fast"',
  );
});

test('withSpeedFlag with "default" removes any existing speed token rather than writing the literal word', () => {
  const withFast = withSpeedFlag('claude "/concertino-deliver {{TICKET}}"', 'fast');
  assert.equal(withSpeedFlag(withFast, 'default'), 'claude "/concertino-deliver {{TICKET}}"');
});

test('withSpeedFlag replaces a previously-set speed rather than appending a second one', () => {
  const once = withSpeedFlag('claude "/concertino-deliver {{TICKET}}"', 'fast');
  const twice = withSpeedFlag(once, 'slow');
  assert.equal(twice, 'claude "/concertino-deliver {{TICKET}} slow"');
});

test('withSpeedFlag and withAgentMergeFlag compose without disturbing each other, agent-merge slot immediately after {{TICKET}}, speed after that', () => {
  let cmd = 'claude "/concertino-deliver {{TICKET}}"';
  cmd = withSpeedFlag(cmd, 'fast');
  cmd = withAgentMergeFlag(cmd, true);
  assert.equal(cmd, 'claude "/concertino-deliver {{TICKET}} --agent-merge fast"');
  // Cycling agent-merge again must not drop the speed token.
  cmd = withAgentMergeFlag(cmd, false);
  assert.equal(cmd, 'claude "/concertino-deliver {{TICKET}} --no-agent-merge fast"');
  // Cycling speed again must not drop the agent-merge flag.
  cmd = withSpeedFlag(cmd, 'slow');
  assert.equal(cmd, 'claude "/concertino-deliver {{TICKET}} --no-agent-merge slow"');
});

test('the plan shows the resolved speed pre-flight, defaulting to "default"', () => {
  const out = plain(renderLaunchPlan(plan({ speed: 'fast' }), 0, OPTS));
  assert.match(out, /speed\s+fast/);
  const outDefault = plain(renderLaunchPlan(plan({}), 0, OPTS));
  assert.match(outDefault, /speed\s+default/);
});

test('the plan shows the resolved per-role models when resolvedModels is present', () => {
  const out = plain(renderLaunchPlan(plan({
    speed: 'fast',
    resolvedModels: { models: { orchestrator: 'sonnet', executor: 'haiku', evaluator: 'haiku', skeptic: 'opus', auditor: 'sonnet' } },
  }), 0, OPTS));
  assert.match(out, /executor=haiku/);
  assert.match(out, /skeptic=opus/);
});

test('a null resolvedModels renders "models unknown" rather than throwing', () => {
  assert.doesNotThrow(() => renderLaunchPlan(plan({ resolvedModels: null }), 0, OPTS));
  const out = plain(renderLaunchPlan(plan({ resolvedModels: null }), 0, OPTS));
  assert.match(out, /models unknown/);
});

test('s is always advertised and bound, unlike m', () => {
  const out = plain(renderLaunchPlan(plan({ agentMergeEditable: false }), 0, OPTS));
  assert.match(out, /s speed/);
  assert.deepEqual(handleKey('s', { plan: plan({}) }), { type: 'cycle-speed' });
});

// --- key handling ----------------------------------------------------------------

test('enter confirms and launches', () => {
  assert.deepEqual(handleKey('\r', { plan: plan({}) }), { type: 'confirm-launch' });
});

test('esc cancels back to the launch pad', () => {
  assert.deepEqual(handleKey('\x1b', { plan: plan({}) }), { type: 'cancel-launchplan' });
});

test('an unbound key is a no-op', () => {
  assert.equal(handleKey('z', { plan: plan({}) }), null);
});

test('a missing plan renders "nothing selected" rather than throwing', () => {
  assert.doesNotThrow(() => renderLaunchPlan(null, 0, OPTS));
  assert.match(plain(renderLaunchPlan(null, 0, OPTS)), /nothing selected/);
});

// --- width discipline --------------------------------------------------------------

test('no rendered line exceeds opts.cols across widths', () => {
  const { visibleLength } = require('../lib/ui/format');
  const wide = plan({
    tickets: [ticket('CON-999999', 'an-extremely-long-ticket-title-that-will-not-fit-anywhere-at-all')],
  });
  for (const cols of [60, 78, 100, 120]) {
    const out = renderLaunchPlan(wide, 5, { cols });
    for (const line of out.split('\n')) {
      assert.ok(visibleLength(line) <= cols, `cols:${cols} line is ${visibleLength(line)} wide: ${JSON.stringify(line)}`);
    }
  }
});

// --- CON-39: parseLaunchCommand — the read-side counterpart to
// withAgentMergeFlag/withSpeedFlag, used by fleet.js's QUEUED row rendering.

test('parseLaunchCommand parses a command with both an agent-merge flag and a speed token', () => {
  const cmd = 'claude "/concertino-deliver {{TICKET}} --agent-merge fast"';
  assert.deepEqual(parseLaunchCommand(cmd), { agentMerge: true, speed: 'fast' });
});

test('parseLaunchCommand parses --no-agent-merge as agentMerge: false', () => {
  const cmd = 'claude "/concertino-deliver {{TICKET}} --no-agent-merge slow"';
  assert.deepEqual(parseLaunchCommand(cmd), { agentMerge: false, speed: 'slow' });
});

test('parseLaunchCommand parses a command with only a speed token — agentMerge is null, not false', () => {
  const cmd = 'claude "/concertino-deliver {{TICKET}} fast"';
  assert.deepEqual(parseLaunchCommand(cmd), { agentMerge: null, speed: 'fast' });
});

test('parseLaunchCommand parses a command with only an agent-merge token — speed is "default"', () => {
  const cmd = 'claude "/concertino-deliver {{TICKET}} --agent-merge"';
  assert.deepEqual(parseLaunchCommand(cmd), { agentMerge: true, speed: 'default' });
});

test('parseLaunchCommand on a bare {{TICKET}} command returns agentMerge: null, speed: "default"', () => {
  const cmd = 'claude "/concertino-deliver {{TICKET}}"';
  assert.deepEqual(parseLaunchCommand(cmd), { agentMerge: null, speed: 'default' });
});

test('parseLaunchCommand on a custom override with no {{TICKET}} placeholder at all returns agentMerge: null, speed: "default"', () => {
  assert.deepEqual(parseLaunchCommand('echo "custom launcher, no placeholder"'), { agentMerge: null, speed: 'default' });
});

test('parseLaunchCommand handles null/undefined/empty launchCommand the same as a placeholder-less custom override', () => {
  assert.deepEqual(parseLaunchCommand(null), { agentMerge: null, speed: 'default' });
  assert.deepEqual(parseLaunchCommand(undefined), { agentMerge: null, speed: 'default' });
  assert.deepEqual(parseLaunchCommand(''), { agentMerge: null, speed: 'default' });
});

test('parseLaunchCommand agrees with withAgentMergeFlag/withSpeedFlag round-tripped through every combination', () => {
  for (const agentMerge of [true, false]) {
    for (const speed of ['fast', 'slow', 'default']) {
      let cmd = 'codex "/concertino-deliver {{TICKET}}"';
      cmd = withAgentMergeFlag(cmd, agentMerge);
      cmd = withSpeedFlag(cmd, speed);
      assert.deepEqual(parseLaunchCommand(cmd), { agentMerge, speed });
    }
  }
});

// --- per-ticket harness override annotation ---------------------------------
// plan.ticketHarness (identifier -> CLI label, computed by watch.js at plan
// creation from each ticket's `harness:<value>` label) renders a `⇒ <cli>`
// marker on exactly the rows whose label re-dispatches them away from the
// CURRENT batch harness.

test('a plan with no row override renders no marker', () => {
  const out = plain(renderLaunchPlan(plan({}), 0, OPTS));
  assert.doesNotMatch(out, /⇒/);
});

// --- CON-69: per-row overrides on the launch plan ---------------------------

test('the row cursor renders ▸ on the focused row only', () => {
  const p = plan({ rowIndex: 1 });
  const out = plain(renderLaunchPlan(p, 0, OPTS));
  const lines = out.split('\n').filter((l) => l.includes('│') && /CON-3\d\d/.test(l));
  assert.doesNotMatch(lines[0], /▸/);
  assert.match(lines[1], /▸/);
  assert.doesNotMatch(lines[2], /▸/);
});

test('a plan without rowIndex renders no cursor (legacy fixtures unchanged)', () => {
  const out = plain(renderLaunchPlan(plan({}), 0, OPTS));
  assert.doesNotMatch(out, /▸/);
});

test('a row override note names its dimension', () => {
  const p = plan({ rowIndex: 0, rowOverrides: { 'CON-338': { speed: 'fast' } } });
  const out = plain(renderLaunchPlan(p, 0, OPTS));
  const row = out.split('\n').find((l) => l.includes('│') && l.includes('CON-338'));
  // A bare "fast" next to the batch's own `speed` line would be unreadable.
  assert.match(row, /⇒ speed:fast/);
});

test('a row speed override matching the batch speed shows no speed note', () => {
  const p = plan({ speed: 'fast', rowOverrides: { 'CON-338': { speed: 'fast' } } });
  const out = plain(renderLaunchPlan(p, 0, OPTS));
  const row = out.split('\n').find((l) => /CON-338/.test(l));
  assert.doesNotMatch(row, /⇒/);
});

test('S emits its cycle action only when per-row editing is enabled', () => {
  assert.deepEqual(handleKey('S', { plan: plan({ perRowEditable: true }) }), { type: 'cycle-row-speed' });
  assert.equal(handleKey('S', { plan: plan({ perRowEditable: false }) }), null);
});

test('the per-row hint is advertised exactly when its key is live', () => {
  const out = plain(renderLaunchPlan(plan({ perRowEditable: true }), 0, OPTS));
  assert.match(out, /S row-speed/);
  const pinned = plain(renderLaunchPlan(plan({}), 0, OPTS));
  assert.doesNotMatch(pinned, /row-speed/);
  assert.match(pinned, /j\/k row/);
});

test('the viewport follows the row cursor past the fold', () => {
  const bigPlan = plan({
    tickets: Array.from({ length: 30 }, (_, i) => ticketAt(i)),
    rowIndex: 29,
  });
  const out = plain(renderLaunchPlan(bigPlan, 0, { cols: 78, rows: 25 }));
  assert.match(out, /│.*CON-129\b/);
  // The header still names the batch's first ticket — only the BOX must
  // have scrolled it out.
  assert.doesNotMatch(out, /│.*CON-100\b/);
});

// --- the row uses the full terminal width; the config table explains itself

test('the title column grows with the terminal instead of a fixed 30-col budget', () => {
  const long = 'UI/UX sharpening: shared widget layer and visual polish across all screens';
  const p = plan({ tickets: [{ identifier: 'CON-71', title: long }] });
  const narrow = plain(renderLaunchPlan(p, 0, { cols: 78 })).split('\n').find((l) => l.includes('CON-71') && l.includes('│'));
  const wide = plain(renderLaunchPlan(p, 0, { cols: 140 })).split('\n').find((l) => l.includes('CON-71') && l.includes('│'));
  // The wide render shows strictly more of the title than the narrow one,
  // and at 140 columns shows all of it.
  assert.ok(!narrow.includes(long), 'a 78-col terminal still has to truncate this title');
  assert.ok(wide.includes(long), `140 columns must fit the whole title, got: ${wide}`);
});

test('rows stay column-aligned whether or not they carry an override marker', () => {
  const p = plan({
    tickets: [ticket('CON-1', 'first'), ticket('CON-2', 'second')],
    speed: 'fast',
    rowOverrides: { 'CON-2': { speed: 'slow' } },
    perRowEditable: true,
  });
  const rows = plain(renderLaunchPlan(p, 0, { cols: 120 })).split('\n')
    .filter((l) => l.includes('│') && /CON-[12]\b/.test(l));
  assert.equal(rows.length, 2);
  // Same rendered width, and the ports column starts at the same offset —
  // the marker takes its space out of the title, never out of alignment.
  assert.equal(rows[0].length, rows[1].length);
  assert.equal(rows[0].indexOf(':5'), rows[1].indexOf(':5'));
});

test('a long models line wraps instead of being clipped at narrow widths', () => {
  const models = { orchestrator: 'sonnet', executor: 'haiku', evaluator: 'haiku', skeptic: 'opus', auditor: 'sonnet' };
  const out = plain(renderLaunchPlan(plan({ resolvedModels: { models } }), 0, { cols: 78 }));
  // Every role survives the narrow render — the last one is what used to
  // fall off the edge.
  for (const [role, m] of Object.entries(models)) assert.match(out, new RegExp(role + '=' + m));
  assert.ok(out.split('\n').filter((l) => /=/.test(l) && !l.includes('│')).length >= 2, 'expected the models value to wrap onto a second row');
});

// --- CON-111: the launch plan's preset row + w key --------------------------

test('with no presets saved, the preset row explains why and w is neither bound nor hinted', () => {
  const out = plain(renderLaunchPlan(plan({ presets: [] }), 0, { cols: 110 }));
  assert.match(out, /preset\s+no presets saved/);
  assert.doesNotMatch(out, /w preset/);
  assert.equal(handleKey('w', { plan: plan({ presets: [] }) }), null);
});

test('with presets saved but none applied yet, the preset row says so and w is bound/hinted', () => {
  const presets = [{ id: 'p1', name: 'quick', speed: 'fast', agentMerge: false }];
  const out = plain(renderLaunchPlan(plan({ presets, presetIndex: null }), 0, { cols: 110 }));
  assert.match(out, /preset\s+none applied/);
  assert.match(out, /w preset/);
  assert.deepEqual(handleKey('w', { plan: plan({ presets, presetIndex: null }) }), { type: 'apply-preset' });
});

test('once applied, the preset row names the applied preset', () => {
  const presets = [
    { id: 'p1', name: 'quick', speed: 'fast', agentMerge: false },
    { id: 'p2', name: 'careful', speed: 'slow', agentMerge: false },
  ];
  const out = plain(renderLaunchPlan(plan({ presets, presetIndex: 1 }), 0, { cols: 110 }));
  assert.match(out, /preset\s+careful/);
});
