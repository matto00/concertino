'use strict';

// The run-archive screen (CON-113): lists every run currently in `S.runs`
// (every retained run under `.concertino/runs/`, bounded only by
// `dashboard.retentionDays` — not the fleet view's own DONE/FAILED display
// cap), filterable live by ticket id/title substring and a
// startedAt date range, and opening the existing drill-down for a selected
// row. Reached from the fleet view's `A` key (see fleet/keys.js) — see
// design.md Decisions 1-6 for the full reasoning.
//
// Pure: (state, opts) -> string / (key, state) -> action | null, following
// the same router seam every other screen uses. `state.archive*` (Decision
// 3) is owned by watch.js/controllers/archive.js; this module never mutates
// it.
//
// No target-listing abstraction is shared with the fleet view's own `/`
// search (CON-110) — only the match predicate is (Decision 2). This
// screen's own target list is `state.runs` itself, date-filterable,
// a genuinely wider universe than CON-110's live-fleet-only rows.

const f = require('../format');
const layout = require('../layout');
const { emptyState } = require('../widgets/empty');
const { fmtDate } = require('../ticketDetail');
// CON-110, design.md Decision 2: the ONE shared match predicate — reused
// unmodified (never a second, ad hoc substring check). `search.js` itself is
// not modified by this change.
const { rowMatches } = require('./fleet/search');

// The fixed focus-cycling order (Decision 3) — Tab moves forward through
// this list, Shift-Tab backward, both wrapping at either end.
const FOCUS_ORDER = ['query', 'dateFrom', 'dateTo', 'list'];

// --- filtering -----------------------------------------------------------

// design.md Decision 2's own correction (skeptic gate round 1, change
// request 1): `rowMatches`/`matchesQuery`, unmodified, return `false` — no
// match — on an empty/whitespace-only query (the deliberate, existing
// `fleet-search` semantics). This screen's own Goal ("empty filter shows
// everything") is therefore an explicit bypass applied HERE, before ever
// calling `rowMatches` — never inside search.js itself.
function passesSubstringFilter(run, query) {
  if (!query || !String(query).trim()) return true;
  return rowMatches(run.ticket, run.changeName, query);
}

// A run with no `startedAt` (never reached `run.start`) is excluded
// whenever either bound is set, included when neither is (design.md
// Decision 3).
function passesDateFilter(run, dateFrom, dateTo) {
  if (dateFrom == null && dateTo == null) return true;
  if (run.startedAt == null) return false;
  if (dateFrom != null && run.startedAt < dateFrom) return false;
  if (dateTo != null && run.startedAt > dateTo) return false;
  return true;
}

// The filtered list every render/handleKey/controller call computes fresh
// from `state.runs` (or `S.runs`, the same array) — no snapshot is ever
// cached (design.md Decision 3's own "reads S.runs directly at render time,
// every frame" note). Preserves `runs`' own existing order (already
// meaningfully sorted — reducer.js's NEEDS YOU/FAILED/RUNNING/DONE grouping,
// most-recent-activity first within a status) rather than imposing a second,
// independent sort.
function filterArchiveRuns(runs, state) {
  const list = runs || [];
  const s = state || {};
  return list.filter((run) => (
    passesSubstringFilter(run, s.archiveQuery) &&
    passesDateFilter(run, s.archiveDateFrom, s.archiveDateTo)
  ));
}

// --- date-prompt formatting/parsing (task 3.4) ----------------------------

// The committed bound's own `YYYY-MM-DD` rendering, in LOCAL time (the same
// locality the bound itself is stored in — see parseDateBoundValue below) —
// used both to seed a freshly-opened prompt (controller's
// 'open-archive-date-prompt') and to display a committed bound in the field
// itself while no prompt is open.
function formatDateBound(ms) {
  if (ms == null) return null;
  const d = new Date(ms);
  const y = String(d.getFullYear()).padStart(4, '0');
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return y + '-' + m + '-' + day;
}

// parseDateBoundValue(value, bound) -> { ok: true, ms } | { ok: false }.
// `ms` is `null` on an empty/whitespace-only value (the "clear this bound"
// case — design.md Decision 6's second scenario), the start of that local
// day for `dateFrom`, or the end of that local day (23:59:59.999) for
// `dateTo`. Any non-empty value that is not strictly `YYYY-MM-DD`, or whose
// digits do not form a real calendar date (rejected via the Date object's
// own field round-trip, catching e.g. `2024-02-30`), is `{ ok: false }` —
// never throws.
function parseDateBoundValue(value, bound) {
  const trimmed = value == null ? '' : String(value).trim();
  if (trimmed === '') return { ok: true, ms: null };
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!m) return { ok: false };
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const isTo = bound === 'dateTo';
  const d = isTo
    ? new Date(year, month - 1, day, 23, 59, 59, 999)
    : new Date(year, month - 1, day, 0, 0, 0, 0);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) return { ok: false };
  return { ok: true, ms: d.getTime() };
}

// --- render ----------------------------------------------------------------

function archiveHeaderRow(width) {
  const line = '    ' + f.padTo('TICKET', 9) + ' ' + f.padTo('TITLE', 28) + ' ' +
    f.padTo('STATUS', 10) + ' STARTED';
  return f.dim(f.truncate(line, width));
}

// CON-114, design.md Decision 1: `markedForCompare` renders the shared
// run-comparison selection's own marker (`✓`) — a distinct column from the
// ordinary cursor marker (`▸`/` `) just before it, so a row can show both
// at once (the cursor and the comparison marking are independent facts,
// mirroring fleet/rows.js's own multiSelected-vs-cursor-marker treatment).
function archiveRow(run, isSelected, width, markedForCompare) {
  const marker = isSelected ? '▸' : ' ';
  const compareMark = markedForCompare ? '✓' : ' ';
  const idCol = f.padTo(f.truncate(run.ticket || '', 9), 9);
  const titleText = run.changeName || f.dim('(no branch yet)');
  const titleCol = f.padTo(f.truncate(titleText, 28), 28);
  const statusColour = f.STATUS_COLOUR[run.status] || f.dim;
  const statusCol = statusColour(f.padTo(f.truncate(run.status || 'unknown', 10), 10));
  const startedCol = run.startedAt != null ? fmtDate(run.startedAt) : f.dim('—');
  const line = ' ' + marker + compareMark + ' ' + idCol + ' ' + titleCol + ' ' + statusCol + ' ' + startedCol;
  const truncated = f.truncate(line, width);
  return isSelected ? f.bold(truncated) : truncated;
}

function renderArchive(state, opts) {
  const s = state || {};
  const cols = Math.max(50, (opts && opts.cols) || 80);
  const focus = s.archiveFocus || 'query';
  const datePrompt = s.archiveDatePrompt;

  const out = [];
  out.push(f.bold('concertino') + f.dim(' · archive'));
  out.push('');

  // --- the three filter controls, each visually marked as focused (design.md
  // Decision 3 / tasks.md 3.2, following the settings screen's own
  // focused-pane rendering convention) ---------------------------------
  const GAP = 1;
  const BOX_HEIGHT = 3;
  const avail = Math.max(4, cols - 2 * GAP);
  const queryW = Math.max(16, Math.floor(avail * 0.5));
  const dateW = Math.max(12, Math.floor((avail - queryW) / 2));

  const queryFocused = focus === 'query';
  const fromFocused = focus === 'dateFrom';
  const toFocused = focus === 'dateTo';

  const queryValue = (s.archiveQuery || '') + (queryFocused ? '▏' : '');
  const fromValue = (datePrompt && datePrompt.bound === 'dateFrom')
    ? datePrompt.value + '▏'
    : (formatDateBound(s.archiveDateFrom) || f.dim('any'));
  const toValue = (datePrompt && datePrompt.bound === 'dateTo')
    ? datePrompt.value + '▏'
    : (formatDateBound(s.archiveDateTo) || f.dim('any'));

  const queryBox = layout.box([queryValue], { width: queryW, height: BOX_HEIGHT, title: 'QUERY', focused: queryFocused });
  const fromBox = layout.box([fromValue], { width: dateW, height: BOX_HEIGHT, title: 'FROM', focused: fromFocused });
  const toBox = layout.box([toValue], { width: dateW, height: BOX_HEIGHT, title: 'TO', focused: toFocused });

  for (const line of layout.hsplit([
    { lines: queryBox, width: queryW },
    { lines: fromBox, width: dateW },
    { lines: toBox, width: dateW },
  ])) out.push(line);

  // The open date prompt's own one-line validation error (design.md Decision
  // 6 / tasks.md 3.2), mirroring settings.js's own `settings.prompt.error`
  // rendering — scoped to the prompt itself, cleared the moment it closes.
  if (datePrompt && datePrompt.error) {
    out.push('  ' + f.red(f.truncate(datePrompt.error, Math.max(0, cols - 4))));
  }
  out.push('');

  // --- the filtered, selectable run list --------------------------------
  const filtered = filterArchiveRuns(s.runs, s);
  const selected = filtered.length ? Math.max(0, Math.min(s.archiveSelected || 0, filtered.length - 1)) : 0;

  // CON-114, design.md Decision 1: the shared run-comparison selection —
  // marked runs render the `✓` indicator regardless of which screen most
  // recently toggled them (spec.md's "A run marked in fleet's DONE section
  // shows as marked in archive too" scenario).
  const compareSelection = s.compareSelection || [];

  if (filtered.length) {
    out.push(archiveHeaderRow(cols));
    for (let i = 0; i < filtered.length; i++) {
      const marked = compareSelection.indexOf(filtered[i].ticket) !== -1;
      out.push(archiveRow(filtered[i], focus === 'list' && i === selected, cols, marked));
    }
  } else {
    for (const line of emptyState({ message: '  no runs match the current filters' })) out.push(line);
  }
  out.push('');

  const hints = ['Tab/Shift-Tab focus'];
  if (focus === 'query') hints.push('type to filter');
  else if (focus === 'dateFrom' || focus === 'dateTo') hints.push('↵ set date');
  else if (focus === 'list') {
    hints.push('j/k move', '↵ open drilldown', 'space mark for compare');
    if (compareSelection.length === 2) hints.push('c compare');
  }
  hints.push('esc back');
  for (const line of f.hintLines(hints, cols)) out.push(line);

  return out.map((l) => f.truncate(l, cols)).join('\n');
}

// --- key handling ------------------------------------------------------
// Pure: (key, state) -> action | null. watch.js/controllers/archive.js own
// every `archive*` field and interpret every action this returns.
function handleKey(key, state) {
  const s = state || {};
  const datePrompt = s.archiveDatePrompt;

  // design.md Decision 6, skeptic gate round 2 fix: the open date prompt
  // intercepts every key FIRST — before any archiveFocus-based routing —
  // mirroring settings.js:355-360's own prompt-then-focus ordering exactly.
  if (datePrompt) {
    if (key.length > 1) return null; // arrow keys and friends: ignore outright
    if (key === '\x1b' || key === '') return { type: 'cancel-archive-date-prompt' };
    if (key === '\x7f' || key === '\b') return { type: 'archive-date-prompt-backspace' };
    if (key === '\r' || key === '\n') return { type: 'submit-archive-date-prompt' };
    if (key >= ' ') return { type: 'archive-date-prompt-type', char: key };
    return null;
  }

  // Tab / Shift-Tab cycle focus through FOCUS_ORDER, wrapping at both ends
  // (design.md Decision 3) — the ONLY focus-cycling keys (h/l are
  // deliberately NOT bound here; see design.md Decision 3's own correction).
  if (key === '\t') return { type: 'archive-focus-next' };
  if (key === '\x1b[Z') return { type: 'archive-focus-prev' }; // Shift-Tab

  // esc (any focus, prompt already closed above): the generic 'back' action
  // every other top-level screen's Escape already emits (design.md Decision
  // 4) — checked here, ahead of any focus-specific routing, so it always
  // wins regardless of which zone currently holds focus.
  if (key === '\x1b') return { type: 'back' };

  const focus = s.archiveFocus || 'query';

  if (focus === 'query') {
    if (key.length > 1) return null; // arrow keys etc: no-op in a text field
    if (key === '\x7f' || key === '\b') return { type: 'archive-query-backspace' };
    if (key === '\r' || key === '\n') return null; // filtering is already live — Tab moves on
    if (key >= ' ') return { type: 'archive-query-type', char: key };
    return null;
  }

  if (focus === 'dateFrom' || focus === 'dateTo') {
    if (key === '\r' || key === '\n') return { type: 'open-archive-date-prompt', bound: focus };
    return null;
  }

  if (focus === 'list') {
    if (key === 'j' || key === '\x1b[B') return { type: 'move-archive-selection', delta: 1 };
    if (key === 'k' || key === '\x1b[A') return { type: 'move-archive-selection', delta: -1 };
    if (key === '\r' || key === '\n') {
      const filtered = filterArchiveRuns(s.runs, s);
      const selected = filtered.length ? Math.max(0, Math.min(s.archiveSelected || 0, filtered.length - 1)) : 0;
      const run = filtered[selected];
      if (!run) return null;
      // The existing, unmodified action — the drill-down's own lookup
      // (`S.runs.find((r) => r.ticket === S.drillTicket)`) already works for
      // any ticket present in `S.runs`, live or not (design.md Decision 3).
      return { type: 'open-drilldown', ticket: run.ticket };
    }
    // CON-114, design.md Decision 1 / tasks.md 2.1: `space` marks the run
    // under the cursor for comparison, dispatched unconditionally for
    // whatever's under the cursor (any status) — the shared controller-side
    // helper (lib/ui/compare-selection.js), not this screen, is the single
    // place the DONE-only rule is enforced (tasks.md 1.3's "cap/DONE-only
    // rules live in exactly one place").
    if (key === ' ') {
      const filtered = filterArchiveRuns(s.runs, s);
      const selected = filtered.length ? Math.max(0, Math.min(s.archiveSelected || 0, filtered.length - 1)) : 0;
      const run = filtered[selected];
      if (!run) return null;
      return { type: 'toggle-compare-select', ticket: run.ticket };
    }
    // tasks.md 2.3 / design.md Decision 4: opens the compare screen once
    // exactly two runs are marked; a no-op otherwise (mirrors this screen's
    // own existing precedent of silently ignoring an action whose
    // precondition isn't met, e.g. `↵` on an empty filtered list).
    if (key === 'c') {
      const selection = s.compareSelection || [];
      if (selection.length === 2) return { type: 'open-compare' };
      return null;
    }
    return null;
  }

  return null;
}

// Uniform router seam: every screen exposes render(state, opts)/
// routeHandleKey(key, state) — see router.js.
function render(state, opts) {
  return renderArchive(state, opts);
}

function routeHandleKey(key, state) {
  return handleKey(key, state);
}

module.exports = {
  FOCUS_ORDER,
  filterArchiveRuns,
  formatDateBound, parseDateBoundValue,
  renderArchive, handleKey, render, routeHandleKey,
  archiveRow, archiveHeaderRow,
};
