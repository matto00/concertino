#!/usr/bin/env node
// concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/lib/spec-review.cjs (the next sync overwrites local edits)
'use strict';

// spec-review.cjs (CON-329): does the spec material under the planning root
// still match what was reviewed? check-gate-verdicts.sh compares everything
// outside that root itself and asks this for the rest.
//
//   binding spec   <root>/specs/**
//   delta          <root>/[changes/][archive/]<dir>/specs/**
//
// Every other path under the root is ignored.
//
// A delta must be the reviewed file, or that exact file moved into an archive
// folder. A binding spec is compared by structure, never by running `openspec`:
// expected = the reviewed change merged with the current base part by part
// (each requirement is its own part), then the deltas archived since the review
// applied to it. Anything this cannot decide is stale.
//
// Command line, for check-gate-verdicts.sh:
//   spec-review.cjs <repo> <root> <reviewed> <head> <base-of-reviewed>
//                   <base-of-head> <NUL-separated paths file> <config>
// Prints one stale path per line. Exit 1 with a reason on stdout means the
// comparison could not be made.
//
// Node 16 compatible: no newer APIs, no dependencies.

const fs = require('fs');
const { execFileSync } = require('child_process');

const REQUIREMENT = /^###\s*Requirement:\s*(.+)\s*$/i;
const SECTION = /^##\s+/;

function normalizeText(text) {
  return text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
}

// True for every line that is part of a fenced code block, fences included.
function fenceMask(lines) {
  let open = null;
  return lines.map((line) => {
    if (!open) {
      const m = /^\s*(`{3,}|~{3,})/.exec(line);
      if (m) open = m[1];
      return Boolean(m);
    }
    const m = /^\s*(`{3,}|~{3,})\s*$/.exec(line);
    if (m && m[1][0] === open[0] && m[1].length >= open.length) open = null;
    return true;
  });
}

// Trailing space and runs of blank lines carry no meaning.
function tidy(lines) {
  return lines.map((l) => l.replace(/\s+$/, '')).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function requirementBlock(name, lines) {
  return tidy(['### Requirement: ' + name].concat(lines.slice(1)));
}

// Every requirement block in `lines`, in order; lines before the first one are
// returned as the preamble. A block ends at the next requirement or `##`.
function splitRequirements(lines, mask) {
  const preamble = [];
  const blocks = [];
  let current = null;
  lines.forEach((line, i) => {
    const m = mask[i] ? null : REQUIREMENT.exec(line);
    if (m) {
      current = { name: m[1].trim(), lines: [line] };
      blocks.push(current);
    } else if (!mask[i] && SECTION.test(line)) {
      current = null;
    } else if (current) {
      current.lines.push(line);
    } else if (!blocks.length) {
      preamble.push(line);
    }
  });
  return { preamble, blocks: blocks.map((b) => ({ name: b.name, raw: requirementBlock(b.name, b.lines) })) };
}

// A binding spec as named parts. An absent file has none. Returns
// { parts } or { error } for a requirement name used twice.
function parseSpec(text) {
  const parts = new Map();
  if (text === null) return { parts };
  const lines = normalizeText(text).split('\n');
  const mask = fenceMask(lines);
  let start = lines.findIndex((l, i) => !mask[i] && /^##\s+Requirements\s*$/i.test(l));
  if (start === -1) start = lines.length;
  let end = lines.findIndex((l, i) => i > start && !mask[i] && SECTION.test(l));
  if (end === -1) end = lines.length;
  parts.set('file', 'present');
  parts.set('head', tidy(lines.slice(0, start)));
  const body = splitRequirements(lines.slice(start + 1, end), mask.slice(start + 1, end));
  parts.set('preamble', tidy(body.preamble));
  parts.set('after', tidy(lines.slice(end)));
  for (const b of body.blocks) {
    if (parts.has('req:' + b.name)) return { error: 'requirement named twice: ' + b.name };
    parts.set('req:' + b.name, b.raw);
  }
  return { parts };
}

// The `##` sections of a delta, by title; a later section of the same title wins.
function deltaSections(lines, mask) {
  const sections = new Map();
  let current = null;
  lines.forEach((line, i) => {
    const m = mask[i] ? null : /^##\s+(.+)$/.exec(line);
    if (m) {
      current = { lines: [], mask: [] };
      sections.set(m[1].trim(), current);
    } else if (current) {
      current.lines.push(line);
      current.mask.push(mask[i]);
    }
  });
  return (title) => {
    for (const [name, body] of sections) if (name.toLowerCase() === title.toLowerCase()) return body;
    return { lines: [], mask: [] };
  };
}

function maskComments(text) {
  return text.replace(/<!--[\s\S]*?(-->|$)/g, (c) => c.replace(/[^\n]/g, ' '));
}

// The body of the delta's `## Purpose`, or '' when it has no prose.
function deltaPurpose(lines) {
  const masked = maskComments(lines.join('\n')).split('\n');
  const mask = fenceMask(masked);
  const start = masked.findIndex((l, i) => !mask[i] && /^##\s+Purpose\s*$/i.test(l));
  if (start === -1) return '';
  let end = masked.findIndex((l, i) => i > start && !mask[i] && SECTION.test(l));
  if (end === -1) end = masked.length;
  const prose = masked.slice(start + 1, end).filter((l, i) => !mask[start + 1 + i]).join('').trim();
  return prose ? tidy(lines.slice(start + 1, end)) : '';
}

function parseDelta(text) {
  const lines = normalizeText(text).split('\n');
  const mask = fenceMask(lines);
  const section = deltaSections(lines, mask);
  const blocks = (title) => {
    const s = section(title);
    return splitRequirements(s.lines, s.mask).blocks;
  };
  const removed = [];
  const rm = section('REMOVED Requirements');
  rm.lines.forEach((line, i) => {
    if (rm.mask[i]) return;
    const m = REQUIREMENT.exec(line) || /^\s*-\s*`?###\s*Requirement:\s*(.+?)`?\s*$/.exec(line);
    if (m) removed.push(m[1].trim());
  });
  const renamed = [];
  const rn = section('RENAMED Requirements');
  let from = null;
  let to = null;
  rn.lines.forEach((line, i) => {
    if (rn.mask[i]) return;
    const m = /^\s*-?\s*(FROM|TO):\s*`?###\s*Requirement:\s*(.+?)`?\s*$/.exec(line);
    if (!m) return;
    if (m[1] === 'FROM') from = m[2].trim();
    else to = m[2].trim();
    if (from && to) {
      renamed.push({ from, to });
      from = null;
      to = null;
    }
  });
  return {
    added: blocks('ADDED Requirements'),
    modified: blocks('MODIFIED Requirements'),
    removed,
    renamed,
    purpose: deltaPurpose(lines),
  };
}

function hasOperations(delta) {
  return delta.added.length + delta.modified.length + delta.removed.length + delta.renamed.length > 0;
}

// Applies one delta to a spec's parts, as `openspec archive` would, in its
// order. A step that is already done is a no-op. Returns { parts } or { error }.
function applyDelta(parts, delta) {
  const out = new Map(parts);
  const key = (name) => 'req:' + name;
  for (const { from, to } of delta.renamed) {
    if (!out.has(key(from))) {
      if (out.has(key(to))) continue;
      return { error: 'RENAMED source is missing: ' + from };
    }
    if (out.has(key(to))) return { error: 'RENAMED target already exists: ' + to };
    const lines = out.get(key(from)).split('\n');
    out.delete(key(from));
    out.set(key(to), requirementBlock(to, lines));
  }
  for (const name of delta.removed) out.delete(key(name));
  for (const block of delta.modified) {
    if (!out.has(key(block.name))) return { error: 'MODIFIED requirement is missing: ' + block.name };
    out.set(key(block.name), block.raw);
  }
  for (const block of delta.added) {
    if (out.has(key(block.name)) && out.get(key(block.name)) !== block.raw) {
      return { error: 'ADDED requirement already exists: ' + block.name };
    }
    out.set(key(block.name), block.raw);
  }
  return { parts: out };
}

function applyAll(parts, deltas) {
  let current = parts;
  for (const delta of deltas) {
    const r = applyDelta(current, delta);
    if (r.error) return r;
    current = r.parts;
  }
  return { parts: current };
}

// Three-way merge of the reviewed change and the current base, part by part.
function mergeParts(b0, r, b1) {
  const merged = new Map();
  for (const k of new Set([...b0.keys(), ...r.keys(), ...b1.keys()])) {
    let value;
    if (r.get(k) === b0.get(k)) value = b1.get(k);
    else if (b1.get(k) === b0.get(k) || b1.get(k) === r.get(k)) value = r.get(k);
    else return { error: 'the base and the reviewed change altered the same part: ' + k };
    if (value !== undefined) merged.set(k, value);
  }
  return { parts: merged };
}

function sameParts(a, b) {
  if (a.size !== b.size) return false;
  for (const [k, v] of a) if (b.get(k) !== v) return false;
  return true;
}

// A MODIFIED, REMOVED or renamed-from requirement replaces whatever the base
// holds, so a base change to one since the review was never reviewed, unless
// the base already holds the reviewed text. This also applies when the deltas
// are not applied (a non-openspec provider): refusing is the safe side.
function baseChangedUnderDelta(b0, r, b1, deltas) {
  const reviewed = applyAll(r, deltas);
  for (const delta of deltas) {
    const names = delta.modified.map((b) => b.name).concat(delta.removed, delta.renamed.map((p) => p.from));
    for (const name of names) {
      const k = 'req:' + name;
      if (b1.get(k) === b0.get(k) || b1.get(k) === r.get(k)) continue;
      if (reviewed.parts && b1.get(k) === reviewed.parts.get(k)) continue;
      return true;
    }
  }
  return false;
}

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// The one edit allowed on a spec the archive created: its placeholder Purpose
// replaced by a single paragraph. A delta that carries a Purpose must be kept.
function purposeAllowed(head, capability, deltas) {
  const m = /^(.*)\n\n?## Purpose\n\n?([\s\S]*)$/.exec(head);
  if (!m || m[1] !== '# ' + capability + ' Specification') return false;
  const body = m[2];
  if (deltas.some((d) => new RegExp('^TBD - created by archiving change ' + escapeRegex(d.change)
    + '\\. Update Purpose after archive\\.$').test(body))) return true;
  const carried = deltas.map((d) => d.purpose).filter(Boolean)[0];
  if (carried) return body === carried;
  return body !== '' && body.split('\n').every((line) => line !== ''
    && !/^\s{0,3}(#|=+\s*$|-+\s*$)/.test(line)
    && !/^\s*(```|~~~)/.test(line)
    && !/<!--|<h[1-6]\b/i.test(line));
}

// Is `headText` what the reviewed spec and `deltas` (in archive order, each
// with its change name) give over the current base? `requireApplied` is false
// for a provider whose archive step does not write binding specs.
function judgeSpec({ b0Text, rText, b1Text, headText, deltas, capability, requireApplied }) {
  const parsed = [b0Text, rText, b1Text, headText].map(parseSpec);
  if (parsed.some((p) => p.error)) return false;
  const [b0, r, b1, head] = parsed.map((p) => p.parts);
  const merged = mergeParts(b0, r, b1);
  if (merged.error) return false;
  const expected = merged.parts;
  if (!deltas.length) return sameParts(head, expected);
  if (baseChangedUnderDelta(b0, r, b1, deltas)) return false;
  if (!requireApplied && sameParts(head, expected)) return true;

  const isNew = !expected.has('file');
  const before = new Map(expected);
  if (isNew) {
    before.set('file', 'present');
    before.set('preamble', '');
    before.set('after', '');
    before.set('head', '');
  }
  const applied = applyAll(before, deltas);
  if (applied.error) return false;
  const want = applied.parts;
  const emptied = deltas.some((d) => d.removed.length) && ![...want.keys()].some((k) => k.startsWith('req:'));
  if (emptied && !head.has('file')) return true;
  if (isNew) {
    if (!head.has('head') || !purposeAllowed(head.get('head'), capability, deltas)) return false;
    want.set('head', head.get('head'));
  }
  return sameParts(head, want);
}

function gitRunner(repo) {
  const env = {};
  Object.keys(process.env).forEach((k) => { if (!k.startsWith('GIT_')) env[k] = process.env[k]; });
  return (args) => execFileSync('git', ['-C', repo, '--literal-pathspecs'].concat(args),
    { env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
}

// path -> { mode, sha } for everything under `root` at `rev`.
function tree(git, rev, root) {
  const out = new Map();
  for (const entry of git(['ls-tree', '-r', '-z', '--full-tree', rev, '--', root]).split('\0')) {
    if (!entry) continue;
    const tab = entry.indexOf('\t');
    const [mode, , sha] = entry.slice(0, tab).split(' ');
    out.set(entry.slice(tab + 1), { mode, sha });
  }
  return out;
}

function sameEntry(a, b) {
  return a === b || Boolean(a && b && a.mode === b.mode && a.sha === b.sha);
}

function requireAppliedBy(configFile) {
  try {
    const cfg = JSON.parse(fs.readFileSync(configFile, 'utf8'));
    return ((cfg.specProvider && cfg.specProvider.kind) || 'none') === 'openspec';
  } catch {
    return true;
  }
}

// The stale spec paths among `paths` (and the binding specs that the deltas
// archived since the review target).
function staleSpecPaths({ git, root, reviewed, head, baseReviewed, baseHead, paths, requireApplied }) {
  const prefix = root.replace(/^(\.\/)+/, '').replace(/\/+$/, '') + '/';
  const relative = (p) => (p.startsWith(prefix) ? p.slice(prefix.length) : null);
  const bindingOf = (p) => {
    const m = /^specs\/(.+)$/.exec(relative(p) || '');
    return m ? m[1] : null;
  };
  const isDelta = (p) => bindingOf(p) === null
    && /^(?:changes\/)?(?:archive\/)?[^/]+\/specs\/.+$/.test(relative(p) || '');
  const bindings = new Set(paths.filter((p) => bindingOf(p) !== null));
  const deltaPaths = paths.filter(isDelta);
  if (!bindings.size && !deltaPaths.length) return [];

  const at = {};
  [['r', reviewed], ['h', head], ['b0', baseReviewed], ['b1', baseHead]]
    .forEach(([k, rev]) => { at[k] = tree(git, rev, prefix.slice(0, -1)); });
  const read = (entry) => (entry ? git(['cat-file', 'blob', entry.sha]) : null);

  const stale = new Set();
  const targets = new Set();
  const moved = [];
  const unmoved = [];
  for (const p of deltaPaths) {
    const was = at.r.get(p);
    if (sameEntry(was, at.h.get(p))) continue;
    const m = /^changes\/([^/]+)\/specs\/(.+)$/.exec(relative(p));
    let target;
    if (m && m[1] !== 'archive' && was && !at.h.has(p)) {
      const ends = new RegExp('/(\\d{4}-\\d{2}-\\d{2}-)?' + escapeRegex(m[1]) + '/specs/' + escapeRegex(m[2]) + '$');
      target = [...at.h.keys()].find((t) => ends.test(t) && bindingOf(t) === null && !targets.has(t)
        && sameEntry(was, at.h.get(t)) && !sameEntry(was, at.r.get(t)));
    }
    if (target) {
      targets.add(target);
      moved.push({ change: m[1], rel: m[2], entry: was });
    } else {
      unmoved.push(p);
    }
  }
  unmoved.filter((p) => !targets.has(p)).forEach((p) => stale.add(p));

  // Only a spec.md is ever applied, and only one with an operation.
  const deltasFor = new Map();
  moved.sort((a, b) => (a.change < b.change ? -1 : 1));
  for (const { change, rel, entry } of moved) {
    const m = /^(.+)\/spec\.md$/.exec(rel);
    if (!m) continue;
    const delta = parseDelta(read(entry));
    if (!hasOperations(delta)) continue;
    const binding = prefix + 'specs/' + rel;
    bindings.add(binding);
    if (!deltasFor.has(binding)) deltasFor.set(binding, []);
    deltasFor.get(binding).push(Object.assign({ change }, delta));
  }

  for (const p of bindings) {
    const deltas = deltasFor.get(p) || [];
    // Nothing to apply and no difference to explain: nothing to parse.
    if (!deltas.length && sameEntry(at.r.get(p), at.b0.get(p)) && sameEntry(at.h.get(p), at.b1.get(p))) continue;
    const ok = judgeSpec({
      b0Text: read(at.b0.get(p)),
      rText: read(at.r.get(p)),
      b1Text: read(at.b1.get(p)),
      headText: read(at.h.get(p)),
      deltas,
      capability: bindingOf(p).replace(/\/spec\.md$/, ''),
      requireApplied,
    });
    if (!ok) stale.add(p);
  }
  return [...stale].sort();
}

function cli(argv) {
  const [repo, root, reviewed, head, baseReviewed, baseHead, listFile, config] = argv;
  if (!config) throw new Error('usage: spec-review.cjs <repo> <root> <reviewed> <head> <base-of-reviewed> <base-of-head> <paths file> <config>');
  const stale = staleSpecPaths({
    git: gitRunner(repo),
    root,
    reviewed,
    head,
    baseReviewed,
    baseHead,
    paths: fs.readFileSync(listFile, 'utf8').split('\0').filter(Boolean),
    requireApplied: requireAppliedBy(config),
  });
  stale.forEach((p) => process.stdout.write(p + '\n'));
}

if (require.main === module) {
  try {
    cli(process.argv.slice(2));
  } catch (e) {
    process.stdout.write(String((e && e.message) || e).split('\n')[0] + '\n');
    process.exitCode = 1;
  }
}

module.exports = { parseSpec, parseDelta, applyDelta, mergeParts, judgeSpec, staleSpecPaths };
