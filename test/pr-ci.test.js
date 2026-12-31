'use strict';
// CON-362, CON-368: the shape of .github/workflows/pr-ci.yml, read as text (the
// project has no YAML parser). The required checks `test (16)` and `test (22)`
// run this file by itself, on a checkout with nothing installed, so it may use
// nothing but what Node brings.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const WORKFLOW = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', 'pr-ci.yml'), 'utf8');

test('pr-ci.yml runs every part for each version, and each required check needs all of its own', () => {
  const jobs = Object.fromEntries(WORKFLOW.split(/^jobs:\n/m)[1].split(/^ {2}(?=[\w-]+:\n)/m)
    .filter((block) => /^[\w-]+:\n/.test(block))
    .map((block) => [block.slice(0, block.indexOf(':')), block.replace(/^\s*#.*\n/gm, '')]));
  assert.deepEqual(Object.keys(jobs), ['part-16', 'part-22', 'test-16', 'test-22']);

  const shards = [...WORKFLOW.matchAll(/^\s*shard: \[(.*)\]$/gm)];
  assert.equal(shards.length, 1, 'one matrix, shared by both part jobs');
  const n = shards[0][1].split(',').length;
  assert.deepEqual(shards[0][1].split(',').map(Number), Array.from({ length: n }, (_, i) => i + 1));
  assert.deepEqual([...WORKFLOW.matchAll(/^\s*run: npm test(.*)$/gm)].map((m) => m[1]),
    [` -- --shard \${{ matrix.shard }}/${n}`]);
  assert.match(jobs['part-16'], /strategy: &parts[\s\S]*fail-fast: false[\s\S]*shard: \[[\s\S]*steps: &steps/);
  assert.match(jobs['part-22'], /strategy: \*parts\n[\s\S]*steps: \*steps\n/);

  for (const v of [16, 22]) {
    assert.match(jobs[`part-${v}`], new RegExp(`NODE_VERSION: ${v}\n`));
    const check = jobs[`test-${v}`];
    assert.match(check, new RegExp(`name: test \\(${v}\\)\n`));
    assert.match(check, new RegExp(`needs: part-${v}\n`));
    assert.match(check, /^ {4}if: always\(\)\n/m);
    assert.match(check, /id: shape\n {8}shell: bash\n {8}run: node --test test\/pr-ci\.test\.js\n/);
    assert.match(check, new RegExp(`RESULT: \\$\\{\\{ needs\\.part-${v}\\.result \\}\\}\n`));
    assert.match(check, /SHAPE: \$\{\{ steps\.shape\.outcome \}\}\n/);
    assert.match(check, /\[ "\$RESULT" = success \] && \[ "\$SHAPE" = success \]/);
  }
});

// CON-368: the whole workflow, without comment lines and blank lines. There are
// many ways to ignore a failure, so this states what is there instead of what
// may not be. A change to the workflow needs the same change here.
const EXPECTED_WORKFLOW = `name: PR CI
on:
  pull_request:
    branches: [main]
  push:
    branches: [main]
permissions:
  contents: read
jobs:
  part-16:
    name: part (16, \${{ matrix.shard }})
    runs-on: ubuntu-latest
    strategy: &parts
      fail-fast: false
      matrix:
        shard: [1, 2]
    env:
      NODE_VERSION: 16
    steps: &steps
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: actions/setup-node@v4
        with:
          node-version: \${{ env.NODE_VERSION }}
      - name: Configure git identity
        run: |
          git config --global user.name "github-actions[bot]"
          git config --global user.email "github-actions[bot]@users.noreply.github.com"
      - name: Self-test
        run: npm test -- --shard \${{ matrix.shard }}/2
  part-22:
    name: part (22, \${{ matrix.shard }})
    runs-on: ubuntu-latest
    strategy: *parts
    env:
      NODE_VERSION: 22
    steps: *steps
  test-16:
    name: test (16)
    needs: part-16
    if: always()
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Workflow shape
        id: shape
        shell: bash
        run: node --test test/pr-ci.test.js
      - name: Every part passed
        if: always()
        shell: bash
        env:
          RESULT: \${{ needs.part-16.result }}
          SHAPE: \${{ steps.shape.outcome }}
        run: |
          echo "parts: $RESULT, workflow shape: $SHAPE"
          [ "$RESULT" = success ] && [ "$SHAPE" = success ]
  test-22:
    name: test (22)
    needs: part-22
    if: always()
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Workflow shape
        id: shape
        shell: bash
        run: node --test test/pr-ci.test.js
      - name: Every part passed
        if: always()
        shell: bash
        env:
          RESULT: \${{ needs.part-22.result }}
          SHAPE: \${{ steps.shape.outcome }}
        run: |
          echo "parts: $RESULT, workflow shape: $SHAPE"
          [ "$RESULT" = success ] && [ "$SHAPE" = success ]
`;

const withoutComments = (text) => text.split('\n').filter((line) => !/^\s*(#|$)/.test(line))
  .map((line) => `${line}\n`).join('');
const assertExpectedWorkflow = (text) => assert.equal(withoutComments(text), EXPECTED_WORKFLOW);

test('pr-ci.yml is exactly the expected workflow', () => assertExpectedWorkflow(WORKFLOW));

// Each way of letting a required check pass over a failure, applied to a copy.
// Only the first match changes: `test-16`, or the steps the part jobs share.
const after = (line, added) => (text) => text.replace(`${line}\n`, `${line}\n${added}\n`);
const instead = (line, other) => (text) => text.replace(`${line}\n`, other === null ? '' : `${other}\n`);
const checkout = '    steps:\n      - uses: actions/checkout@v4';
const shapeName = '      - name: Workflow shape';
const resultName = '      - name: Every part passed';
const resultIf = `${resultName}\n        if: always()`;
const collect = '          [ "$RESULT" = success ] && [ "$SHAPE" = success ]';
const BYPASSES = {
  'a part job may continue on error': after('  part-16:', '    continue-on-error: true'),
  'a part step may continue on error': after('      - name: Self-test', '        continue-on-error: true'),
  'a check job may continue on error': after('  test-16:', '    continue-on-error: true'),
  'the checkout of a check job may continue on error': after(checkout, '        continue-on-error: true'),
  'the shape step may continue on error': after(shapeName, '        continue-on-error: true'),
  'the collecting step may continue on error': after(resultName, '        continue-on-error: true'),
  'the shape step is disabled': after(shapeName, '        if: false'),
  'the collecting step is disabled': instead(resultIf, `${resultName}\n        if: false`),
  'the collecting step no longer runs after a failure': instead(resultIf, resultName),
  'the shape step has no id': instead('        id: shape', null),
  'the shape step has another id': instead('        id: shape', '        id: other'),
  'the step reads the conclusion, not the outcome': (text) => text.replace('steps.shape.outcome', 'steps.shape.conclusion'),
  'the shape step does not run the test': instead('        run: node --test test/pr-ci.test.js', '        run: echo ok'),
  'the workflow shape is not required': instead(collect, '          [ "$RESULT" = success ]'),
  'the two results are not chained': instead(collect, '          [ "$RESULT" = success ]; [ "$SHAPE" = success ]'),
  'the collecting command has || true': instead(collect, `${collect} || true`),
  'the collecting command has ; true': instead(collect, `${collect}; true`),
  'a command follows the collecting command': after(collect, '          true'),
  'the collecting step runs without -e': instead(resultIf, `${resultIf}\n        shell: bash {0}`),
  'a step follows the collecting step': after(collect, '      - run: echo done'),
  'the test command ignores a failure': (text) => text.replace('/2\n', '/2 || true\n'),
};

for (const [name, apply] of Object.entries(BYPASSES)) {
  test(`the workflow test fails when ${name}`, () => {
    const changed = apply(WORKFLOW);
    assert.notEqual(changed, WORKFLOW, 'the change did not apply');
    assert.throws(() => assertExpectedWorkflow(changed), assert.AssertionError);
  });
}
