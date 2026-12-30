'use strict';

// CON-330: Concertino runs on Claude Code only. A config that still names a
// removed harness or provider is refused, with the line to delete. This module
// only finds and words those findings; it never rewrites a config.

const path = require('path');

const REMOVED_HARNESSES = ['codex', 'opencode'];
const WHY = 'Concertino runs on Claude Code only';

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// The removed CLI a launch command starts, or null. The binary is the first
// word's basename, so a full path to `codex` counts too.
function removedBinary(command) {
  if (typeof command !== 'string') return null;
  const first = command.trim().split(/\s+/)[0].replace(/^["']|["']$/g, '');
  const bin = path.basename(first);
  return REMOVED_HARNESSES.includes(bin) ? bin : null;
}

// ---------- JSON positions ---------------------------------------------------
// A scan of text that JSON.parse has already accepted. Each node carries
// `start`/`end` offsets; an object member or array element starts at its key or
// value and ends where its value ends.
function scan(text) {
  let i = 0;
  const skip = () => { while (/[\s\uFEFF]/.test(text[i] || '')) i++; };
  const string = () => {
    const from = i++;
    while (i < text.length && text[i] !== '"') i += text[i] === '\\' ? 2 : 1;
    return JSON.parse(text.slice(from, ++i));
  };
  const value = () => {
    skip();
    const start = i;
    const node = { start };
    const open = text[i];
    if (open === '{' || open === '[') {
      node.items = [];
      i++;
      for (skip(); i < text.length && text[i] !== '}' && text[i] !== ']'; skip()) {
        const item = { start: i };
        if (open === '{') { item.key = string(); skip(); i++; }
        item.value = value();
        item.end = item.value.end;
        node.items.push(item);
        skip();
        if (text[i] === ',') { item.comma = i; i++; }
      }
      i++;
    } else if (open === '"') {
      string();
    } else {
      while (i < text.length && !/[\s,}\]]/.test(text[i])) i++;
    }
    node.end = i;
    return node;
  };
  return value();
}

// The member named `key` (the last one, as JSON.parse keeps it), or undefined.
const member = (node, key) =>
  node && node.items ? node.items.filter((m) => m.key === key).pop() : undefined;

const lineOf = (text, offset) => text.slice(0, offset).split('\n').length;

// ---------- what to report ---------------------------------------------------
// `{ keys, index, name, key }`: `keys` leads to an object member, `index` picks
// an element of that member's array. `name` is what the message quotes.
function targets(obj) {
  const found = [];
  const h = obj.harnesses;
  if (typeof h === 'string' && REMOVED_HARNESSES.includes(h)) {
    found.push({ keys: ['harnesses'], name: 'harnesses', why: 'it names "' + h + '"' });
  } else if (Array.isArray(h)) {
    const bad = h.map((v, i) => [v, i]).filter(([v]) => REMOVED_HARNESSES.includes(v));
    if (bad.length && bad.length === h.length) {
      // Deleting the entries would leave [], which is refused too.
      found.push({ keys: ['harnesses'], name: 'harnesses', why: 'it names only "' + bad.map(([v]) => v).join('", "') + '"' });
    } else {
      for (const [v, i] of bad) found.push({ keys: ['harnesses'], index: i, name: v });
    }
  }
  for (const block of ['models', 'modelTiers']) {
    if (!isObject(obj[block])) continue;
    for (const k of REMOVED_HARNESSES) {
      if (obj[block][k] !== undefined) found.push({ keys: [block, k], name: block + '.' + k });
    }
  }
  if (isObject(obj.providers) && obj.providers.ollama !== undefined) {
    found.push({ keys: ['providers', 'ollama'], name: 'providers.ollama' });
  }
  const bin = removedBinary(obj.dashboard && obj.dashboard.launchCommand);
  if (bin) found.push({ keys: ['dashboard', 'launchCommand'], name: 'dashboard.launchCommand', why: 'it starts ' + bin });
  return found;
}

// The offset of the comma that is left dangling once everything being deleted
// from `container` is gone, or null. Said once, on the container's last item.
function danglingComma(container, item, deleted) {
  const at = container.items.indexOf(item);
  if (at !== container.items.length - 1) return null;
  for (let i = at - 1; i >= 0; i--) {
    if (!deleted.has(container.items[i])) return container.items[i].comma;
  }
  return null;
}

// Words one finding against the file text.
function locate(text, root, t, all) {
  let container = root;
  let item;
  for (const [n, k] of t.keys.entries()) {
    if (n > 0) container = item.value;
    item = member(container, k);
  }
  const isEntry = t.index !== undefined;
  if (isEntry) {
    container = item.value;
    item = container.items[t.index];
  }
  const line = lineOf(text, item.start);
  const endLine = lineOf(text, item.end);
  // Is there anything else on those lines? A comma after the value is its own.
  const before = text.slice(text.lastIndexOf('\n', item.start - 1) + 1, item.start);
  const nl = text.indexOf('\n', item.end);
  const after = text.slice(item.end, nl === -1 ? text.length : nl);
  const alone = before.trim() === '' && /^\s*,?\s*$/.test(after);
  const from = isEntry ? ' from "harnesses"' : '';
  const why = t.why ? '; ' + t.why : '';

  let what;
  if (alone && isEntry) {
    what = 'delete "' + t.name + '"' + from;
  } else if (alone) {
    what = 'delete ' + (line === endLine ? 'line ' + line : 'lines ' + line + '-' + endLine) + ' ("' + t.name + '")';
  } else {
    const v = item.value;
    const short = !v.items ? text.slice(v.start, v.end) : (text[v.start] === '{' ? '{...}' : '[...]');
    const snippet = isEntry ? '"' + t.name + '"' : '"' + item.key + '": ' + short;
    what = 'delete ' + snippet + from + (line === endLine ? ' on this line' : ' on lines ' + line + '-' + endLine) +
      ', not the whole line';
  }

  // Comma advice only when whole lines go: an inline delete takes its own comma.
  let comma = '';
  if (alone) {
    const deleted = new Set([item]);
    for (const other of all) {
      let c = root;
      let m;
      for (const [n, k] of other.keys.entries()) {
        if (n > 0) c = m.value;
        m = member(c, k);
      }
      if (other.index !== undefined) m = m.value.items[other.index];
      deleted.add(m);
    }
    const at = danglingComma(container, item, deleted);
    if (at != null) comma = '; also remove the comma at the end of line ' + lineOf(text, at);
  }
  return { line, endLine, what: what + why + comma, withLine: !(alone && !isEntry && line !== endLine) };
}

// Findings for a parsed config: `[{ path, key, line, endLine, message }]`.
// `text` is the file as written; without it (a config that is not yet on disk)
// the messages carry no line numbers. `cfgPath` starts each message.
function findRemoved(obj, { text, cfgPath } = {}) {
  if (!isObject(obj)) return [];
  const found = targets(obj);
  const root = text != null && found.length ? scan(text) : null;
  const file = cfgPath || 'concertino.config.json';
  return found.map((t) => {
    const key = t.keys.join('.') + (t.index !== undefined ? '[' + t.index + ']' : '');
    if (!root) {
      const what = t.index !== undefined ? 'delete "' + t.name + '" from "harnesses"' : 'delete "' + t.name + '"';
      return { path: t.keys.join('.'), key, name: t.name, message: file + ': ' + what + (t.why ? '; ' + t.why : '') + ' (' + WHY + ')' };
    }
    const at = locate(text, root, t, found);
    const where = at.withLine ? file + ':' + at.line : file;
    return { path: t.keys.join('.'), key, name: t.name, line: at.line, endLine: at.endLine, message: where + ': ' + at.what + ' (' + WHY + ')' };
  });
}

// What `migrate` and `update` check before writing `next` over the file
// `current` (its text and parsed object). A value already in the file is
// reported with its line; a new one is named without.
function findRemovedInWrite(next, { text, obj, cfgPath }) {
  const bad = findRemoved(next, { cfgPath });
  if (!bad.length) return [];
  const existing = findRemoved(obj, { text, cfgPath });
  return bad.map((f) => existing.find((e) => e.path === f.path && e.name === f.name) || f);
}

module.exports = { REMOVED_HARNESSES, WHY, removedBinary, findRemoved, findRemovedInWrite };
