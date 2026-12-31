'use strict';

// CON-369: no shipped shell file pipes into a quiet grep. grep -q stops at the
// first match; under `pipefail` the writer's broken pipe then turns "found"
// into "not found" once the text is long. Use a here-string
// (grep -q ... <<< "$text") or a `case` on the text.
//
// Not seen: a pipe followed by a trailing comment; grep behind a variable,
// alias, function or another wrapper; a group, subshell or `while` after the
// pipe; `eval` strings and shell inside other files; other early-exit readers
// (head, grep -m or -l, awk ... exit); GREP_OPTIONS.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');

// A single `|` or `|&` (never `||`), then grep, egrep or fgrep.
const PIPE_GREP = /(?<!\|)\|(?!\|)&?\s*(?:(?:[A-Za-z_]\w*=(?:"[^"]*"|'[^']*'|[^\s"']*)|command|env)\s+)*\\?(?:[^\s|;&]*\/)?[ef]?grep(?![\w-])/;
const QUIET = /\s(?:-[A-Za-z]*q[A-Za-z]*|--quiet|--silent)(?![\w-])/;

// The 1-based numbers of the lines on which a pipe into a quiet grep starts.
function findQuietPipes(text) {
  const found = [];
  let joined = '';
  let start = 0;
  text.split('\n').forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    if (!joined) start = i + 1;
    if (line.endsWith('\\')) { joined += `${line.slice(0, -1)} `; return; }
    if (line.endsWith('|') || line.endsWith('|&')) { joined += `${line} `; return; }
    joined += line;
    const pipe = PIPE_GREP.exec(joined);
    if (pipe && QUIET.test(joined.slice(pipe.index + pipe[0].length))) found.push(start);
    joined = '';
  });
  return found;
}

function walk(full) {
  if (!fs.statSync(full).isDirectory()) return [full];
  return fs.readdirSync(full).flatMap((name) => walk(path.join(full, name)));
}

function shippedShell() {
  const { files } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  return files.flatMap((entry) => walk(path.join(root, entry)))
    .filter((file) => file.endsWith('.sh')
      || /^#!\s*\S*\/(?:env\s+)?(?:ba)?sh\b/.test(fs.readFileSync(file, 'utf8').split('\n', 1)[0]));
}

test('the rule flags a pipe into a quiet grep', () => {
  for (const code of [
    'printf x | grep -q x',
    'printf x | grep -qxF -- "$1"',
    'printf x |\n  grep -qx x',
    'printf x |& grep -q x',
    'printf x \\\n  | grep -q x',
    'printf x |\n  # why\n\n  grep -q x',
    'printf x | LC_ALL=C grep -q x',
    'printf x | egrep -q x',
    'printf x | fgrep -q x',
    'printf x | command grep -q x',
    'printf x | env grep -q x',
    'printf x | \\grep -q x',
    'printf x | /bin/grep -q x',
    'printf x | grep -e x -q',
    'printf x | grep --quiet x',
    'printf x | grep --silent x',
    'if a && printf x | grep -q x; then :; fi',
  ]) assert.strictEqual(findQuietPipes(code).length, 1, JSON.stringify(code));
});

test('the rule does not flag other uses of grep', () => {
  for (const code of [
    'a || grep -q x file',
    'a ||\n  grep -q x file',
    'grep -q x <<< "$text"',
    'grep -q x file',
    'printf x | grep -c .',
    '# printf x | grep -q x',
  ]) assert.deepStrictEqual(findQuietPipes(code), [], JSON.stringify(code));
});

test('no shipped shell file pipes into a quiet grep', () => {
  const files = shippedShell();
  // An empty or shrunken list must not pass.
  assert.ok(files.length >= 40, `only ${files.length} shipped shell files were found`);
  const found = files.flatMap((file) => findQuietPipes(fs.readFileSync(file, 'utf8'))
    .map((line) => `${path.relative(root, file)}:${line}`));
  assert.deepStrictEqual(found, []);
});
