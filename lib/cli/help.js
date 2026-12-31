'use strict';

const { cyan, dim, banner } = require('./shared');

// Per-command usage text, extracted from what used to be a single monolithic
// template string in help() — now the one source of truth reused by both
// `concertino help` (the full listing, composed below in USAGE_ORDER) and
// each subcommand's own `--help`/`-h` check (printUsage(cmdName)). Keep
// each block's exact text/formatting in sync with what `concertino help`
// used to render verbatim for that command — see tasks.md 2.4 for the
// byte-for-byte parity check.
const USAGE = {
  init: `  ${cyan('concertino init')} ${dim('[--out=DIR] [--core=PATH]')}
      Interactive setup (TUI): write concertino.config.json, copy scripts + laws,
      scaffold the spec provider, then auto-sync agent files.
      Flags:
        ${dim('--example=helio|generic|opencode-ollama')}   skip prompts; start from an example profile
        ${dim('--yes')}                     skip prompts; use generic defaults + gate detection
        ${dim('--openspec-init')}           force openspec install + init (non-interactive)
        ${dim('--no-spec-setup')}           don't touch the spec provider
        ${dim('--core=PATH')}               render from PATH instead of the auto-detected core`,

  sync: `  ${cyan('concertino sync')} ${dim('[--config=PATH] [--out=DIR] [--harness=claude-code,codex,opencode] [--core=PATH] [--dry-run]')}
      Render the harness files (Claude agents/command, Codex AGENTS.md/.codex,
      OpenCode opencode.json/.opencode) and regenerate .concertino.env from the
      config. Re-run after every edit. Destructive: whole-file regeneration,
      no confirmation prompt — run ${cyan('concertino diff')} first to preview.
      Prints a provenance line before writing anything: the resolved binary
      path as invoked, whether it's a linked global (npm-linked to a dev
      checkout) vs. a plain install, and the resolved ${dim('core/')} root.
      By default renders from the target's own ${dim('core/')} when the target is a
      git worktree of the same repo the CLI's own code lives in (with a note
      if the two differ); ${dim('--core=PATH')} forces a specific core explicitly.
      ${dim('--dry-run')} prints filenames only (would write/would copy) — no
      diff content, no changed/unchanged distinction; use
      ${cyan('concertino diff')} for a content-level preview.`,

  update: `  ${cyan('concertino update')} ${dim('<key=value> [...] [--config=PATH] [--out=DIR] [--core=PATH] [--dry-run]')}
      Update one or more config fields using dot-notation, then re-sync.
      Examples:
        ${dim('concertino update models.claude-code.skeptic=opus models.claude-code.evaluator=haiku')}
        ${dim('concertino update models.codex.auditor=gpt-5.1-codex')}
        ${dim('concertino update project.name=myapp budgets.executionCycles=5')}
        ${dim('concertino update agentMerge.enabled=true agentMerge.mergeMethod=squash')}`,

  validate: `  ${cyan('concertino validate')} ${dim('[--config=PATH] [--out=DIR] [--ticket=ID]')}
      Check concertino.config.json for errors and warnings before syncing.
      With --ticket=ID, also live-fetches that ticket (ticketProvider.kind
      "linear" or "local"/"manual") and validates any harness:<value>
      override it declares.`,

  diff: `  ${cyan('concertino diff')} ${dim('[--config=PATH] [--out=DIR] [--harness=...] [--core=PATH]')}
      Show a unified diff between what sync would write and what's on disk —
      the content-level preview for a destructive ${cyan('concertino sync')}.
      Covers every file sync can write: rendered role/command files,
      ${dim('scripts/concertino/*')}, ${dim('.concertino/laws/*')},
      ${dim('.concertino/workflow-state.template.md')}, ${dim('.claude/settings.json')}
      (merged result), ${dim('AGENTS.md')} (merged region), and the codex
      role/prompt files — so a local edit anywhere sync touches shows up as
      a pending loss before it happens. Runs the full template render;
      nothing is written. Also prints the same provenance line ${cyan('sync')} does.`,

  doctor: `  ${cyan('concertino doctor')} ${dim('[--config=PATH] [--out=DIR] [--core=PATH]')}
      Check the environment: node, git, gh auth, claude CLI, Codex CLI (if
      harness includes codex), Linear MCP (if ticket provider is linear),
      Playwright (if ui.enabled). Also byte-compares the rendered artifacts
      against core and warns when they have drifted. Always reports which
      core path it compared against, and whether it was forced via --core.
      Exit status 1 means an error-level prerequisite; all else is a warning.
      Exit status 0 says nothing about artifact health: drifted, missing or
      unrendered artifacts only warn, so do not gate on doctor for them.`,

  watch: `  ${cyan('concertino watch')} ${dim('[--config=PATH] [--out=DIR]')}
      Live fleet dashboard: every active run, its phase, gates,
      and escalations. ↵ attaches, n starts a run, q quits. Needs tmux.
      Also prunes eligible run logs once, best-effort, at startup.
      Explicit alias for bare ${cyan('concertino')} above — both launch the
      same dashboard.`,

  prune: `  ${cyan('concertino prune')} ${dim('[--dry-run] [--config=PATH] [--out=DIR]')}
      Remove event logs under .concertino/runs/ that are both terminal (a
      run.end event was logged) and older than dashboard.retentionDays
      (default 30). A run with no run.end event is never removed, regardless
      of age. ${dim('--dry-run')} reports what would be removed without
      touching disk.`,

  upgrade: `  ${cyan('concertino upgrade')} ${dim('[--out=DIR]')}
      Scan generated files for stale concertino version markers and report
      which need a re-sync.`,

  gates: `  ${cyan('concertino gates')} ${dim('[--run=NAME] [--config=PATH] [--out=DIR]')}
      Without --run: list all configured gates with their commands.
      With --run: execute that gate's command against the project root.`,

  eject: `  ${cyan('concertino eject')} ${dim('--role=<orchestrator|executor|evaluator|skeptic|auditor> [--harness=claude-code[,codex,opencode]] [--config=PATH] [--out=DIR] [--core=PATH]')}
      Print the fully-rendered agent file for a role to stdout. Respects
      local template overrides in .concertino/roles/. Useful for debugging
      exactly what an agent is reading. --harness accepts a comma-separated
      list, same as sync/diff; naming more than one prints each harness's
      section in turn, preceded by a "# ---- harness: <name> ----" header —
      the default single-harness case (claude-code, unchanged) prints the
      raw rendered file with no header. The codex harness only supports
      executor, evaluator, and auditor (the optional worker-dispatch roles);
      claude-code and opencode support all five roles.
      Example: ${dim('concertino eject --role=executor | less')}`,

  migrate: `  ${cyan('concertino migrate')} ${dim('[--config=PATH] [--out=DIR] [--dry-run]')}
      Add any config fields that are missing (new defaults from a newer
      version of concertino). Never overwrites existing values.`,

  answer: `  ${cyan('concertino answer')} ${dim('<ticket> <value> [--escalation-id <id>] [--sub <index> [--total <n>]] [--channel=<c>] [--out=DIR]')}
      Answer a pending escalation from outside the dashboard TUI (e.g. from a
      chat session) — the same authoritative write path the dashboard's own
      escalation screen uses.
      ${dim('--escalation-id <id>')} names the escalation answered. Without it
      the latest one is answered, but only when it is the only one open: with
      several open, nothing is recorded and each open escalation is listed with
      a command that names its id. An unknown id, an unknown option, a missing
      option value, a repeated option or more than two words are refused, and
      every refusal says that nothing was recorded. The run's log is the one
      ${dim('emit-event.sh')} writes to (the main checkout, ticket in upper
      case), also when this runs inside a worktree.
      For a multi-part escalation, ${dim('--sub <index>')} is 1-based (the
      first sub-question is ${dim('--sub 1')}), matching the dashboard
      wizard's "sub-question N of total" display and this command's own
      "(sub N/total)" confirmation. An out-of-range index (< 1 or > --total)
      is rejected before anything is written.
      The real sub-question count is read from the ticket's own
      ${dim('escalation.raised')} event whenever one exists: ${dim('--sub')}
      with no ${dim('--total')} derives it automatically, and a ${dim('--total')}
      that does not match the real count is refused outright (never silently
      honoured — a wrong total would otherwise resize ${dim('answer.json')}
      and could drop already-recorded answers). Answering a real multi-part
      escalation with no ${dim('--sub')} at all is refused, not silently
      recorded as a single-question answer. ${dim('--total')} stays required
      only when no ${dim('escalation.raised')} event exists to check against.
      Exit status: 0 answered, 1 nothing was recorded, 2 already answered, 3
      the answer is stored but ${dim('escalation.answered')} was NOT logged
      (the gate stays closed; tell the driver, who records it by hand).`,

  rule: `  ${cyan('concertino rule')} ${dim('<escalation-id> <option> --reason "<why>" [--out=DIR]')}
      Record the driver session's own ruling, as the driver's. It accepts
      follow-up triage and one extra round per gate per run, for a run whose
      orchestrator was spawned. Everything else is refused and is the owner's,
      including any option that passes a refused gate. Exit status: 0
      recorded, 1 refused, 2 already answered. See docs/driver-rulings.md.`,

  ask: `  ${cyan('concertino ask')} ${dim('<escalation-id> --question "<wording>" --option "<label>=<option>" [--means "<text>"] ... [--out=DIR]')}
      Register the wording of an open escalation as a form question and print
      the exact AskUserQuestion input. Map every option of the escalation; give
      one --question group per sub-question, in order (at most 4). The plugin's
      hook then records the owner's answer. That record closes nothing: the
      current answer paths still close the question. A gate accepts it only
      after it verifies (${dim('concertino verify')}). An escalation whose records do
      not verify is refused. See docs/form-answers.md.`,

  verify: `  ${cyan('concertino verify')} ${dim('<escalation-id> [--out=DIR]')}
      Say whether the owner answered an escalation, by comparing the hook's
      record with Claude Code's own transcript, on every call. Prints one JSON
      line. Exit status: 0 the owner answered, 10 the driver ruled within its
      powers, 11 open (no form answer), 12 a record or claim does not match or
      cannot be checked, 1 usage error. It does not stop a forged record. See
      docs/form-answers.md.`,

  completion: `  ${cyan('concertino completion')} ${dim('[fish|zsh|bash]')}
      Print a shell completion script. Defaults to fish.
      Usage: ${dim('concertino completion fish | source  # fish')}
             ${dim('source <(concertino completion bash)  # bash')}`,

  report: `  ${cyan('concertino report')} ${dim('<name> [--config=PATH] [--out=DIR]')}
      Run a read-only, on-demand report. Never writes, mutates, or emits
      an event.
      Known reports:
        ${dim('followup-survival')}   Fraction of origin_kind=followup tickets
                              reaching a completed state, segmented by
                              origin_role/suggested_by/triage.overlap and
                              bucketed by filing week. Two tiers — provenance
                              (ticket.filed events, authoritative) and
                              recovered-heuristic (text matching, indicative
                              only) — are always reported separately, never
                              summed. Requires ${dim('LINEAR_API_KEY')}.
        ${dim('parked')}              The owner's monthly review list (CON-295): open
                              tickets that carry ${dim('ticketProvider.followUpPolicy')}'s
                              parked label, oldest first, with priority, age,
                              title and link, and a note on any that breaks the
                              policy. Near misses of the label (case or
                              white space) are listed too. Needs the
                              policy set. A failed or cut-off read is an
                              error, never "none". Linear needs
                              ${dim('LINEAR_API_KEY')}; GitHub needs ${dim('gh')}.
        ${dim('tokens')}              Tokens per merged ticket, by role and speed preset,
                              from the local event logs: fresh input, cache
                              writes, cache reads and output, never summed.
                              Tickets with missing or partial records are
                              listed as unknown, not averaged. ${dim('--json')} prints
                              every figure.
        ${dim('rounds')}              Review verdicts per delivered ticket by gate, gate
                              re-runs after the PR, finding classes and defects
                              found after merge (CON-328).
                              ${dim('[--runs=DIR] [--since=YYYY-MM-DD] [--first=N] [--defects=FILE]')}
                              Without a defect list that figure is not measured.
      Example: ${dim('concertino report followup-survival')}`,

  fleet: `  ${cyan('concertino fleet')} ${dim('[--json] [--all] [--tickets=A,B] [--out=DIR]')}
      Read-only snapshot of every active run under .concertino/runs: ticket,
      status, phase, cycle, gates, elapsed, current agent. Delivered (done)
      runs are hidden unless ${dim('--all')}; failed runs stay. Writes nothing except the
      ticket-detail cache when ${dim("--tickets")} is given.
      ${dim('--json')} prints the full snapshot (project, and per run the reducer's
      run model plus driverSession, prUrl, ticket_doc, pendingAnswer, a
      20-event timeline and currentAgent) — the feed for the Claude Code
      fleet pane. Resolves the main checkout from a
      worktree cwd, so it works from inside a run's worktree too.
      ${dim('--tickets=A,B')}  also attach each listed ticket's Linear detail
                     (description, state, assignee, priority, labels, newest
                     comments) as ticket_meta, cached 20 s per ticket in
                     .concertino/cache/fleet-tickets.json. Linear only; needs
                     LINEAR_API_KEY.`,

  queue: `  ${cyan('concertino queue')} ${dim('[--json] [--out=DIR] [--config=PATH]')}
      The project's one queue of planned tickets (.concertino/queue.json in the
      main checkout): what runs, what comes next in order, and why each ticket
      waits. It starts nothing and clears no gate. See docs/queue.md.
        ${dim('queue add <ID> --why "..." [--title T] [--at N | --before ID] [--after ID:"why"]...')}
        ${dim('                 [--gate "text"] [--hold "why" [--hold-for who]] [--batch "A,B"] [--by owner|driver]')}
        ${dim('queue set <ID>')}     the same fields, plus --gate-met --no-gate --no-hold --no-after [ID] --no-batch
        ${dim('queue move <ID> --at N | --before ID')}
        ${dim('queue drop <ID> --why "..."')}
        ${dim('queue next [--session ID] [--json]')}   claim the first ticket that passes ticket check;
                 exit 3 when there is none, 1 when a ticket could not be checked
        ${dim('queue plan [--lanes N] [--note "..."]')}`,

  ticket: `  ${cyan('concertino ticket check')} ${dim('<ID> [--json] [--out=DIR] [--config=PATH]')}
      Say whether a ticket is ready to start: it has every part of the ticket
      format, no open decision or blocker, and no line or migration number
      outside its Agent notes. Reads Linear (${dim('LINEAR_API_KEY')}) or GitHub
      (${dim('gh')}) and writes nothing. Exit status: 0 ready, 3 not ready, 2 could
      not be checked, 1 usage error. See docs/ticket-check.md.`,

  next: `  ${cyan('concertino next')} ${dim('<ID> [--json] [--out=DIR]')}
      Name the one thing a run has to do now, from the first executor to the
      last review. Reads the run's log and worktree and writes nothing; no run
      is driven by it yet. Exit status: 0 an action, 3 this part of the run is
      not covered, 1 usage error.`,

  done: `  ${cyan('concertino done')} ${dim('<ID> <action-id> [--json] [--out=DIR]')}
      Check on record that the action ${cyan('next')} named has happened. Writes nothing
      and passes no gate. Exit status: 0 done, 3 not done, 1 usage error.`,
};

// Display order for the aggregate `concertino help` listing — preserved
// exactly as it was before the per-command extraction (tasks.md 2.3/2.4).
const USAGE_ORDER = [
  'init', 'sync', 'update', 'validate', 'diff', 'doctor', 'watch', 'prune',
  'upgrade', 'gates', 'eject', 'migrate', 'answer', 'ask', 'rule', 'verify', 'completion', 'report', 'fleet', 'queue', 'ticket', 'next', 'done',
];

// Prints banner() + one command's own usage block — used by every `cmd*`
// function's `--help`/`-h` check. Deliberately excludes the aggregate
// listing's trailing "Docs: ..." footer line: that line is a footer for the
// whole `concertino help` listing, not any single command (design.md
// Decision 3).
function printUsage(cmdName) {
  console.log(banner());
  console.log(USAGE[cmdName]);
}

function help() {
  console.log(banner());
  console.log(`render the agent orchestra from ${dim('core/')} + your project config.

  ${cyan('concertino')} ${dim('[--config=PATH] [--out=DIR]')}
      Launch the live fleet dashboard — same as ${cyan('concertino watch')} below.
      This is the default when no subcommand is given.

${USAGE_ORDER.map((name) => USAGE[name]).join('\n\n')}

  ${cyan('concertino --version')}

  ${cyan('concertino help')}

Docs: ${dim('docs/quickstart.md · docs/config-reference.md · docs/adapting-to-your-project.md')}`);
}

module.exports = { help, printUsage };
