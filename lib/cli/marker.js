'use strict';

// CON-137: the do-not-edit marker on every file `concertino sync` owns outright.
//
// This is the one definition of "the render of this file": sync writes through
// it, and doctor, diff and the rendered-drift test compare against it. The
// marker is added at write time, so the sources under core/ and adapters/ stay
// clean and each marker names the file it was really rendered from.
//
// Not marked: files that keep the project's own content (settings.json,
// AGENTS.md, config.toml, opencode.json), .codex/hooks.json (the harness owns
// its schema), and the workflow-state template (it is copied by hand into live
// state files). The OpenCode guard plugin carries its own marker line, built in
// agent-guard.js, because its first line is how sync recognises it.

const fs = require('fs');
const path = require('path');

const { VERSION, dim, exists, noteRendered } = require('./shared');

// The token every marker starts with. `upgrade` reads the version out of it.
function markerText(source) {
  return 'concertino:sync v' + VERSION + ' — do not edit by hand. Source: ' + source
    + ' (the next sync overwrites local edits)';
}

// The bare version line the emitters write (and `eject` keeps). The full marker
// takes its place, so no rendered file carries both.
const VERSION_LINE_RE = /^# concertino:sync v[\d.]+\r?\n/m;

const SLASH_COMMENT = ['.js', '.cjs', '.mjs'];
const HASH_COMMENT = ['.sh', '.toml', '.env'];

// Returns `content` marked for the file `dest`, whose format its name gives.
// An unknown format throws: a new kind of rendered file needs a placement rule.
function markRendered(content, dest, source) {
  const text = markerText(source);
  const ext = path.extname(dest) || path.basename(dest);

  if (ext === '.json') {
    const rest = content.slice(content.indexOf('{') + 1);
    const empty = /^\s*\}/.test(rest);
    return '{\n  "_generated": ' + JSON.stringify(text) + (empty ? '\n' : ',')
      + (empty ? rest.replace(/^\s+/, '') : rest);
  }

  if (ext === '.md') {
    // Frontmatter must stay at the first byte, so the marker goes inside it.
    const open = /^---\r?\n/.exec(content);
    if (open) return open[0] + '# ' + text + '\n' + content.slice(open[0].length).replace(VERSION_LINE_RE, '');
    return '<!-- ' + text + ' -->\n' + content;
  }

  let comment;
  if (SLASH_COMMENT.includes(ext)) comment = '//';
  else if (HASH_COMMENT.includes(ext)) comment = '#';
  else throw new Error('no do-not-edit marker rule for ' + dest);
  const line = comment + ' ' + text + '\n';

  // A shebang stays on line 1.
  if (content.startsWith('#!')) {
    const end = content.indexOf('\n') + 1;
    return content.slice(0, end) + line + content.slice(end);
  }
  return line + content.replace(VERSION_LINE_RE, '');
}

// The role file a role was rendered from, as the marker names it.
function roleSource(role, out) {
  return exists(path.join(out, '.concertino', 'roles', role + '.md'))
    ? '.concertino/roles/' + role + '.md'
    : 'core/roles/' + role + '.md';
}

// A copied asset whose marker is deliberately absent.
const UNMARKED_ASSETS = ['core/workflow-state.template.md'];

// What sync writes for a copied asset: `src` read and marked for `dest`.
// `source` is the path inside the concertino repository that the marker names.
function renderedAsset(src, dest, source) {
  const content = fs.readFileSync(src, 'utf8');
  return UNMARKED_ASSETS.includes(source) ? content : markRendered(content, dest, source);
}

// copy() for a rendered asset. The destination gets the source's file mode, as
// fs.copyFileSync gave it.
function copyMarked(src, dest, source, dry) {
  if (dry) { console.log('  ' + dim('would copy') + ' ' + dest); return; }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, renderedAsset(src, dest, source));
  fs.chmodSync(dest, fs.statSync(src).mode & 0o777);
  noteRendered(dest);
}

module.exports = { markerText, markRendered, roleSource, renderedAsset, copyMarked };
