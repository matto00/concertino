#!/usr/bin/env node
'use strict';

// CON-335: PreToolUse and PostToolUse hook on AskUserQuestion. It never blocks
// or alters the call and always exits 0. The logic is lib/ask/record.js.

try {
  const { handle } = require('../../lib/ask/record');
  const out = handle(JSON.parse(require('fs').readFileSync(0, 'utf8')));
  if (out) process.stdout.write(JSON.stringify(out));
} catch (_) {
  // A payload that cannot be read says nothing about which session this is.
}
