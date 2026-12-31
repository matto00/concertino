'use strict';

// A run's persisted ticket.md: where persist-evidence.sh put it under
// `<root>/.concertino/runs/<TICKET_ID>/evidence/`, and what it says. The fleet
// snapshot reads both.

const fs = require('fs');
const path = require('path');

// The first non-empty line's title, per design.md Decision 3: strips a
// leading `TICKET-ID:` token when present, but a first line that doesn't
// match the `# ...` shape at all still contributes its whole (trimmed) text
// as the title.
const TITLE_RE = /^#\s*(?:\S+:\s*)?(.+)$/;

// Any `##`-level heading — used both to detect the `## Description` section
// itself and to find where that section (or, absent one, the pre-heading
// prose fallback) ends.
const HEADING2_RE = /^##\s+(.*)$/;
const DESCRIPTION_HEADING_RE = /^##\s+description\s*$/i;

// Depth-first search under `dir` for a file literally named `filename`,
// returning its absolute path or null. Bounded to a handful of files (an
// evidence directory holds only this run's own planning/report artifacts),
// so a full walk on every snapshot is cheap.
//
// Why search rather than reconstruct the path: fix-persist-evidence-path-
// collision (CON-23) changed persist-evidence.sh to preserve `ticket.md`'s
// path relative to its own worktree top-level (e.g.
// `openspec/changes/<change>/ticket.md` for this project's openspec spec
// provider, but a project configured with a different specProvider.changeDir
// — or none at all — nests it differently). Searching finds `ticket.md`
// wherever persist-evidence.sh actually put it, regardless of spec provider.
// Safe because `ticket.md` is written exactly once per run during Planning
// (orchestrator.md Phase 1) — there is never more than one candidate.
function findFile(dir, filename) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (e) {
    return null; // missing/unreadable evidence dir — nothing to find
  }
  // Files before subdirectories: a same-level match (the common case — most
  // runs persist ticket.md at their evidence dir's own top level, or one
  // level down) resolves without descending further.
  for (const entry of entries) {
    if (entry.isFile() && entry.name === filename) return path.join(dir, entry.name);
  }
  for (const entry of entries) {
    if (entry.isDirectory()) {
      const found = findFile(path.join(dir, entry.name), filename);
      if (found) return found;
    }
  }
  return null;
}

function persistedPath(root, ticket) {
  const evidenceDir = path.join(root, '.concertino', 'runs', ticket, 'evidence');
  return findFile(evidenceDir, 'ticket.md');
}

// Parses a ticket.md's raw text into { title, description }. Never throws:
// a shape this doesn't recognise degrades to whatever it can salvage (see
// each step below), not an exception.
function parseTicketMd(content) {
  const lines = String(content == null ? '' : content).split('\n');

  let titleIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim() !== '') { titleIdx = i; break; }
  }
  // Empty/whitespace-only file: nothing to title or describe.
  if (titleIdx === -1) return { title: '', description: '' };

  const titleLine = lines[titleIdx].trim();
  const titleMatch = TITLE_RE.exec(titleLine);
  const title = (titleMatch ? titleMatch[1] : titleLine).trim();

  // Scope the description to the first `## Description` section (design.md
  // Decision 3) — never the whole remainder, so sections like `## Acceptance
  // Criteria` / `## Metadata` never bleed into it.
  let descStart = -1;
  for (let i = titleIdx + 1; i < lines.length; i++) {
    if (DESCRIPTION_HEADING_RE.test(lines[i].trim())) {
      descStart = i + 1;
      break;
    }
  }

  if (descStart !== -1) {
    let descEnd = lines.length;
    for (let i = descStart; i < lines.length; i++) {
      if (HEADING2_RE.test(lines[i].trim())) { descEnd = i; break; }
    }
    return { title, description: lines.slice(descStart, descEnd).join('\n').trim() };
  }

  // No `## Description` heading at all — only possible for a ticket.md that
  // predates this change's convention (task 5.1 makes the heading mandatory
  // going forward). Fall back to the prose between the title and the first
  // `##` heading found (or the whole remainder, if there are none).
  let fallbackEnd = lines.length;
  for (let i = titleIdx + 1; i < lines.length; i++) {
    if (HEADING2_RE.test(lines[i].trim())) { fallbackEnd = i; break; }
  }
  return { title, description: lines.slice(titleIdx + 1, fallbackEnd).join('\n').trim() };
}

module.exports = { parseTicketMd, persistedPath };
