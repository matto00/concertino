'use strict';
// CON-362 (design.md D9): compares a CI job log of the old chain with the log
// of the new runner, a CI job log or a plain `npm test` output.
//   node compare.js <old log> <new log>
// For a sharded run, the new log is the lines of both part jobs of one version
// (`grep -E '^part \(22, ' <run log>`).
const fs = require('node:fs');

// `gh run view --log` prefixes "job<TAB>step<TAB>timestamp ".
const lines = (file) => fs.readFileSync(file, 'utf8').split('\n')
  .filter((l) => !l.includes('\t') || /^[^\t]*\t(Self-test|UNKNOWN STEP)\t/.test(l))
  .map((l) => l.replace(/^[^\t]*\t[^\t]*\t\uFEFF?\d{4}-\d\d-\d\dT[\d:.]+Z /, ''));

// Run-specific values inside a check name.
const normalise = (l) => l
  .replace(/\/(tmp|home)\/[^\s'")\]:]+/g, '<path>')
  .replace(/\b[0-9a-f]{7,40}\b/g, '<hex>')
  .replace(/\d{2,}/g, '<n>')
  .trimEnd();

const isCheck = (l) => /^\s*(ok {2,}|FAIL\b|PASS\b)/.test(l);
const total = (ls, key) => ls.reduce((sum, l) => sum + Number((l.match(new RegExp(`^# ${key} (\\d+)$`)) || [0, 0])[1]), 0);

function readOld(file) {
  const all = lines(file);
  // One batch of node tests first, then the shell files.
  const end = all.findIndex((l) => l.startsWith('# duration_ms'));
  const node = all.slice(0, end + 1);
  return { node, checks: all.slice(end + 1).filter(isCheck).map(normalise) };
}

function readNew(file) {
  const node = []; const checks = []; const silent = []; const counts = new Map();
  let name = null;
  for (const line of lines(file)) {
    const head = line.match(/^=== (\S+): /);
    if (head) { name = head[1]; if (name.endsWith('.sh')) counts.set(name, 0); continue; }
    if (line.startsWith('test runner:')) name = null;
    if (!name) continue;
    if (name.endsWith('.js')) {
      if (name !== 'test/runner.test.js') node.push(line);
    } else if (isCheck(line)) {
      checks.push(normalise(line));
      counts.set(name, counts.get(name) + 1);
    }
  }
  for (const [n, c] of counts) if (!c) silent.push(n);
  return { node, checks, shellFiles: counts.size, silent };
}

// Members of a that b lacks, counted.
function minus(a, b) {
  const have = new Map();
  for (const x of b) have.set(x, (have.get(x) || 0) + 1);
  return a.filter((x) => {
    const n = have.get(x) || 0;
    have.set(x, n - 1);
    return n <= 0;
  });
}

const [oldFile, newFile] = process.argv.slice(2);
const before = readOld(oldFile);
const after = readNew(newFile);
console.log(`node tests/pass/fail/skipped, old batch: ${['tests', 'pass', 'fail', 'skipped'].map((k) => total(before.node, k)).join(' ')}`);
console.log(`node tests/pass/fail/skipped, new per-file sum without runner.test.js: ${['tests', 'pass', 'fail', 'skipped'].map((k) => total(after.node, k)).join(' ')}`);
console.log(`shell check lines: old ${before.checks.length}, new ${after.checks.length}`);
console.log(`new shell files: ${after.shellFiles}, of which ${after.shellFiles - after.silent.length} printed check lines`);
for (const n of after.silent) console.log(`  no check lines: ${n}`);
for (const [label, set] of [['only in old', minus(before.checks, after.checks)], ['only in new', minus(after.checks, before.checks)]]) {
  console.log(`${label}: ${set.length}`);
  for (const l of set.sort()) console.log(`  ${l}`);
}
