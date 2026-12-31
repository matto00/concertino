'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { parseTicketMd, persistedPath } = require('../lib/ui/ticket-text');
const { mkTmpDir } = require('./support/tmp');

test('persistedPath finds a flat evidence/ticket.md, and null when there is none', () => {
  const root = mkTmpDir('concertino-ticket-text-');
  assert.equal(persistedPath(root, 'CON-1'), null);
  const dir = path.join(root, '.concertino', 'runs', 'CON-1', 'evidence');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'ticket.md'), '# CON-1: T\n', 'utf8');
  assert.equal(persistedPath(root, 'CON-1'), path.join(dir, 'ticket.md'));
});

// --- title parsing ----------------------------------------------------------

test('parses a well-formed "# CON-1: Some Title" first line', () => {
  assert.equal(parseTicketMd('# CON-5: Some Title\n\n## Description\n\nbody\n').title, 'Some Title');
});

test('a first line that does not match the # heading shape at all uses the raw line as title', () => {
  assert.equal(parseTicketMd('Not a heading at all\n\n## Description\n\nbody\n').title, 'Not a heading at all');
});

// --- description scoping -----------------------------------------------------

test('description is scoped to ## Description, excluding later sections', () => {
  const content = [
    '# CON-8: A ticket with many sections',
    '',
    '## Description',
    '',
    'This is the real description.',
    'It spans multiple lines.',
    '',
    '## Acceptance Criteria',
    '',
    '* first criterion',
    '* second criterion',
    '',
    '## Metadata',
    '',
    '- Priority: High',
    '- URL: https://example.com',
  ].join('\n');
  const result = parseTicketMd(content);
  assert.match(result.description, /This is the real description\./);
  assert.match(result.description, /It spans multiple lines\./);
  assert.doesNotMatch(result.description, /Acceptance Criteria/);
  assert.doesNotMatch(result.description, /Priority: High/);
  assert.doesNotMatch(result.description, /Metadata/);
});

test('description falls back to pre-first-heading prose when there is no ## Description heading', () => {
  const result = parseTicketMd([
    '# CON-9: An old-convention ticket',
    '',
    'Some intro prose written before the Description convention existed.',
    '',
    '## Acceptance Criteria',
    '',
    '* something',
  ].join('\n'));
  assert.match(result.description, /Some intro prose written before/);
  assert.doesNotMatch(result.description, /Acceptance Criteria/);
});

test('description falls back to the whole remainder when there are no ## headings at all', () => {
  const result = parseTicketMd('# CON-10: No sections here\n\nJust one paragraph, nothing else.');
  assert.match(result.description, /Just one paragraph, nothing else\./);
});

test('an empty or whitespace-only file has a blank title and description', () => {
  assert.deepEqual(parseTicketMd('   \n\n  \n'), { title: '', description: '' });
});

// --- real persist-evidence.sh integration (CON-23 regression) --------------
//
// persist-evidence.sh nests a real ticket.md under its source's
// worktree-relative directory, never flat, so this runs the REAL script and
// reads its REAL output.
test('finds a ticket.md persisted by the real persist-evidence.sh at its actual (nested) destination', () => {
  const repo = mkTmpDir('concertino-ticket-text-real-');
  execFileSync('git', ['init', '-q'], { cwd: repo });
  execFileSync('git', ['commit', '-q', '--allow-empty', '-m', 'init'], { cwd: repo });

  const changeDir = path.join(repo, 'openspec', 'changes', 'some-change');
  fs.mkdirSync(changeDir, { recursive: true });
  const content = [
    '# CON-99: A real ticket',
    '',
    '## Description',
    '',
    'Body persisted by the real script under test.',
  ].join('\n');
  fs.writeFileSync(path.join(changeDir, 'ticket.md'), content, 'utf8');

  const scriptPath = path.join(__dirname, '..', 'core', 'scripts', 'persist-evidence.sh');
  const out = execFileSync(scriptPath, ['CON-99', path.join(changeDir, 'ticket.md')], {
    cwd: repo,
    encoding: 'utf8',
  });
  assert.match(out, /^READY ref=/);

  const found = persistedPath(repo, 'CON-99');
  assert.ok(found, 'persistedPath should have found the persisted file');
  assert.notEqual(found, path.join(repo, '.concertino', 'runs', 'CON-99', 'evidence', 'ticket.md'));
  assert.deepEqual(parseTicketMd(fs.readFileSync(found, 'utf8')), {
    title: 'A real ticket',
    description: 'Body persisted by the real script under test.',
  });
});
