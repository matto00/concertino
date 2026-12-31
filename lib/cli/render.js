'use strict';

// Template rendering + generated-file bodies (.concertino.env, speeds.json) —
// the pure config-to-text layer shared by sync, diff, and eject. Extracted
// from bin/concertino verbatim.

// Config-domain logic (defaults, validation, schema flattening) shared with
// the in-TUI settings screen (CON-57) — extracted into lib/config.js since
// bin/concertino runs its own CLI dispatch the instant it is loaded and so
// is never a safe `require()` target. The lib/cli/ command modules require
// it directly, each taking just the pieces it needs.
const { VALID_HARNESSES, docsPlaceholderName, branchNamingRule } = require('../config');
const { VERSION, DEFAULT_ESCALATION_TIMEOUT_MIN, bt } = require('./shared');
const { policyOf } = require('./follow-up');
const { markRendered } = require('./marker');
const linearTools = require('../../core/scripts/lib/linear-tools.cjs');

// CON-324: the Linear call shapes written into the role text. The names come from
// the module; the shapes are the server's and have to be changed here with them.
const linearName = (tool) => '`' + linearTools.toolName(tool) + '`';
const PRESENCE_RULE = 'A tool counts as present as follows. On Claude Code: only under its exact name `mcp__' + linearTools.SERVER +
  '__<tool>` (the roles are given those names and no others, so the same tool under a connector prefix does not help them). ' +
  'On Codex and OpenCode: a tool of that name on the Linear server counts under any prefix (OpenCode names it `' +
  linearTools.SERVER + '_<tool>`).';
const linearRead = (fields) => '`{"entities":[{"type":"Issue","id":"$TICKET_ID"}],"selectByType":{"Issue":{...}}}`, selecting ' +
  fields + ' under `selectByType.Issue` as the tool\'s input schema writes them (without `selectByType` only a summary with no description comes back, and an unknown field is rejected)';

function linearProviderText() {
  const T = linearTools.TOOLS;
  const all = linearTools.READ_TOOLS.concat(linearTools.WRITE_TOOLS).map(linearName).join(', ');
  return 'Use the Linear MCP: ' + linearName(T.read) + ' to read, ' + linearName(T.update) + ' to set status and labels, ' +
    linearName(T.comment) + ' to comment, ' + linearName(T.create) + ' to file a ticket.\n\n' +
    '   **Check the Linear tools before the first fetch (every run)**, and before any branch or worktree exists. ' +
    'Confirm that ' + all + ' are each present, loading any that are only listed as deferred, and that the read below succeeds. ' +
    PRESENCE_RULE + ' If a tool is missing, or the call is rejected, **hard stop**: report `BLOCKER` naming the tool (and the error text). ' +
    'A ticket text supplied by the caller does not replace this check.\n\n' +
    '   - **Read:** call ' + linearName(T.read) + ' with ' +
    linearRead('`identifier`, `title`, `description`, `priority`, `status`, `labels`, `comments` (with `body` and `author`), `parentIssue`, `subIssues` and `relations`') +
    '. The answer carries the ticket\'s UUID as `id`.\n' +
    '   - **Writes take that UUID**, never `$TICKET_ID`.\n' +
    '   - **Set status:** ' + linearName(T.update) + ' with `{"issue":{"id":"<uuid>"},"state":{"name":"In Progress"}}` (or the name of the status you are moving to).\n' +
    '   - **Comment:** ' + linearName(T.comment) + ' with `{"target":{"type":"Issue","id":"<uuid>"},"body":"<markdown>"}`.';
}

// The read call for a role that only reads. Empty for the other providers.
function ticketReadText() {
  const tool = linearName(linearTools.TOOLS.read);
  return ' To read the ticket from Linear, call ' + tool + ' with ' +
    linearRead('`identifier`, `title`, `description`, `status`, `labels` and `comments` (with `body` and `author`)') +
    '. ' + PRESENCE_RULE + ' If you need this read and the tool is missing or the call is rejected, return `BLOCKER` naming the tool.';
}

function resumeToolCheckText() {
  const all = linearTools.READ_TOOLS.concat(linearTools.WRITE_TOOLS).map(linearName).join(', ');
  return '\n\n**Check the Linear tools before anything else on a resumed run**: one read from `workflow-state.md`, a `RESUME` respawn, ' +
    'or the address-failure entry point, including when it rebuilds that file from evidence. Confirm that ' + all +
    ' are each present and that a ' + linearName(linearTools.TOOLS.read) + ' read of `$TICKET_ID` succeeds. ' + PRESENCE_RULE +
    ' If a tool is missing, or the call is rejected, hard stop: report `BLOCKER` naming the tool and leave the worktree as it is.';
}

// CON-295: the follow-up policy commands, named in the rendered orchestrator text
// only when ticketProvider.followUpPolicy is set. With it unset every block below
// renders to the empty string, so the role files are byte for byte as before.
const POLICY_CMD = 'node scripts/concertino/follow-up-policy.cjs';

// ---------- template rendering -------------------------------------------
function getVar(c, key) {
  switch (key) {
    case '_ticketPrefixExample': return c.ticketProvider.idExample;
    case '_breakpointsNote':
      return (c.ui.breakpoints && c.ui.breakpoints.length)
        ? ' (resize to: ' + c.ui.breakpoints.join(' / ') + ')' : '';
    case '_skepticUiCondition':
      return c.ui.enabled ? '(skip if no UI changes)' : '(N/A — no UI configured for this project)';
    default: {
      let v = c;
      for (const part of key.split('.')) v = (v == null ? undefined : v[part]);
      return v == null ? '' : String(v);
    }
  }
}

// CON-234: every configured gate with the id it is addressed and recorded by.
// Names are not unique (`init` writes two `test` gates for a two-ecosystem
// repo), so a repeated name gets -2, -3, ..., skipping any value that is some
// gate's configured name or an id already given. The role text and gates.json
// both come from here.
function gateList(c) {
  const names = new Set(c.gates.map((g) => String(g.name)));
  const given = new Set();
  return c.gates.map((g) => {
    const name = String(g.name);
    let id = name;
    if (given.has(id)) {
      let n = 2;
      while (names.has(name + '-' + n) || given.has(name + '-' + n)) n++;
      id = name + '-' + n;
    }
    given.add(id);
    const gate = { id, name, when: g.when, command: g.command };
    if (g.reuse === false) gate.reuse = false; // CON-264
    return gate;
  });
}

function block(name, c, harness) {
  const sp = c.specProvider;
  const fence = (cmd) => '   ```bash\n   ' + cmd + '\n   ```';
  const docList = (role) => {
    const ds = c.canonicalDocs.filter((d) => d.bindTo.includes(role));
    if (!ds.length) return '   - (none configured)';
    return ds.map((d) => {
      const when = (d.when && d.when !== 'always')
        ? 'binding when changes match ' + bt(d.when) : 'binding always';
      return '   - ' + bt(d.path) + ' — ' + (d.summary || 'project standard') + ' (' + when + ').';
    }).join('\n');
  };
  switch (name) {
    // CON-195: driven by the shared role->placeholder-name mapping
    // (docsPlaceholderName, lib/config.js) rather than independent literals,
    // so this switch and collectConfigIssues' placeholder-coverage check can
    // never disagree about what placeholder a role expects (design.md
    // Decision 2).
    case docsPlaceholderName('executor'): return docList('executor');
    case docsPlaceholderName('evaluator'): return docList('evaluator');
    case docsPlaceholderName('skeptic'): return docList('skeptic');
    case docsPlaceholderName('auditor'): return docList('auditor');
    case docsPlaceholderName('orchestrator'): return docList('orchestrator');
    case docsPlaceholderName('ticket'): return docList('ticket'); // CON-332
    case 'gates': {
      const groups = [];
      for (const g of gateList(c)) {
        let grp = groups.find((x) => x.when === g.when);
        if (!grp) groups.push((grp = { when: g.when, items: [] }));
        grp.items.push(g);
      }
      if (!groups.length) return '';
      // CON-234: run through run-gate.sh, so the result is recorded. The path is
      // absolute because a clean worktree has no gitignored rendered scripts.
      const lead = 'Run each gate only through its `run-gate.sh` call below, never as the bare command'
        + ' (the call records the result). Run it from the root of the tree under test (`cd` there in'
        + ' the same call) and pass the long tool timeout (`timeout: 600000`). A call may answer'
        + ' `REUSED` instead of running: the gate already passed on this exact code in this run, and'
        + ' the answer names the stored log. Put `--fresh` before the ticket id to run it anyway.';
      return lead + '\n\n' + groups.map((grp) => {
        const head = grp.when === 'always'
          ? 'Always:' : 'When changed files match ' + bt(grp.when) + ':';
        return head + '\n' + grp.items.map((g) =>
          '  - ' + bt('"$WORKTREE_PATH/scripts/concertino/run-gate.sh" "$TICKET_ID" ' + envValue(g.id))
          + ' (runs ' + bt(g.command) + ')').join('\n');
      }).join('\n\n');
    }
    case 'specReadNote':
      return sp.kind === 'openspec'
        ? "Do **not** read the proposal/design/tasks here — step 3's apply instructions return them via `contextFiles`; reading them twice wastes tokens."
        : 'Then read the planning artifacts in the change dir (proposal, design, tasks) — written during planning.';
    case 'specApply':
      return sp.kind === 'openspec' && sp.applyCmd
        ? fence(sp.applyCmd) + '\n\n   Read every file listed in the returned `contextFiles` array.'
        : '   Read the planning artifacts in the change dir (proposal, design, tasks).';
    case 'specScaffold':
      return sp.kind === 'openspec' && sp.scaffoldCmd
        ? fence(sp.scaffoldCmd)
        : '   Create the change directory ' + bt(sp.changeDir) + '.';
    case 'specArtifacts': {
      if (sp.kind === 'openspec') {
        const validate = sp.validateCmd || 'openspec validate "<CHANGE_NAME>" --type change';
        return [
          "   - Get the build order: `openspec status --change \"<CHANGE_NAME>\" --json | jq 'del(.context)'` — parse `applyRequires` and the `artifacts` list.",
          "   - For each artifact with status `ready`: `openspec instructions <artifact-id> --change \"<CHANGE_NAME>\" --json | jq 'del(.context)'`. Use the returned `rules`, `template`, `instruction`, `outputPath`, `dependencies` — read the dependency files, then write the artifact to `outputPath` following `template`.",
          '   - Re-run `openspec status` after each; stop when every `applyRequires` id has `status: "done"`.',
          "   - `jq 'del(.context)'` strips the static context block openspec repeats on every call (already in your system context and `openspec/config.yaml`) — keep it to save tokens.",
          '',
          '   Validate before handoff (must exit zero before proceeding):',
          '   ```bash',
          '   ' + validate,
          '   ```'
        ].join('\n');
      }
      return [
        '   - Write `proposal.md` (what & why), `design.md` (approach + key decisions), and',
        '     `tasks.md` (an ordered checklist) into the change dir.',
        '   - If the change alters an API/schema contract, capture the delta alongside them.',
        '   - Confirm the artifacts cover every acceptance criterion before handoff.'
      ].join('\n');
    }
    case 'specArchive':
      if (sp.kind === 'openspec' && sp.archiveCmd) {
        return [
          '   ```bash',
          '   ' + sp.archiveCmd,
          '   ```',
          '',
          "   The executor's handoff `changed-files.md` is archived with the change, together",
          '   with the reports. Add `--skip-specs` to the archive for infra/doc-only changes.',
          '',
          '   **Fill synced spec Purposes.** `openspec archive` writes a placeholder',
          '   `## Purpose` (`TBD - created by archiving change <CHANGE_NAME>`) into every',
          '   capability spec it creates or updates. Before committing, find and fix them:',
          '   ```bash',
          '   grep -rl "TBD - created by archiving change <CHANGE_NAME>" openspec/specs/',
          '   ```',
          '   For each match, rewrite the `## Purpose` body to a one-line sentence drawn from',
          "   `proposal.md`. Leave other changes' specs untouched.",
          '',
          '   Commit the archive as a separate commit.'
        ].join('\n');
      }
      return '   Move the change directory into your archive location (e.g. `spec/archive/`) and commit it as a separate commit.';
    case 'hygiene': {
      const lines = [
        '   ```bash',
        '   git worktree list                            # any stragglers?',
        '   git status --short                           # stray changes to tracked files?',
        '   ls *.png 2>/dev/null || true                 # leftover UI-review screenshots?'
      ];
      if (sp.kind === 'openspec')
        lines.push('   ls openspec/changes/ 2>/dev/null | grep -v archive || true   # un-archived changes?');
      lines.push('   ```');
      lines.push('');
      lines.push('   Report anything unexpected as a "Hygiene note:" — do not fix automatically.');
      return lines.join('\n');
    }
    case 'uiReview':
      if (!c.ui.enabled)
        return 'This project has no UI review configured — mark Phase 3 **N/A** and skip the dev-server steps below.';
      return 'Run if any UI-affecting files changed (triggers: '
        + (c.ui.triggers || []).map(bt).join(', ')
        + '). Otherwise mark Phase 3 **N/A**.';
    case 'ticketProvider':
      return {
        linear: linearProviderText(),
        github: 'Use the GitHub MCP: `mcp__github__get_issue` to fetch (number, title, body, labels); `mcp__github__create_issue_comment` to comment; `mcp__github__update_issue` to set labels (use a label like `in-progress` / `done` to track status). For PR creation use `gh pr create` via Bash as normal.',
        local: 'No external ticket system. The ticket lives at `tickets/$TICKET_ID.md` — read it for title, description and acceptance criteria, and read its frontmatter `labels` for the `harness:` override check below. Set status with `scripts/concertino/set-ticket-state.sh tickets "$TICKET_ID" <backlog|unstarted|started|completed|canceled>` — `started` here in Setup, `completed` at cleanup. There is no comment thread, so skip the "post a closing comment" and "post the PR link back to the ticket" steps entirely; the PR URL is already recorded by the `emit-event.sh ... url=` call you make anyway. **If `tickets/$TICKET_ID.md` does not exist**, the ticket text is provided inline or in the change dir `ticket.md` and you skip status updates entirely.'
      }[c.ticketProvider.kind] || '';
    case 'ticketRead':
      return c.ticketProvider.kind === 'linear' ? ticketReadText() : '';
    case 'ticketToolCheckResume':
      return c.ticketProvider.kind === 'linear' ? resumeToolCheckText() : '';
    case 'ticketLabels':
      return {
        linear: 'the read above returns `labels`',
        github: '`mcp__github__get_issue` already returns these',
        local: 'the ticket file\'s frontmatter holds them',
      }[c.ticketProvider.kind] || '';
    case 'siblingScope':
      return {
        linear: 'scoped to the ticket\'s own Linear\n     parent/epic relation (`parentIssue`, `subIssues` and `relations` from the read\n     in step 1; `subIssues` comes as a window, `{page, items}`)',
        github: 'scoped to the issues the ticket\'s body or\n     milestone links',
        local: 'scoped to the tickets the ticket file\n     references',
      }[c.ticketProvider.kind] || '';
    case 'followUpDispatch': {
      if (!policyOf(c)) return '';
      return '\n\n   **Dispatch check (follow-up policy).** In this project the order is: fetch, run this check, and only then set the status. Right after the fetch, before *In Progress* or any other change to the ticket, run:\n' +
        '   ```bash\n   ' + POLICY_CMD + ' dispatch "$TICKET_ID"\n   ```\n' +
        '   - **`PASS`** (exit 0) -> carry on.\n' +
        '   - **Anything else** (`REFUSED ...`, exit 1 or 3) -> **hard stop.** The ticket carries the parked label, or its labels could not be read from the tracker; a failed read is not "not parked". Change nothing on the ticket (no status, no comment), derive no branch, call no `setup-worktree.sh`, and report the `REFUSED` text to the human. There is no override: the owner takes the label off in the tracker when they want the ticket worked.\n' +
        '   `setup-worktree.sh` runs the same check and stops too, but only this call keeps a refused ticket from being touched first.';
    }
    case 'followUpResume': {
      if (!policyOf(c)) return '';
      return '\n\n**Before you resume a run from `workflow-state.md`**, run `' + POLICY_CMD + ' dispatch "$TICKET_ID"` once more: the ticket may have been parked since the run began. If it does not print `PASS`, stop, leave the worktree as it is, and report the `REFUSED` text. A resume does not run `setup-worktree.sh`, so this is an instruction to you and no code enforces it.';
    }
    case 'followUpMerged': {
      if (!policyOf(c)) return '';
      return '\n\n   **At the Phase 4 call site only**, add `pr=merged` to the script call above. The PR is merged then and there is no current PR to put small work in, so the script keeps its older table for it. At every other call site leave `pr=` out: with the follow-up policy set, `effort=small` is recommended as `fold-in`, because work that fits in 1 or 2 rounds is done in the current PR and not filed.';
    }
    // CON-91: the `standalone` triage verdict (see the "Triaging a suggested
    // follow-up" sub-procedure) needs an action the rendered agent can
    // actually perform. Under `local`, no Linear/GitHub MCP tools are granted
    // (see the `ticketProvider` case above), so the pre-existing unconditional
    // "file a new Linear ticket" wording was unexecutable there. CON-324 gave
    // GitHub its own wording too. Continuation lines are indented 5 spaces to
    // match the `- **\`standalone\`** — ` bullet marker at the call site.
    case 'standaloneTicket': {
      // CON-190: after filing, mirror provenance onto the ticket itself and
      // emit `ticket.filed` recording it — see the `ticket-provenance` /
      // `followup-triage` capabilities. `origin_repo` is derived from the
      // repository the orchestrator is actually running in (never the
      // filed ticket's own id prefix — that conflation is what invalidated
      // the original provenance inference, per ticket.md).
      const provenanceEmit =
        '\n\n     Then mirror provenance onto the filed ticket and record it:\n' +
        '     ```bash\n' +
        '     ORIGIN_REPO="$(basename "$(dirname "$(git -C "$WORKTREE_PATH" rev-parse --git-common-dir)")")"\n' +
        '     scripts/concertino/emit-event.sh ticket.filed \\\n' +
        '       ticket="$TICKET_ID" ticket_id="<new ticket id>" \\\n' +
        '       origin_ticket="$TICKET_ID" origin_repo="$ORIGIN_REPO" \\\n' +
        '       origin_role=orchestrator origin_phase="<current phase>" \\\n' +
        '       origin_kind=followup suggested_by=<agent|human> \\\n' +
        '       "triage=$TRIAGE_JSON"\n' +
        '     ```\n' +
        '     `suggested_by` is `human` only when the human — not the evaluator/skeptic\n' +
        '     report, nor your own Phase 4 observation — originated the suggestion text;\n' +
        '     otherwise `agent`. `$TRIAGE_JSON` is the machine-readable line captured in\n' +
        '     "Triaging a suggested follow-up" step 3 above.';
      // Optional `ticketProvider.followUpLabel`: the label that lets the board
      // itself tell a follow-up from original scope, rather than only a text
      // scan for `origin_kind:` in the description. Both strings are empty
      // when the key is unset, so the rendered wording for every project that
      // has not opted in is byte-identical to before this was added.
      const followUpLabel = typeof c.ticketProvider.followUpLabel === 'string'
        ? c.ticketProvider.followUpLabel.trim()
        : '';
      const labelJson = JSON.stringify(followUpLabel);
      const createCall = '`' + linearTools.TOOLS.create + '`';
      const relate = '`relationships: [{"isRelatedTo": "<UUID of $TICKET_ID, the id the read returned>"}]`';
      const linearLabel = followUpLabel
        ? '\n\n     Also label the new ticket: pass `labels: [{"name": ' + labelJson + '}]` on that same\n' +
          '     ' + createCall + ' call, and link it to the ticket it came from with\n' +
          '     ' + relate + ' on that call too. The label is how the board\n' +
          '     tells this follow-up from original scope, and the relation is how it\n' +
          '     finds the origin; the `origin_kind` description lines above are the\n' +
          '     provenance record, not a substitute for either.'
        : '';
      const localLabel = followUpLabel
        ? '\n\n     Also set the frontmatter `labels: [' + labelJson + ']` so the board tells\n' +
          '     this follow-up from original scope.'
        : '';
      // CON-295: with the policy set the filer does not choose the labels. The script
      // works them out, and the filed ticket is read back. Replaces the label text above.
      const policy = policyOf(c);
      const policyLabelText = (where, priorityWhere, checkExtra) =>
        '\n\n     **Follow-up policy.** Do not choose the labels yourself. Fix the priority you give the\n' +
        '     ticket first, then work the labels out with the script:\n' +
        '     ```bash\n' +
        '     ' + POLICY_CMD + ' labels priority=<none|low|medium|high|urgent> labels=\'<JSON array of the other labels you will set, or omit>\'\n' +
        '     ```\n' +
        '     It prints one JSON line, `{"labels":[...],"parked":true|false,"parent":null}`. ' + where + '\n' +
        '     Set **no parent**: follow the placement ladder of the project to choose the project, never a parent. ' + priorityWhere + '\n' +
        '     Right after filing, read the ticket back:\n' +
        '     ```bash\n' +
        '     ' + POLICY_CMD + ' check "<new ticket id>"' + checkExtra + '\n' +
        '     ```\n' +
        '     On `FAIL`, correct the ticket as it says and run the check again. A bug, or a\n' +
        '     follow-up at Medium or above, gets the follow-up label only. The parked label\n' +
        '     means agents never pick the ticket up; only the owner takes it off. If `check`\n' +
        '     finds the parked label on a ticket that should not have it, do not remove it:\n' +
        '     report it to the human.';
      const linearPolicy = policy
        ? policyLabelText('Pass exactly the policy labels it prints in `labels`, by name (`[{"name": "<label>"}]`), on that same ' + createCall + ' call (your other labels may stay, by name too), and link the ticket to its origin with ' + relate + '.',
          'Set `priority: {"value": <n>}` on that call to the number that matches (0 none, 1 urgent, 2 high, 3 medium, 4 low).', '')
        : linearLabel;
      const linearWording =
        'file a new Linear ticket (' + linearName(linearTools.TOOLS.create) + ',\n' +
        '     with `team: {"key": "<the letters of $TICKET_ID>"}`, `title` and `description`)\n' +
        '     summarizing `description` and linking back to the current\n' +
        '     ticket (`$TICKET_ID`). Include `origin_kind: followup` and\n' +
        '     `origin_ticket: $TICKET_ID` in the new ticket\'s description so its\n' +
        '     provenance is queryable independently of the event log; note the new\n' +
        '     ticket\'s identifier in your summary to the human. No re-planning, no\n' +
        '     scope change to the current run.{{LABELS}}' + provenanceEmit;
      // CON-324: how both GitHub texts keep the shell from expanding a title or body.
      const ghQuoting =
        '     Never put the body on the command line: write it to a file outside the repository with\n' +
        '     the Write tool (or your own file-writing tool) and pass `--body-file <path>`. Put the title\n' +
        '     in single quotes, where the shell expands nothing, and write each single quote inside it\n' +
        '     as `\'\\\'\'`. `gh` splits a `--label` value at commas, so a label name that holds a comma needs\n' +
        '     CSV quotes inside it, for example `--label \'"a,b"\'`.';
      // gh reads a --label value as CSV, so a comma or a double quote needs CSV quotes.
      const ghLabel = /[,"]/.test(followUpLabel) ? '"' + followUpLabel.split('"').join('""') + '"' : followUpLabel;
      // CON-324: GitHub without the policy files with `gh`: it has no Linear tool.
      const githubPlain =
        'file a new GitHub issue in this repository with `gh issue create`,\n' +
        '     through Bash, summarizing `description` and linking back to the current\n' +
        '     ticket (`$TICKET_ID`). Include `origin_kind: followup` and\n' +
        '     `origin_ticket: $TICKET_ID` in the new issue\'s body so its\n' +
        '     provenance is queryable independently of the event log; note the new\n' +
        '     issue\'s number in your summary to the human. No re-planning, no\n' +
        '     scope change to the current run.\n' +
        '     ```bash\n' +
        '     gh issue create --title \'<short title>\' --body-file <path>\n' +
        '     ```\n' +
        ghQuoting +
        (followUpLabel
          ? '\n\n     Also label the new issue: pass `--label ' + envValue(ghLabel) + '` on that same\n' +
            '     `gh issue create` call, so the board tells this follow-up from original scope.'
          : '') +
        provenanceEmit.replace('"<new ticket id>"', '"#<number>"');
      // CON-295: GitHub with the policy has a text of its own: `check` takes the
      // issue's number.
      const githubFiling =
        'file a new GitHub issue in this repository with `gh issue create`,\n' +
        '     through Bash, summarizing `description` and linking back to the current\n' +
        '     ticket. Note the new issue\'s number in your summary to the human. No\n' +
        '     re-planning, no scope change to the current run.\n\n' +
        '     **Follow-up policy.** Do not choose the labels yourself. Fix the priority you give the\n' +
        '     issue first (GitHub has no priority field, so it lives in your summary and in the check\n' +
        '     below), then work the labels out with the script, before the issue exists:\n' +
        '     ```bash\n' +
        '     ' + POLICY_CMD + ' labels priority=<none|low|medium|high|urgent> labels=\'<JSON array of the other labels you will set, or omit>\'\n' +
        '     ```\n' +
        '     It prints one JSON line, `{"labels":[...],"parked":true|false,"parent":null}`. Create the\n' +
        '     issue with exactly those labels (your other labels may stay), one `--label` for each:\n' +
        '     ```bash\n' +
        '     gh issue create --title \'<short title>\' --body-file <path> --label "<name>" --label "<name>"\n' +
        '     ```\n' +
        '     The body holds the summary of `description`, a link to the origin issue, and the lines\n' +
        '     `origin_kind: followup` and `origin_ticket: $TICKET_ID` (so provenance is queryable\n' +
        '     independently of the event log). `$TICKET_ID` may read `GH-12` here: link the origin issue\n' +
        '     as `#<its number>`, the digits at the end. Create it as a standalone\n' +
        '     issue: set **no parent**, no sub-issue link.\n' +
        ghQuoting + '\n\n' +
        '     `gh` prints the new issue\'s URL; its number is the digits at the end. Right after creating it,\n' +
        '     read it back, with the number quoted (an unquoted `#` starts a shell comment):\n' +
        '     ```bash\n' +
        '     ' + POLICY_CMD + ' check "#<number>" priority=<the same word>\n' +
        '     ```\n' +
        '     `check` takes the number as `#<number>` or `<number>` and nothing else. It says it used the\n' +
        '     priority you stated. On `FAIL`, correct the issue as it says (`gh issue edit "<number>"\n' +
        '     --add-label "<name>"` or `--remove-label "<name>"`) and run the check again. A bug, or a\n' +
        '     follow-up at Medium or above, gets the follow-up label only. The parked label\n' +
        '     means agents never pick the ticket up; only the owner takes it off. If `check`\n' +
        '     finds the parked label on an issue that should not have it, do not remove it:\n' +
        '     report it to the human.' + provenanceEmit.replace('"<new ticket id>"', '"#<number>"');
      // CON-332: Claude Code gets the ticket definition as a file and is pointed to
      // it. The harnesses with no such file keep the rules inline, placement included.
      if (harness !== 'codex' && harness !== 'opencode') {
        const action = {
          linear: 'file a new Linear ticket (' + linearName(linearTools.TOOLS.create) + ')',
          github: 'file a new GitHub issue (`gh issue create`)',
          local: 'file a new ticket under `tickets/`',
        }[c.ticketProvider.kind];
        if (!action) return '';
        return action + ' as\n' +
          '     `.concertino/ticket.md` says. Read that file first and follow its "Follow-ups\n' +
          '     from a run" section, with `$TICKET_ID` as the origin, summarizing the\n' +
          '     suggestion\'s `description`. Note the new ticket\'s identifier in your summary to\n' +
          '     the human. No re-planning, no scope change to the current run.' +
          (c.ticketProvider.kind === 'github'
            ? provenanceEmit.replace('"<new ticket id>"', '"#<number>"')
            : provenanceEmit);
      }
      const placement =
        '\n\n     **Placement.** When the consuming repo documents a follow-up placement\n' +
        '     policy (for example a "Follow-ups" section in its `CONTRIBUTING.md` or\n' +
        '     agent instructions), choose the filed ticket\'s project by that policy\'s\n' +
        '     ladder and say which rung applied; when it documents none, leave the\n' +
        '     project unset rather than guessing.';
      const inline = {
        linear: linearWording.replace('{{LABELS}}', () => linearPolicy),
        github: policy ? githubFiling : githubPlain,
        local: 'derive `<prefix>` from `$TICKET_ID` by stripping its trailing `-<digits>`\n' +
          '     (e.g. `CON-91` → `CON`), then run\n' +
          '     `scripts/concertino/next-ticket-id.sh tickets/ "<prefix>"` to allocate the\n' +
          '     next free id under `tickets/`. On `READY`, write the returned `path` with\n' +
          '     frontmatter `title:` (a short title drawn from `description`),\n' +
          '     `state: backlog`, `origin_kind: followup`, and `origin_ticket: $TICKET_ID`\n' +
          '     (so provenance is queryable independently of the event log), and a body\n' +
          '     summarizing `description` plus a line linking back to the current ticket\n' +
          '     (`$TICKET_ID`); note the new ticket\'s identifier in your summary to the\n' +
          '     human. No re-planning, no scope change to the current run.' + localLabel + provenanceEmit
      }[c.ticketProvider.kind];
      return inline ? inline + placement : '';
    }
    case 'agentMergePermissionCheck':
      // CON-88: gated by the sync-time harness this rendered copy of
      // orchestrator.md was generated for — not a runtime workflow-state.md
      // lookup (no such field exists there; see design.md Decision 3 of the
      // agent-merge-permission-preflight change). Only claude-code has an
      // auto-mode permission classifier of the kind that denies the auditor
      // spawn today; codex/opencode fall through unconditionally, exactly as
      // before this change.
      if (harness === 'codex' || harness === 'opencode')
        return '**N/A on this harness** — no auto-mode permission classifier of this kind exists here today; proceed to spawn the auditor unconditionally, exactly as before this change.';
      return "Run `scripts/concertino/check-agent-merge-permission.sh \"$WORKTREE_PATH\"` before spawning the auditor:\n" +
        "     - **`PASS`** → proceed to spawn the auditor exactly as below. No added cost on the already-working path.\n" +
        "     - **`FAIL`** → do **not** attempt the spawn. Raise one escalation (per \"How to raise one\", `kind=blocker`) quoting the script's own `FAIL` lines and its `FAIL fix:` lines verbatim (they name the rule, the file, or the deny/ask rule in the way, and what to do about it), `options=retry,fallback`:\n" +
        "       - **`retry`** — the human did what the `FAIL fix:` line said (for example ran `concertino sync`, or removed a deny or ask rule by hand) — re-run the check; on `PASS`, proceed to spawn the auditor; on `FAIL` again, re-raise (this does not count against, or interact with, any existing budget — a one-off permission-state check, not a REFUTE/FAIL loop).\n" +
        "       - **`fallback`** — proceed exactly as the existing `AGENT_MERGE = false` path: present the PR, wait for a human \"merged\" confirmation, no auditor spawn this run.";
    case 'subagentEscalationNotify':
      // CON-127: the raiser's fire-and-forget durable self-notify to the
      // orchestrator, immediately before returning an ESCALATION/
      // ESCALATION-RAISE verdict. Claude-Code-only (this is the only harness
      // where a sub-agent holds a tool that can address its spawner at all) —
      // codex/opencode get an empty string so the shared role-doc prose that
      // references `{{block:subagentEscalationNotify}}` collapses to nothing
      // there, keeping the zero-SendMessage-occurrence-delta guarantee.
      if (harness === 'codex' || harness === 'opencode') return '';
      return "Before returning, self-notify the orchestrator: call `SendMessage` targeting `ORCHESTRATOR_AGENT_REF` (given to you at spawn/resume time) with your `Question`/`Options`/`Context`. This is fire-and-forget — do not wait for a reply, and do not loop or block on delivery. Send it, then return your escalation report exactly as below.";
    case 'harnessResume':
      if (harness === 'codex') {
        return "Codex has no programmatic multi-agent dispatch or warm-resume. Run the loop **sequentially in a single thread**: where this spec says \"spawn\" or \"resume\" an agent, instead **switch into that role**, perform its steps (reading its spec), and persist `workflow-state.md` between phases. Approximate the skeptic's cold property by re-reading ground truth from scratch (the diff, the files, the running app) and ignoring your own earlier narrative at each gate. Because everything runs sequentially in the one thread that is reading this, there is no spawn/suspend boundary here to end a turn across — the CON-10 never-end-your-turn failure cannot occur on this default path. The one place it still can is the *optional* worker-dispatch path (`.codex/agents/*.toml` + `spawn_agents_on_csv`): if you use it to dispatch a worker, you must still wait for it to call `report_agent_job_result` before your own turn ends, or the same orphaned-child failure applies. See `docs/harness-capabilities.md`.";
      }
      if (harness === 'opencode') {
        return "OpenCode has a Task-tool subagent mechanism, but no documented guarantee of Claude Code's warm-resume-across-turns semantics (`SendMessage` to a suspended agent) — see `docs/harness-capabilities.md`. Treat it like Codex: run the loop **sequentially in a single thread**. Where this spec says \"spawn\" or \"resume\" an agent, instead **switch into that role** (read `.opencode/agents/concertino-<role>.md` and its underlying role spec), perform its steps yourself, and persist `workflow-state.md` between phases. Approximate the skeptic's cold property by re-reading ground truth from scratch (the diff, the files, the running app) and ignoring your own earlier narrative at each gate. Because everything runs sequentially in the one thread that is reading this, there is no spawn/suspend boundary here to end a turn across — the CON-10 never-end-your-turn failure cannot occur on this default path. The one place it still can is the *optional* Task-tool dispatch path: if you use it to invoke a `concertino-<role>` subagent, you must still wait for its result before your own turn ends, or the same orphaned-child failure applies.";
      }
      return "You spawn sub-agents with the `Agent` tool and resume the executor + evaluator **warm** via `SendMessage` across cycles. The skeptic and auditor are **always a fresh `Agent` spawn** (cold). `SendMessage` here is primarily a call **you** make **to** an already-spawned sub-agent to resume it. As of CON-127, executor/evaluator/skeptic/auditor also hold their own `SendMessage` tool, which they use only to self-notify you of an `ESCALATION`/`ESCALATION-RAISE` raise as the last thing they do before their turn ends (a durable, fire-and-forget record — see each role's raise procedure) — this still cannot be *observed* by you before your blocking `Agent()`/`SendMessage` call to them returns, so nothing they send can ever arrive as a message you read mid-call. Every `Agent` spawn and every `SendMessage` resume remains a single blocking call: it does not return until the sub-agent has finished, and its return value **is** the sub-agent's authoritative result — including any `ESCALATION`/`ESCALATION-RAISE` verdict, which travels inside that return value exactly like every other verdict, not via the self-notify. There is no further report to wait for after that. If `SendMessage` is unavailable, fall back to a fresh spawn whose prompt begins `RESUME — do not start over`, pointing the agent at `workflow-state.md` to recover — it resumes, never restarts. **This fallback spawn is cold and inherits nothing from the original spawn's structured inputs** — explicitly pass `WORKTREE_PATH`, `CHANGE_NAME`, `TICKET_ID`, and `BRANCH` (CON-174: the resumed role's mandated cwd-guard first action invokes `assert-cwd.sh` with `$BRANCH`, which must be bound) alongside the `RESUME` prompt, the same way a warm `SendMessage` resume carries them forward implicitly as already-bound shell variables in that session.\n\nEvery `Agent(...)` spawn of executor/evaluator/skeptic/auditor also passes a new `ORCHESTRATOR_AGENT_REF` input — your own agent name/ref — so the raising sub-agent has a concrete self-notify target for the above. On receiving a raised `ESCALATION`/`ESCALATION-RAISE`, resume the raiser: executor/evaluator **warm** via `SendMessage` with the human's answer as new input (the same warm-resume mechanism already used after a `FAIL`); skeptic/auditor via a **fresh cold spawn** carrying the resolved answer forward as an explicit additional input alongside their usual inputs.\n\n**Never end your turn while a spawned or resumed sub-agent is still outstanding.** As the top-level `/concertino-deliver` session, waiting is free — but that describes your session persisting across the blocking call, not permission to end this turn before that call returns; nothing arrives by any channel other than that same call resolving. But if you are yourself running as a sub-agent (a fleet driver, a queue runner, or another orchestrator dispatched you), returning control before that child reports back is fatal: a suspended sub-agent is not resumed by any external event, so you never see the result, and the child you spawned — now orphaned — does not survive your turn ending either. Drive every phase to completion within your own turn regardless of which context you're in. If the harness genuinely cannot wait inline, do not return control speculatively — poll for the artefact the sub-agent was told to produce (its report path, or a new commit on the branch), or escalate. The same applies any time you find yourself not already holding a sub-agent's return value: never wait for one to arrive by some other means — it cannot — read the artefact instead.";
    case 'secretsRule':
      // CON-261: the standing secrets rule, one source for all five roles on every
      // harness. docs/agent-guard.md says which part a hook enforces.
      return 'Never read, search or print a secrets file. That means any file named .env, any file named .env.<name> (such as .env.deploy), scripts/concertino/.concertino.env, and .claude/settings.local.json in any directory, your home directory included. The one exception is a file that ends in .example. Never print the env block of any Claude settings file. Never dump an environment either: no bare env (env VAR=x cmd is fine), no printenv, no bare set, no export -p, no read of /proc/<pid>/environ, no sbt "show <scope>/envVars", and no sourcing of an env file to print a value.\n\n- Claude Code loads .claude/settings.local.json into the environment. To check a variable, test it by name: [ -n "${VAR:-}" ].\n- To see which keys an env file sets, run node scripts/concertino/env-keys.cjs <file>. It prints key names only. Do not use sed or grep on the file to list keys, because a multi-line value would print.\n- To check a database URL, use the running app\'s health or config endpoint, or ask the orchestrator.\n- To show that a value is absent, check by key name or by hash. Do not print the value.\n- To find code that uses a setting, search tracked files with git grep. A recursive grep prints the lines of any env file below the directory.\n- Do not put a secret in a report, a commit message, a pull request body or an event.\n\nOn Claude Code a hook refuses part of this. It does not catch every way to read a secret, and the rule covers all of them. If a call is refused, park that step and report it to your caller. Do not retry it in another shape, with another tool, or through another agent. Using the route a refusal names is not a retry.';
    case 'longCommandRule': {
      // CON-184: one source for all five roles. A command that outlasts its
      // call is backgrounded, and the agent ends its turn. Only Claude Code
      // gets a parameter value; the other harnesses may not have it.
      const claude = harness !== 'codex' && harness !== 'opencode';
      return 'Commands that run hooks, tests or CI waits can outlast a tool call\'s default timeout' +
        (claude ? ' (120000 ms), and the call is then moved to the background. Pass `timeout: 600000` (the foreground maximum)'
          : '. Set the harness\'s per-call timeout to its longest allowed value') +
        ' on every such call: `git commit`, `git push`, `squash-branch.sh`, `check-pr-mergeable.sh`, `merge-pr.sh`, `check-merge-readiness.sh`, `merge-stack.sh`, `check-stack-readiness.sh`, `stack.sh`, `setup-worktree.sh`, `start-servers.sh`, `cleanup.sh`, `test-gate-in-isolation.sh`, the project\'s gate and test commands, `gh pr checks --watch`, and anything else that may run long.\n\n' +
        '- **Still running after the call returned:** wait for it in this turn. Do not start it again, do not kill it and do not end your turn. Use bounded foreground wait calls with the same long timeout (' +
        (claude ? '`sleep 540`' : 'a `sleep` that fits inside one call') +
        ', or `timeout <seconds> tail --pid=<PID> -f /dev/null` when you know the PID; never find a process by name pattern). It is finished only when the harness reports that the command has exited' +
        (claude ? ' (the completion notification with its exit status)' : '') +
        '; silent or unchanged output is not completion. Then read the exit status and check the effect (new commit, pushed ref, PR state). If no exit is reported after 30 minutes in total, report the task id or PID and stop as blocked.\n' +
        '- **Killed, or ended without a result:** check the effect first. Run it again only if the effect is absent, or where your role says a re-run is safe.\n' +
        '- **Expected to take longer than one call allows:** split it, or start it in the background writing its exit status to a new sentinel file (`cmd; echo $? > <file>`), call `scripts/concertino/await-sentinel.sh <file> ' +
        (claude ? '540' : '<seconds that fit in one call>') +
        '` until it prints `READY`, then read the file.';
    }
    case 'cwdGuard':
      // CON-174: literal first action for every worktree-bound role
      // (executor/evaluator/skeptic/auditor) — no per-role parameterization
      // needed (design.md Decision 4): the check carries no ROLE_LABEL, and
      // $WORKTREE_PATH/$BRANCH are already common vocabulary in every role's
      // Input section.
      return "Before any other read or write, capture your own ambient/inherited\n" +
        "cwd and verify it against `WORKTREE_PATH`/`BRANCH`:\n\n" +
        "1. Run `pwd -P` **alone** (nothing else in that Bash call) and capture its\n" +
        "   output.\n" +
        "2. Run `\"$WORKTREE_PATH/scripts/concertino/assert-cwd.sh\" \"<captured pwd>\" \"$WORKTREE_PATH\" \"$BRANCH\"`\n" +
        "   (always the absolute path under `$WORKTREE_PATH` — never a bare/relative\n" +
        "   invocation, since locating the check itself must not depend on the very\n" +
        "   ambient-cwd correctness being verified).\n" +
        "3. **On `FAIL <reason>`: BLOCKER-and-stop.** Report the mismatch verbatim and\n" +
        "   perform no other read or write — this can mean your ambient cwd resolves\n" +
        "   inside a *different* ticket's worktree (a mis-spawn), `WORKTREE_PATH` is\n" +
        "   missing, or `WORKTREE_PATH` itself is checked out to the wrong branch.\n" +
        "4. **On `READY ambient=... branch=...`: proceed normally** to the rest of your\n" +
        "   role's steps below. A normal spawn's ambient cwd is typically an *ancestor*\n" +
        "   of `WORKTREE_PATH` (the driver/orchestrator's own root), not `WORKTREE_PATH`\n" +
        "   itself — that is expected and is not a mismatch.";
    case 'findingRules':
      // CON-328: the skeptic's and the evaluator's shared rule for what blocks.
      return 'Every verdict passes one `finding=<class>[:<path>,<path>]` per finding. `behaviour` (the product does the wrong thing, or an acceptance criterion is not met), `security`, `contract` (an API, schema or binding spec disagrees with the code) and `proof` (a check that could not fail, or a false claim a criterion rests on) block; `record` (wording, line citations, tidiness of the change\'s own documents) does not.\n\n' +
        '- A blocking finding states how it fails, or would fail (an input, a mutation or a command). One with no way to fail is `record`, unless the next two rules block it.\n' +
        '- A false sentence in the argument or evidence offered for an acceptance criterion is `proof`, never `record`, however small the edit that fixes it. It blocks at every round, even on unchanged text.\n' +
        '- A `security` or `behaviour` defect you suspect but cannot confirm blocks: never `record`, never a note. Say what is unproven and what would settle it.\n' +
        '- Class by what goes wrong if this ships as it is, not by which file says so, and name every file the fix touches. A `design.md` flaw that would ship wrong behaviour is `behaviour`.\n' +
        '- `record` may name only the change\'s own proposal, design, tasks, reports and evidence, and the emitter checks. A refused emit never changes the verdict: a finding it will not take as `record` is blocking, so fix its class or file and decide again from these rules.\n' +
        '- A refusal has at least one blocking finding. A confirmation has none, and lists its `record` findings under `Fix before merge`, each with the exact edit. In a stack review a record note stays in the report and is no finding.';
    case 'fixtureLedger':
      // CON-157: one copy of the rule for every role that can create data.
      return 'A row in a datastore that outlives this run (a shared dev database: users, accounts, connectors, database roles and the like) stays there unless this run records it, by exact id. Files in a temporary directory, and a throwaway database your own test creates and drops, do not count.\n\n' +
        '- Immediately after you create each one, record it: `CONCERTINO_ROLE=<your role> scripts/concertino/fixtures.sh record <TICKET_ID> created <kind> <id> "<note>"`. `kind` is a short word such as `user` or `db-role`.\n' +
        '- Before you change a row you did not create, record it: `CONCERTINO_ROLE=<your role> scripts/concertino/fixtures.sh record <TICKET_ID> modified <kind> <id> "<what changes>"`. It is reported, not reverted.\n' +
        '- Never delete a row you did not create. Leave `teardown` to the orchestrator, and `release` to a person.\n' +
        '- If a record is refused or fails, say so in your report.';
    default: return '{{block:' + name + '}}';
  }
}

// CON-364: step 3 of the orchestrator's Setup. With `project.branchNaming` set,
// the project's rule replaces the built-in format, followed by the limits that
// keep the scripts and the run records working under any rule.
function branchNamingStep(c) {
  const rule = branchNamingRule(c.project.branchNaming);
  if (rule === null) {
    return '3. **Derive a branch name:** `[feature|task|bug]/[3-5-word-description]/[ticket-id]`\n' +
      '   (`feature/` net-new behavior; `task/` tests/tooling/infra; `bug/` regressions).';
  }
  const quoted = rule.split(/\r?\n/).map((l) => (l ? '   > ' + l : '   >')).join('\n');
  return [
    '3. **Derive a branch name** from this project\'s own rule, quoted as the project wrote it:',
    '',
    quoted,
    '',
    '   These limits hold under the rule:',
    '   - The last part of the name is `$TICKET_ID`, this run\'s id, and no other id.',
    '   - Build the other parts yourself from lowercase letters, digits and `-` (a version may also',
    '     hold single dots). Never paste ticket text into a command: the shell expands it before',
    '     any script can check it.',
    '   - Choose by the files the ticket is expected to change, and take the narrowest option the',
    '     rule allows. Do not pick a wider one to be safe.',
    '   - A resumed or held run keeps its branch. Never rename a branch: that breaks the worktree',
    '     path, the run records and an open PR.',
    '   - Take an option whose CI refuses other files only when the ticket leaves no doubt. Before',
    '     you push, check that CI would not refuse the change under this name. If it would, raise a',
    '     `BLOCKER` and let the human choose: drop the extra change, or start again on another',
    '     branch. Otherwise, when the ticket turns out to touch more, carry on under the old name.',
    '   - Note whatever the rule asks to have in the PR as `BRANCH_PR_NOTE`: write it when step 7',
    '     creates `workflow-state.md`, keep it on every later rewrite, and put it in the PR body and',
    '     in the body file given to `stack.sh offer`.'
  ].join('\n');
}

function renderBody(text, c, harness) {
  let out = text.split('<change-dir>').join(c.specProvider.changeDir);
  // CON-166: the planning-artifact ROOT (e.g. `openspec`), distinct from
  // `<change-dir>` (e.g. `openspec/changes/<name>`) — see lib/config.js's
  // `specProvider.changeRoot` derivation.
  out = out.split('<change-dir-root>').join(c.specProvider.changeRoot);
  out = out.split('<base>').join(c.project.baseBranch || 'main');
  out = out.replace(/\{\{block:([a-zA-Z]+)\}\}/g, (_, n) => block(n, c, harness));
  out = out.replace(/\{\{var:([a-zA-Z0-9_.]+)\}\}/g, (_, k) => getVar(c, k));
  // CON-364: last, so that nothing in the project's own text is expanded.
  return out.split('{{block:branchNaming}}').join(branchNamingStep(c));
}

// ---------- .concertino.env ----------------------------------------------
function envValue(v) { return "'" + String(v).replace(/'/g, "'\\''") + "'"; }
function renderEnv(c) {
  const L = [];
  L.push('CONCERTINO_BASE_BRANCH=' + envValue(c.project.baseBranch || 'main'));
  L.push('CONCERTINO_BASE_REMOTE=' + envValue(c.project.baseRemote || 'origin'));
  // CON-232: set-ticket-state.sh pushes only when this is exactly `true`.
  const tp = c.ticketProvider || {};
  L.push('CONCERTINO_TICKET_STATE_PUSH=' + (tp.pushStateChanges === true ? 'true' : 'false'));
  L.push('CONCERTINO_WORKTREE_BASE=' + envValue(c.worktree.base));
  L.push('CONCERTINO_FRONTEND_PORT_BASE=' + c.worktree.ports.frontendBase);
  L.push('CONCERTINO_BACKEND_PORT_BASE=' + c.worktree.ports.backendBase);
  L.push('CONCERTINO_ENV_FILES=' + envValue(c.worktree.envFiles.join(' ')));
  L.push('CONCERTINO_LINK_MODULES=' + envValue((c.worktree.linkModules || []).join(' ')));
  L.push('CONCERTINO_WORKTREE_HOOKS=' + envValue(c.worktree.hooks.join(';')));
  L.push('CONCERTINO_HARNESS=' + envValue(c.harnesses.length === 1 ? c.harnesses[0] : ''));
  // The set of harnesses with an implemented adapter (lib/config.js's
  // VALID_HARNESSES) — a sync-time snapshot bash scripts (setup-worktree.sh)
  // validate a per-ticket HARNESS_OVERRIDE against, so the "implemented
  // harnesses" list is never hand-duplicated in bash (CON-62 design.md
  // Decision 4).
  L.push('CONCERTINO_IMPLEMENTED_HARNESSES=' + envValue(VALID_HARNESSES.join(' ')));
  const dash = c.dashboard || {};
  const escalationTimeout = dash.escalationTimeoutMinutes != null
    ? dash.escalationTimeoutMinutes : DEFAULT_ESCALATION_TIMEOUT_MIN;
  L.push('CONCERTINO_ESCALATION_TIMEOUT_MIN=' + escalationTimeout);
  // CON-148: only emitted when opted in, so a project that omits `cleanup`
  // gets a byte-identical .concertino.env to before this change. `cleanup.sh`
  // sources this file (line 127) before reading the variable (line 501), and
  // the value goes through the same truthy set the script accepts.
  if (c.cleanup && c.cleanup.skipSync === true) {
    L.push('CONCERTINO_CLEANUP_SKIP_SYNC=1');
  }
  // CON-265: report-cost.sh records dollars only when asked to; an absent line
  // means tokens only.
  if (c.costTracking && c.costTracking.enabled === true) {
    L.push('CONCERTINO_COST_USD=1');
  }
  // CON-157: fixtures.sh's project commands. Only emitted when configured, so
  // every other project's .concertino.env stays byte-identical.
  const dd = c.devData || {};
  for (const k of ['delete', 'exists', 'probe']) {
    if (dd[k]) L.push('CONCERTINO_DEVDATA_' + k.toUpperCase() + '=' + envValue(dd[k]));
  }
  if (dd.timeoutSec) L.push('CONCERTINO_DEVDATA_TIMEOUT=' + envValue(dd.timeoutSec));
  if (dd.exempt && dd.exempt.length) {
    L.push('CONCERTINO_DEVDATA_EXEMPT=' + envValue(JSON.stringify(dd.exempt)));
  }
  // Claude Code's Anthropic-compatible client honors ANTHROPIC_BASE_URL (the
  // endpoint) and ANTHROPIC_AUTH_TOKEN (the credential). Two routes
  // (CON-75 design.md Decision 1): **gateway** — claude-code Ollama-routed
  // AND providers.ollama.gateway configured (unchanged behavior, confirmed
  // against LiteLLM's own "Configure Claude Code" docs, tasks.md 5.2) — or
  // **direct** — claude-code Ollama-routed with NO gateway configured,
  // pointing straight at providers.ollama.baseUrl (Ollama's own native
  // Anthropic-compatible endpoint). Never the credential VALUE, only the
  // name of the env var that should hold it (mirrors worktree.envFiles'
  // path-not-secret convention) when an operator names a real one via
  // apiKeyEnv; the operator's own shell/secrets manager is responsible for
  // actually setting that named variable (and ANTHROPIC_AUTH_TOKEN itself)
  // before launching Claude Code in that case.
  const ollama = c.providers && c.providers.ollama;
  const claudeOllamaHarness = ollama && (ollama.harnesses || []).includes('claude-code');
  if (claudeOllamaHarness && ollama.gateway) {
    L.push('ANTHROPIC_BASE_URL=' + envValue(ollama.gateway.baseUrl || ''));
    L.push('CONCERTINO_OLLAMA_GATEWAY_API_KEY_ENV=' + envValue(ollama.gateway.apiKeyEnv || ''));
  } else if (claudeOllamaHarness && ollama.baseUrl) {
    // Direct route (CON-75). Verified (design.md Decision 4): Claude Code's
    // own CLI requires a non-empty ANTHROPIC_AUTH_TOKEN/ANTHROPIC_API_KEY to
    // skip its interactive OAuth login, even though Ollama's endpoint itself
    // needs no credential — 'ollama-local' is an inert placeholder (not a
    // secret) that satisfies the CLI's own check. A project fronting its own
    // local Ollama with a REAL credential names the env var holding it via
    // providers.ollama.apiKeyEnv instead — name only, never the placeholder,
    // never the value itself.
    L.push('ANTHROPIC_BASE_URL=' + envValue(ollama.baseUrl));
    if (ollama.apiKeyEnv) {
      L.push('CONCERTINO_OLLAMA_API_KEY_ENV=' + envValue(ollama.apiKeyEnv));
    } else {
      L.push('ANTHROPIC_AUTH_TOKEN=' + envValue('ollama-local'));
    }
  }
  const ds = c.devServers || {};
  for (const side of ['backend', 'frontend']) {
    const s = ds[side];
    const U = side.toUpperCase();
    if (s) {
      L.push('CONCERTINO_' + U + '_CWD=' + envValue(s.cwd || '.'));
      L.push('CONCERTINO_' + U + '_START=' + envValue(s.start));
      L.push('CONCERTINO_' + U + '_HEALTH=' + envValue(s.health));
      L.push('CONCERTINO_' + U + '_TIMEOUT=' + (s.timeoutSec || 120));
    } else {
      L.push('CONCERTINO_' + U + '_START=' + envValue(''));
    }
  }
  return markRendered(L.join('\n') + '\n', '.concertino.env', 'lib/cli/render.js');
}

// ---------- speeds.json ----------------------------------------------------
// The sync-time-defaulted snapshot resolve-speed.sh reads at run time
// (design.md Decision 3) — exactly the config's `budgets`/`speeds`/
// `modelTiers`/`models` blocks, already merged with defaults by
// withDefaults(), not yet resolved to any one speed/harness. Harness-
// agnostic: one file serves every harness a project configures, the same
// way `speeds.<name>.roleTiers` and `modelTiers` themselves are.
function renderSpeedsJson(c) {
  // CON-65: `models` is c.models verbatim, and the Ollama provider map rides
  // along as its own `providers.ollama` block instead of being folded into
  // the explicit-model slots at render time (the pre-CON-65 approach). The
  // fold baked the PROJECT-level routing decision into the file, which made
  // a per-run flip impossible: once the local model occupied the explicit
  // slot, no runtime input could recover the subscription one. With both
  // kept separate, resolve-speed.sh applies resolveModel()'s exact
  // precedence itself at lookup time — explicit > provider map > tier, with
  // claude-code excluded from provider-model substitution only on the
  // **gateway** route (the gateway remaps hosted aliases; see
  // isOllamaRouted's comment in lib/config.js — CON-75 made this
  // route-conditional, not unconditional) — honoring CONCERTINO_PROVIDER as
  // the per-run override and `providers.ollama.harnesses` as the project
  // default. Same output as the fold for every pre-existing call path;
  // newly flippable per window.
  const speeds = {
    budgets: c.budgets,
    speeds: c.speeds,
    modelTiers: c.modelTiers,
    models: c.models,
  };
  if (c.providers && c.providers.ollama) {
    speeds.providers = {
      ollama: {
        harnesses: c.providers.ollama.harnesses || [],
        models: c.providers.ollama.models || {},
        // CON-75 design.md Decision 5: resolve-speed.sh (bash, no access to
        // raw config — only ever reads this already-defaulted snapshot) needs
        // the same "is claude-code on the gateway route" signal
        // lib/config.js's isOllamaRouted computes in JS, so it is rendered
        // here rather than re-derived from data the script does not have.
        gatewayConfigured: !!(c.providers.ollama.gateway),
      },
    };
  }
  return markRendered(JSON.stringify(speeds, null, 2) + '\n', 'speeds.json', 'lib/cli/render.js');
}

// ---------- gates.json ------------------------------------------------------
// CON-234: the list run-gate.sh looks a gate id up in. CON-264 adds the reuse
// settings, so the script never reads the project config.
function renderGatesJson(c) {
  return markRendered(JSON.stringify({ gates: gateList(c), reuse: c.gateReuse }, null, 2) + '\n', 'gates.json', 'lib/cli/render.js');
}

module.exports = { renderBody, renderEnv, renderSpeedsJson, renderGatesJson };
