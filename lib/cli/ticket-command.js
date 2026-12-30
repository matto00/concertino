'use strict';

// CON-332: the ticket definition, core/commands/ticket.md, with the text for the
// configured provider and follow-up policy. sync writes it twice, with one body:
// the `/concertino-ticket` command, which a project may have written by hand, and
// .concertino/ticket.md, which sync owns and which agent text points to.

const path = require('path');

const { exists, read } = require('./shared');
const { renderBody } = require('./render');
const { policyOf } = require('./follow-up');
const linearTools = require('../../core/scripts/lib/linear-tools.cjs');

const SOURCE = 'core/commands/ticket.md';
const COMMAND_REL = '.claude/commands/concertino-ticket.md';
const REFERENCE_REL = '.concertino/ticket.md';
const POLICY_CMD = 'node scripts/concertino/follow-up-policy.cjs';
const HAND_WRITTEN = 'was written by hand (it has no concertino:sync marker), so sync does not overwrite it; rename it to get the command';

const FRONTMATTER = [
  '---',
  "description: File a ticket in this project's one format.",
  'argument-hint: <free-form description>',
  '---',
  '',
].join('\n');

const bt = (s) => '`' + s + '`';
const linearName = (tool) => bt(linearTools.toolName(tool));
const shellQuote = (s) => "'" + s.split("'").join("'\\''") + "'";
// gh reads a --label value as CSV, so a comma or a double quote needs CSV quotes.
const ghLabel = (s) => shellQuote(/[,"]/.test(s) ? '"' + s.split('"').join('""') + '"' : s);

const NOTES_TITLE = (sha) => 'Agent notes (as of ' + sha + ', may be stale)';
const NOTES = {
  linear: (sha, text) => '>>> ' + NOTES_TITLE(sha) + '\n' + text + '\n>>>',
  github: (sha, text) => '<details><summary>' + NOTES_TITLE(sha) + '</summary>\n\n' + text + '\n\n</details>',
  local: (sha, text) => '## ' + NOTES_TITLE(sha) + '\n' + text,
};

const NO_LABEL = 'No follow-up label is configured: invent none, and say so in your summary.';

function providerText(c, label) {
  const tp = c.ticketProvider;
  const bodyOrigin = 'two lines in the body after the parts and before the Agent notes block, never inside it (reports read them).';
  if (tp.kind === 'linear') {
    const relate = bt('relationships: [{"isRelatedTo": "<X\'s UUID, the id the read returned>"}]');
    const team = bt('team: {"key": "' + (tp.teamKey || '<the letters of your ticket ids>') + '"}');
    return {
      search: 'Search open tickets with ' + linearName(linearTools.SEARCH_TOOL) + '; with no search tool (a run\'s orchestrator has none), say in your summary that no duplicate check was run.',
      scope: 'On the create call, set `parent` to the epic and record in `relationships` that it blocks X, as the tool\'s input schema writes it.',
      originPlace: bodyOrigin,
      label: 'On the create call itself, link X with ' + relate + (label
        ? ' and set the follow-up label, ' + bt('labels: [{"name": ' + JSON.stringify(label) + '}]') + '.'
        : '. ' + NO_LABEL),
      priority: 'Set `priority: {"value": <n>}`: 0 none, 1 urgent, 2 high, 3 medium, 4 low.',
      create: 'Use ' + linearName(linearTools.TOOLS.create) + ' with ' + team + ', `title` and `description`; give labels by name. Blockers go in `relationships`, not in prose.',
      readback: 'Use ' + linearName(linearTools.TOOLS.read) + ', selecting `description`, `labels`, `priority`, `parentIssue` and `relations` under `selectByType.Issue` as its input schema writes them (without it only a summary comes back).',
    };
  }
  if (tp.kind === 'github') {
    return {
      // The words come from a ticket or a finding, so what they may hold is fixed here.
      search: 'Search open issues with `gh issue list --search \'<words>\'`, where `<words>` is a few plain words: only letters, digits, spaces and hyphens, everything else left out.',
      scope: 'Add the line `Blocked by: #<n>`, naming this issue, to the body of the issue it blocks.',
      originPlace: bodyOrigin,
      label: 'Link X in the body as `#<its number>` (the digits at the end of its id). There is no parent and no relation. ' + (label
        ? 'Pass the follow-up label, `--label ' + ghLabel(label) + '`, on the create call itself.'
        : NO_LABEL),
      priority: 'GitHub has no priority field: state the priority in your summary and invent no label for it.',
      create: 'Write the body to a file outside the repository with your file-writing tool, never on the command line, then run `gh issue create --title \'<title>\' --body-file <path>`, with one `--label \'<name>\'` for each label. In single quotes the shell expands nothing; write a single quote inside the title or a label name as `\'\\\'\'`. A label name that holds a comma needs CSV quotes inside, as `--label \'"a,b"\'`. A blocker is a `Blocked by: #<n>` line in the body.',
      readback: 'Use `gh issue view "<number>" --json title,body,labels`.',
    };
  }
  const prefix = String(tp.idExample || 'TICKET-1').replace(/-\d+$/, '');
  return {
    search: 'Read the open tickets under `tickets/`.',
    scope: 'Add this ticket\'s id to the frontmatter `blockedBy: [<ID>]` of the ticket it blocks.',
    originPlace: 'two frontmatter lines (reports read them).',
    label: 'Name X in the body. ' + (label
      ? 'Set the follow-up label in frontmatter: ' + bt('labels: [' + JSON.stringify(label) + ']') + '.'
      : NO_LABEL),
    priority: 'Write frontmatter `priority: <n>` (1 urgent, 2 high, 3 medium, 4 low); leave it out for none.',
    create: 'Run `scripts/concertino/next-ticket-id.sh tickets/ "<prefix>"`, where `<prefix>` is X\'s id without its trailing `-<digits>` (with no X: ' + bt(prefix) + '). On `READY`, write the returned `path`: frontmatter `title:`, `state: backlog` and the fields above, then the parts, with the Agent notes as a last `##` section. Blockers go in frontmatter `blockedBy: [<ID>]`.',
    readback: 'Open the file.',
  };
}

// Only linear and github have a follow-up policy (follow-up-rules.cjs).
function policyText(c) {
  const policy = policyOf(c);
  if (!policy) return '';
  const github = c.ticketProvider.kind === 'github';
  const never = policy.neverParkLabels;
  return '\n## Follow-up policy\n\n' +
    'This project parks a follow-up of priority ' + policy.parkPriorities.join(' or ') +
    (never.length ? ', unless it carries ' + never.map(bt).join(' or ') : '') +
    '; agents never pick a parked ticket up. For a follow-up (a scope addition is not one), choose neither the policy labels nor a parent yourself.\n\n' +
    '1. Fix the priority, then run `' + POLICY_CMD + ' labels priority=<none|low|medium|high|urgent> labels=\'<JSON array of the other labels>\'` (leave `labels=` out when there are none; write a single quote inside a label name as `\'\\\'\'`). It prints `{"labels":[...],"parked":...,"parent":null}`.\n' +
    '2. File with exactly those policy labels (your other labels may stay), that priority and **no parent**.\n' +
    '3. Read it back: ' + (github
    ? '`' + POLICY_CMD + ' check "#<number>" priority=<word>`. Keep the quotes (an unquoted `#` starts a shell comment); `check` takes `#<number>` or `<number>` and nothing else. On `FAIL`, correct the issue (`gh issue edit "<number>" --add-label \'<name>\'` or `--remove-label \'<name>\'`)'
    : '`' + POLICY_CMD + ' check "<new ticket id>"`. On `FAIL`, correct the ticket') +
    ' and run it again. Never remove ' + bt(policy.parkedLabel) + ' from a filed ticket, only the owner does: report it.\n' +
    (github ? '' : '\nThe agent guard knows only the Claude Code tool names, so `check` is yours to run.\n');
}

// The definition's body for this config.
function ticketBody(c, core) {
  const label = typeof c.ticketProvider.followUpLabel === 'string' ? c.ticketProvider.followUpLabel.trim() : '';
  const kind = NOTES[c.ticketProvider.kind] ? c.ticketProvider.kind : 'local';
  const policy = policyText(c);
  // The follow-up path lists steps by number, so it has to name the policy's too.
  const followPolicy = policy ? ' Also follow "Follow-up policy": its `labels` step before you create, its `check` after.' : '';
  const text = Object.assign(providerText(c, label), { policy, followPolicy });
  return renderBody(read(path.join(core, 'commands', 'ticket.md')), c, 'claude-code')
    .replace(/\{\{notes:([0-9a-f]+)\|([^}]*)\}\}/g, (_, sha, note) => NOTES[kind](sha, note))
    .replace(/\{\{ticket:([a-zA-Z]+)\}\}/g, (_, key) => text[key]);
}

// True when the command's place holds a file concertino did not write.
function isHandWritten(file) {
  return exists(file) && !read(file).includes('concertino:sync v');
}

// What sync writes and diff compares. `reason` is set when a file is left alone.
function ticketFiles(c, out, core) {
  const body = ticketBody(c, core);
  const command = path.join(out, COMMAND_REL);
  return [
    { dest: path.join(out, REFERENCE_REL), content: body },
    { dest: command, content: FRONTMATTER + body, reason: isHandWritten(command) ? HAND_WRITTEN : null },
  ];
}

module.exports = { SOURCE, COMMAND_REL, REFERENCE_REL, ticketBody, ticketFiles, isHandWritten };
