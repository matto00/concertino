'use strict';
// CON-332: one ticket definition, rendered per provider and follow-up policy,
// pointed to by the orchestrator and the fleet-driver skill.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { mkTmpDir } = require('./support/tmp');

const ROOT = path.resolve(__dirname, '..');
const COMMAND = '.claude/commands/concertino-ticket.md';
const REFERENCE = '.concertino/ticket.md';
const POLICY = { parkedLabel: 'parked', neverParkLabels: ['Bug'] };
const WITH_POLICY = { followUpLabel: 'Follow-up', followUpPolicy: POLICY };
const MANIFEST = 'scripts/concertino/.instrumentation-manifest.json';

const concertino = (args) => spawnSync(process.execPath, [path.join(ROOT, 'bin', 'concertino')].concat(args), {
  encoding: 'utf8', env: Object.assign({}, process.env, { NO_COLOR: '1' }),
});
const at = (dir) => ['--out=' + dir, '--config=' + path.join(dir, 'concertino.config.json')];
const rd = (dir, rel) => fs.readFileSync(path.join(dir, rel), 'utf8');
const has = (dir, rel) => fs.existsSync(path.join(dir, rel));

function project(kind, tp, over) {
  const dir = mkTmpDir('ticket-command-');
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'examples', 'generic.json'), 'utf8'));
  delete cfg.$schema;
  cfg.harnesses = ['claude-code', 'codex', 'opencode'];
  cfg.ticketProvider = Object.assign({ kind, idExample: 'ABC-1' }, tp);
  Object.assign(cfg, over);
  fs.writeFileSync(path.join(dir, 'concertino.config.json'), JSON.stringify(cfg));
  return dir;
}
function sync(dir, extra) { return concertino(['sync'].concat(at(dir), extra || [])); }
function render(kind, tp, over) {
  const dir = project(kind, tp, over);
  const r = sync(dir);
  assert.equal(r.status, 0, r.stderr);
  return dir;
}
// The body without the marker and, for the command, its frontmatter.
const body = (text) => text.startsWith('---\n')
  ? text.slice(text.indexOf('\n---\n', 4) + 5)
  : text.slice(text.indexOf('\n') + 1);
function standalone(dir, harnessDir) {
  const t = rd(dir, harnessDir + '/concertino-orchestrator.md');
  const from = t.indexOf('- **`standalone`** — ');
  const to = t.indexOf('- **`fold-in`** — ', from);
  assert.ok(from > 0 && to > from, 'standalone step found');
  return t.slice(from, to);
}

const RENDERS = {};
for (const kind of ['linear', 'github', 'local']) {
  RENDERS[kind] = render(kind);
  RENDERS[kind + '+label'] = render(kind, { followUpLabel: 'Follow-up' });
}
for (const kind of ['linear', 'github']) RENDERS[kind + '+policy'] = render(kind, WITH_POLICY);

test('both files are written with the marker, one body, no placeholder, under 1300 words', () => {
  for (const [name, dir] of Object.entries(RENDERS)) {
    const command = rd(dir, COMMAND);
    const reference = rd(dir, REFERENCE);
    for (const t of [command, reference]) {
      assert.match(t, /concertino:sync v[\d.]+ — do not edit by hand\. Source: core\/commands\/ticket\.md/, name);
      assert.doesNotMatch(t, /\{\{|\bundefined\b/, name);
    }
    assert.equal(body(command), body(reference), name);
    assert.match(command, /^---\n[^]*?\nargument-hint: /, name);
    const words = command.split(/\s+/).filter(Boolean).length;
    assert.ok(words < 1300, name + ' has ' + words + ' words');
  }
});

test('sync writes no Codex or OpenCode copy, and nothing without claude-code', () => {
  const dir = RENDERS.linear;
  for (const rel of ['.codex/prompts/concertino-ticket.md', '.opencode/commands/concertino-ticket.md']) {
    assert.equal(has(dir, rel), false, rel);
  }
  const other = render('linear', {}, { harnesses: ['codex', 'opencode'] });
  assert.equal(has(other, COMMAND), false);
  assert.equal(has(other, REFERENCE), false);
});

test('parts, rules and three examples with the fixed part names', () => {
  const t = rd(RENDERS.linear, REFERENCE);
  for (const part of ['First line', '**Why:**', '**Done when**', '**Must not**', '**Decide:**', '**Surfaces:**', '**Check:**', 'Agent notes']) {
    assert.ok(t.includes('| ' + (part.startsWith('*') ? '`' + part + '`' : part)), part);
  }
  const examples = t.match(/```markdown\n[^]*?\n```/g);
  assert.equal(examples.length, 3);
  for (const e of examples) {
    for (const part of ['**Why:** ', '**Done when**\n- ', '**Decide:** ', '**Surfaces:** ']) assert.ok(e.includes(part), part);
  }
  assert.match(t, /edits the body/);
  assert.match(t, /`Decide` is `none` before pickup/);
  assert.match(t, /One outcome per ticket/);
  assert.match(t, /a plan may differ from the notes, never from `Done when` or `Must not`/);
});

test('filing rules: duplicates, questions, epic, origin, priority, read back', () => {
  for (const [name, dir] of Object.entries(RENDERS)) {
    const t = rd(dir, REFERENCE);
    for (const needle of ['**Duplicates.**', 'A clear ticket: none. Otherwise at most three', 'create nothing until the owner confirms',
      '**Original work:**', '**Follow-up:**', '**Scope addition:**', 'scope-addition label, if it has one; invent none',
      'origin_kind: followup', 'origin_ticket', 'unclear, Medium', 'with no Medium default', 'a minor finding', '**Read back**',
      'no input argument, no questions and no epic confirmation']) {
      assert.ok(t.includes(needle), name + ': ' + needle);
    }
  }
});

test('a spinoff that names no ticket may be asked about, and a follow-up needs one', () => {
  for (const [name, dir] of Object.entries(RENDERS)) {
    const t = rd(dir, REFERENCE);
    assert.match(t, /\*\*Questions\.\*\*[^\n]*reads like a spinoff and names no ticket/, name);
    assert.match(t, /\*\*Follow-up:\*\* found while working ticket X \(required\)/, name);
  }
});

test('each provider names only its own way to file', () => {
  const linear = rd(RENDERS.linear, REFERENCE);
  for (const tool of ['SearchEntities', 'CreateIssue', 'RetrieveEntities']) assert.ok(linear.includes('mcp__linear__' + tool), tool);
  assert.match(linear, /isRelatedTo/);
  assert.match(linear, />>> Agent notes \(as of/);
  assert.match(linear, /before the Agent notes block, never inside it/);
  assert.doesNotMatch(linear, /gh issue|next-ticket-id/);
  const github = rd(RENDERS.github, REFERENCE);
  for (const needle of ['gh issue list', 'gh issue create', '--body-file <path>', "--title '<title>'", "as `'\\''`", "--label '\"a,b\"'",
    'gh issue view "<number>"', 'no priority field', '#<its number>', 'Blocked by: #<n>', '<details><summary>Agent notes (as of',
    'before the Agent notes block, never inside it']) assert.ok(github.includes(needle), needle);
  const local = rd(RENDERS.local, REFERENCE);
  for (const needle of ['next-ticket-id.sh tickets/', 'state: backlog', 'two frontmatter lines', 'blockedBy', 'priority: <n>', '## Agent notes (as of']) {
    assert.ok(local.includes(needle), needle);
  }
  for (const t of [github, local]) assert.doesNotMatch(t, /mcp__|CreateIssue|isRelatedTo|Linear/);
});

test('free text in a shell command has its rule: search words and label names', () => {
  const quote = "`'\\''`";
  for (const [name, dir] of Object.entries(RENDERS)) {
    const t = rd(dir, REFERENCE);
    if (name.startsWith('github')) {
      const search = t.split('\n').find((l) => l.includes("gh issue list --search '<words>'"));
      assert.match(search, /only letters, digits, spaces and hyphens, everything else left out/, name);
      assert.ok(t.includes("`--label '<name>'` for each label"), name);
      assert.ok(t.includes('inside the title or a label name as ' + quote), name);
      assert.doesNotMatch(t, /label "<name>"/, name);
    }
    if (name.endsWith('+policy')) {
      const step = t.split('\n').find((l) => l.includes('follow-up-policy.cjs labels priority='));
      assert.ok(step.includes("labels='<JSON array of the other labels>'"), name);
      assert.ok(step.includes('inside a label name as ' + quote), name);
    }
  }
  const correction = rd(RENDERS['github+policy'], REFERENCE);
  for (const needle of ["--add-label '<name>'", "--remove-label '<name>'"]) assert.ok(correction.includes(needle), needle);
});

test('the follow-up label is named when set and none is invented when unset', () => {
  assert.ok(rd(RENDERS['linear+label'], REFERENCE).includes('labels: [{"name": "Follow-up"}]'));
  assert.ok(rd(RENDERS['github+label'], REFERENCE).includes("--label 'Follow-up'"));
  assert.ok(rd(RENDERS['local+label'], REFERENCE).includes('labels: ["Follow-up"]'));
  for (const kind of ['linear', 'github', 'local']) {
    assert.match(rd(RENDERS[kind], REFERENCE), /No follow-up label is configured: invent none/, kind);
  }
});

test('the policy commands are named only with a policy', () => {
  for (const kind of ['linear', 'github']) {
    const t = rd(RENDERS[kind + '+policy'], REFERENCE);
    assert.match(t, /follow-up-policy\.cjs labels priority=/);
    assert.match(t, kind === 'github' ? /follow-up-policy\.cjs check "#<number>" priority=/ : /follow-up-policy\.cjs check "<new ticket id>"/);
    assert.match(t, /\*\*no parent\*\*/);
    assert.match(t, /priority none or low, unless it carries `Bug`/);
    assert.match(t, /Never remove `parked`/);
  }
  for (const name of ['linear', 'linear+label', 'github', 'github+label', 'local', 'local+label']) {
    assert.doesNotMatch(rd(RENDERS[name], REFERENCE), /follow-up-policy/, name);
  }
});

test('the follow-up path names the policy steps only with a policy', () => {
  for (const [name, dir] of Object.entries(RENDERS)) {
    const t = rd(dir, REFERENCE);
    const from = t.indexOf('\n## Follow-ups from a run\n');
    const to = t.indexOf('\n## ', from + 1);
    assert.ok(from > 0 && to > from, name + ': section found');
    const section = t.slice(from, to);
    if (name.endsWith('+policy')) {
      assert.match(section, /Follow-up policy": its `labels` step before you create, its `check` after/, name);
    } else assert.doesNotMatch(section, /Follow-up policy/, name);
  }
});

test('a document bound to ticket is listed', () => {
  const dir = render('linear', {}, { canonicalDocs: [{ path: 'docs/tickets.md', bindTo: ['ticket'] }] });
  assert.match(rd(dir, COMMAND), /## This project's ticket rules[^]*`docs\/tickets\.md`/);
  assert.doesNotMatch(rd(dir, '.claude/agents/concertino-orchestrator.md'), /docs\/tickets\.md/);
  assert.match(rd(RENDERS.linear, COMMAND), /## This project's ticket rules[^]*\(none configured\)/);
});

test('validate accepts a ticket binding and warns when nothing renders it', () => {
  const docs = { canonicalDocs: [{ path: 'concertino.config.json', bindTo: ['ticket'] }] };
  const yes = concertino(['validate'].concat(at(project('linear', {}, docs))));
  assert.equal(yes.status, 0, yes.stdout);
  assert.doesNotMatch(yes.stdout + yes.stderr, /renders nowhere/);
  const no = concertino(['validate'].concat(at(project('linear', {}, Object.assign({ harnesses: ['codex'] }, docs)))));
  assert.equal(no.status, 0, no.stdout);
  assert.match(no.stdout + no.stderr, /bound to "ticket", which renders nowhere/);
  const schema = JSON.parse(rd(ROOT, 'config/concertino.schema.json'));
  assert.ok(schema.properties.canonicalDocs.items.properties.bindTo.items.enum.includes('ticket'));
});

test('a hand-written command is left alone, reported, not listed, and the rules still reach the orchestrator', () => {
  const dir = project('linear', WITH_POLICY);
  assert.equal(sync(dir).status, 0);
  assert.ok(JSON.parse(rd(dir, MANIFEST).replace(/^\/\/.*\n/, '')).rendered.includes(COMMAND));
  const mine = '# My own ticket command\n';
  fs.writeFileSync(path.join(dir, COMMAND), mine);
  for (const extra of [[], ['--harness=codex']]) {
    const r = sync(dir, extra);
    assert.equal(r.status, extra.length ? 0 : 1, r.stdout + r.stderr);
    if (!extra.length) assert.match(r.stderr, /concertino-ticket\.md was written by hand/);
    assert.equal(rd(dir, COMMAND), mine);
    const rendered = JSON.parse(rd(dir, MANIFEST)).rendered;
    assert.equal(rendered.includes(COMMAND), false);
    assert.ok(rendered.includes(REFERENCE));
  }
  const reference = rd(dir, REFERENCE);
  for (const needle of ['origin_kind: followup', 'origin_ticket', 'follow-up-policy.cjs labels', 'follow-up-policy.cjs check']) {
    assert.ok(reference.includes(needle), needle);
  }
  assert.match(standalone(dir, '.claude/agents'), /`\.concertino\/ticket\.md`/);
  const d = concertino(['diff'].concat(at(dir)));
  assert.match(d.stdout, /concertino-ticket\.md.*written by hand.*sync would leave it untouched/);
});

test('diff compares both files and doctor reports them missing', () => {
  const dir = render('linear');
  assert.match(concertino(['diff'].concat(at(dir))).stdout, /0 changed.*0 new/);
  fs.appendFileSync(path.join(dir, REFERENCE), 'edited\n');
  fs.rmSync(path.join(dir, COMMAND));
  assert.match(concertino(['diff'].concat(at(dir))).stdout, /1 changed.*1 new/);
  fs.rmSync(path.join(dir, REFERENCE));
  const doc = concertino(['doctor'].concat(at(dir))).stdout;
  const line = doc.split('\n').find((l) => l.includes('not rendered:'));
  assert.ok(line && line.includes(COMMAND) && line.includes(REFERENCE), doc);
});

test('the Claude Code orchestrator points to the definition; the others keep the rules and placement', () => {
  const action = { linear: 'mcp__linear__CreateIssue', github: 'gh issue create', local: 'under `tickets/`' };
  for (const [name, dir] of Object.entries(RENDERS)) {
    const kind = name.split('+')[0];
    const claude = standalone(dir, '.claude/agents');
    for (const needle of [action[kind], '`.concertino/ticket.md`', 'Follow-ups', '`$TICKET_ID` as the origin', 'emit-event.sh ticket.filed']) {
      assert.ok(claude.includes(needle), name + ': ' + needle);
    }
    assert.doesNotMatch(claude, /\*\*Placement\.\*\*|origin_ticket: \$TICKET_ID|isRelatedTo|follow-up-policy/, name);
    assert.equal(claude.includes('ticket_id="#<number>"'), kind === 'github', name);
    for (const other of ['.codex/roles', '.opencode/agents']) {
      const step = standalone(dir, other);
      assert.match(step, /\*\*Placement\.\*\*/, name);
      assert.match(step, /origin_ticket/, name);
      assert.doesNotMatch(step, /\.concertino\/ticket\.md/, name);
    }
  }
});

test('planning binds on Done when and Must not, and older tickets have a reading', () => {
  const t = rd(RENDERS.linear, '.claude/agents/concertino-orchestrator.md').replace(/\s+/g, ' ');
  assert.match(t, /Only `Done when` \(the acceptance criteria\) and `Must not` bind the plan\./);
  assert.match(t, /acceptance criteria read as `Done when` \(none: the stated outcome\), out-of-scope and must-not lines as `Must not`/);
  assert.match(t, /An open `Decide` is an `ESCALATION`/);
});

test('the fleet-driver skill points to the definition instead of restating it', () => {
  const skill = rd(ROOT, 'skills/concertino-fleet-driver/SKILL.md');
  const section = skill.slice(skill.indexOf('\n## 17. '), skill.indexOf('\n## 18. '));
  assert.match(section, /read `\.concertino\/ticket\.md`/);
  assert.match(section, /concertino sync/);
  assert.doesNotMatch(section, /gh issue create|follow-up-policy\.cjs|isRelatedTo/);
});
