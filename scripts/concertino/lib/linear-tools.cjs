// concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/lib/linear-tools.cjs (the next sync overwrites local edits)
'use strict';
// CON-324: the one home of the Linear MCP server and tool names.
//
// The Claude Code tool lists and the role text (lib/cli/) and the agent guard
// take the names from here. It is rendered beside the guard, because a consuming
// project has no lib/. Linear renamed its tools once: change them here, and
// check the call shapes written out in lib/cli/render.js.
//
// Plain `.cjs` with no dependencies, so a consuming repo with "type": "module"
// cannot break it.

const SERVER = 'linear';
const TOOLS = Object.freeze({ read: 'RetrieveEntities', update: 'UpdateIssue', comment: 'PostComment', create: 'CreateIssue' });
const READ_TOOLS = Object.freeze([TOOLS.read]);
const WRITE_TOOLS = Object.freeze([TOOLS.update, TOOLS.comment, TOOLS.create]);

// CON-332: the ticket definition names it for the duplicate check. No role is given it.
const SEARCH_TOOL = 'SearchEntities';

// 'write' is the read tools plus the write tools. A role not listed gets none.
const ROLE_ACCESS = Object.freeze({ orchestrator: 'write', executor: 'none', evaluator: 'read', skeptic: 'read', auditor: 'read' });

const toolName = (tool) => 'mcp__' + SERVER + '__' + tool;

function toolsForRole(role) {
  const access = ROLE_ACCESS[role];
  if (access === 'write') return READ_TOOLS.concat(WRITE_TOOLS).map(toolName);
  return access === 'read' ? READ_TOOLS.map(toolName) : [];
}

// ---------- the calls that file or change a ticket ---------------------------------
// save_issue is the name before the rename. A connector may still serve it.
const FILING_TOOLS = Object.freeze([TOOLS.create, TOOLS.update, 'BulkUpdateIssue', 'save_issue']);

// A Linear server: its name holds "linear" in any case (the plain server, the
// claude.ai connector by name), or is a UUID (the connector's other prefix).
const UUID = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';
const FILING_MATCHER_SOURCE = 'mcp__(?:.*[Ll][Ii][Nn][Ee][Aa][Rr].*|' + UUID + ')__(' + FILING_TOOLS.join('|') + ')';
const FILING_NAME = new RegExp('^' + FILING_MATCHER_SOURCE + '$');

// The short tool name of a call that files or changes a ticket, or null.
function filingTool(name) {
  const m = typeof name === 'string' ? FILING_NAME.exec(name) : null;
  return m ? m[1] : null;
}

// One name per server form and filing tool: what a hook matcher has to cover.
const SAMPLE_SERVERS = [SERVER, 'claude_ai_Linear', '00000000-0000-0000-0000-000000000000'];
const SAMPLE_FILING_NAMES = Object.freeze([].concat(...SAMPLE_SERVERS.map((s) => FILING_TOOLS.map((t) => 'mcp__' + s + '__' + t))));

module.exports = {
  SERVER, TOOLS, SEARCH_TOOL, READ_TOOLS, WRITE_TOOLS, ROLE_ACCESS, FILING_TOOLS,
  toolName, toolsForRole, filingTool, FILING_MATCHER_SOURCE, SAMPLE_FILING_NAMES,
};
