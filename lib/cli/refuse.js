'use strict';

// The CLI side of lib/removed.js: print each finding and exit non-zero.

const { findRemoved } = require('../removed');
const { red, read } = require('./shared');

// The findings for the config file at `cfgPath`, or [] when it does not parse
// (the caller's own JSON.parse reports that).
function removedInFile(cfgPath) {
  const text = read(cfgPath);
  let obj;
  try { obj = JSON.parse(text); } catch (_) { return []; }
  return findRemoved(obj, { text, cfgPath });
}

function exitOnFindings(findings) {
  if (!findings.length) return;
  for (const f of findings) console.error(red('error: ') + f.message);
  process.exit(1);
}

const refuseRemovedConfig = (cfgPath) => exitOnFindings(removedInFile(cfgPath));

module.exports = { removedInFile, exitOnFindings, refuseRemovedConfig };
