'use strict';
// CON-261: the agent guard. Tables of refused and allowed calls per rule,
// payload failures, and the real process over stdin.
//
// Every env file below lives in a mkTmpDir() project and holds an invented
// value. No real env file is ever read.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { mkTmpDir } = require('./support/tmp');

const GUARD = path.resolve(__dirname, '..', 'core', 'scripts', 'agent-guard.cjs');
const { evaluate } = require(GUARD);

// ---------- fixture project ------------------------------------------------
const P = fs.realpathSync(mkTmpDir('con261-guard-'));
function put(rel, body) {
  const abs = path.join(P, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, body);
}
put('backend/.env', 'DATABASE_URL=invented-value-1\n');
put('backend/.env.example', 'DATABASE_URL=\n');
put('backend/src/a.txt', 'hello\n');
put('.env', 'TOKEN_X=invented-value-2\n');
put('scripts/concertino/.concertino.env', "X='invented-value-3'\n");
put('wt/backend/.env', 'DATABASE_URL=invented-value-4\n');
put('clean/src/a.txt', 'hello\n');
put('skipdir/node_modules/pkg/.env', 'A=invented\n');
put('skipdir/.git/.env', 'A=invented\n');
put('skipdir/src/b.txt', 'b\n');
put('dest/keep.txt', 'k\n');
fs.symlinkSync(path.join(P, 'backend', '.env'), path.join(P, 'clean', 'innocent.txt'));
const ELSEWHERE = path.join(P, 'clean');

const OPTS = { refuseInPlaceEdits: true };
function bash(cmd, extra) {
  return Object.assign({ tool_name: 'Bash', tool_input: { command: cmd }, cwd: P }, extra || {});
}
function sub(cmd) { return cmd.split('${P}').join(P); }

// ---------- env-file-read: refused ----------------------------------------
const REFUSE_ENV_FILE = [
  'cat backend/.env',
  'cat .env',
  'cat ./backend/.env.local',
  'cat backend/.env.deploy',
  'cat backend/.env.production',
  'cat backend/.env~',
  'head -n 3 backend/.env',
  'tail backend/.env',
  'less backend/.env',
  'bat backend/.env',
  'grep DATABASE_URL backend/.env',
  'grep -c DATABASE_URL backend/.env',
  'grep -l DATABASE_URL backend/.env',
  'grep -n -e FOO -e BAR backend/.env',
  'egrep "^A" backend/.env',
  'rg DATABASE_URL backend/.env',
  'awk "{print}" backend/.env',
  'sed -n 1p backend/.env',
  'cut -d= -f1 backend/.env',
  'source backend/.env',
  '. backend/.env',
  'cat < backend/.env',
  'cat "backend/.env"',
  "cat 'backend/.env'",
  "cat backend/'.env'",
  'cat backend/.e"nv"',
  'cat backend/\\.env',
  'echo hi | cat backend/.env',
  'true && cat backend/.env',
  'false || cat backend/.env',
  'true; cat backend/.env',
  '(cat backend/.env)',
  '{ cat backend/.env; }',
  'echo "$(cat backend/.env)"',
  'echo `cat backend/.env`',
  'diff <(cat backend/.env) /dev/null',
  "bash -c 'cat backend/.env'",
  'sh -c "cat backend/.env"',
  "eval 'cat backend/.env'",
  'if true; then cat backend/.env; fi',
  'sudo cat backend/.env',
  'env FOO=1 cat backend/.env',
  'nice -n 5 cat backend/.env',
  'timeout 5 cat backend/.env',
  'command cat backend/.env',
  'nohup cat backend/.env',
  'time cat backend/.env',
  'xargs cat < backend/.env',
  'docker compose --env-file .env up',
  'docker compose --env-file=backend/.env up',
  'node --env-file=.env x.js',
  'git show HEAD:backend/.env',
  'git diff backend/.env',
  'git log -p -- backend/.env',
  'git add -p backend/.env',
  'git add --patch .env',
  'git grep -n X -- backend/.env',
  'cat @backend/.env',
  'cat .env*',
  'cat .e*',
  'cat .*',
  'cat *.env',
  'cat backend/.env*',
  'cat backend/*.env',
  'cat .concertino.env',
  'cat scripts/concertino/.concertino.env',
  'source scripts/concertino/.concertino.env',
  'bash scripts/concertino/.concertino.env',
  'F=backend/.env; cat $F',
  'F=backend/.env',
  'FOO=.env cat x',
  'for f in .env backend/.env; do cat $f; done',
  'cp backend/.env /tmp/x.txt',
  'cp backend/.env ${P}/dest/keep.txt',
  'mv backend/.env renamed.txt',
  'cp -t ${P}/nonexistent-dir backend/.env',
  'ln -s backend/.env link.txt',
  'rsync -a backend/.env /tmp/y.txt',
  'find . -name .env -exec cat {} \\;',
  'find . -name ".env*" -execdir cat {} +',
  'ls .env | xargs cat',
  'find . -name .env | xargs cat',
  'python3 -c "print(open(\'.env\').read())"',
  'python3 - <<\'EOF\'\nprint(open("backend/.env").read())\nEOF',
  'node -e "console.log(require(\'fs\').readFileSync(\'.env\',\'utf8\'))"',
  'ruby -e "puts File.read(\'backend/.env\')"',
  'perl -e \'open(F,"backend/.env"); print <F>\'',
  'bash <<\'EOF\'\ncat backend/.env\nEOF',
  'cat <<EOF\n$(cat backend/.env)\nEOF',
  'cat "unclosed backend/.env',
];
for (const cmd of REFUSE_ENV_FILE) {
  test('refuses (env-file-read): ' + JSON.stringify(cmd), () => {
    const r = evaluate(bash(sub(cmd)), OPTS);
    assert.equal(r.allow, false, 'expected a refusal');
    assert.equal(r.rule, 'env-file-read');
  });
}

// ---------- env-file-read: recursive search and find ------------------------
const REFUSE_RECURSIVE = [
  ['grep -rn DATABASE_URL backend', P],
  ['grep -R X backend', P],
  ['grep -rn X .', P],
  ['grep -rn X', P],
  ['grep -r X ${P}/backend', ELSEWHERE],
  ['grep -rnE "A|B" backend src', P],
  ['grep --recursive X backend', P],
  ['grep -r --include="*.js" --include=".env" X backend', P],
  ['grep -r --exclude=other X backend', P],
  ['cd ${P} && grep -rn DATABASE_URL backend', ELSEWHERE],
  ['cd ${P}/wt && grep -rn DATABASE_URL backend', ELSEWHERE],
  ['D=${P}/backend; grep -rn X $D', ELSEWHERE],
  ['rg -uu X backend', P],
  ['rg -uuu X backend', P],
  ['rg --no-ignore --hidden X backend', P],
  ['find . -type f | xargs grep DATABASE_URL', P],
  ['find backend -type f -exec grep X {} +', P],
  ['find . -type f -exec cat {} \\;', P],
  ['find backend -name "*" -print0 | xargs -0 grep X', P],
];
for (const [cmd, cwd] of REFUSE_RECURSIVE) {
  test('refuses (recursive search): ' + JSON.stringify(cmd), () => {
    const r = evaluate(bash(sub(cmd), { cwd }), OPTS);
    assert.equal(r.allow, false, 'expected a refusal');
    assert.equal(r.rule, 'env-file-read');
  });
}
test('the recursive-search refusal names git grep and --exclude as the way', () => {
  const r = evaluate(bash('grep -rn DATABASE_URL backend'), OPTS);
  assert.equal(r.allow, false);
  assert.match(r.detail, /git grep/);
  assert.match(r.detail, /--exclude/);
});

// ---------- env-file-read: allowed ------------------------------------------
const ALLOW_ENV_FILE = [
  'cat backend/.env.example',
  'cat .env.example',
  'git commit -m "never read .env"',
  "git commit -m 'never read backend/.env or .env.local'",
  'git commit -am "tidy .env handling"',
  'grep -n ".env" .gitignore',
  "grep -n '\\.env' .gitignore",
  'grep -rn "\\.env" docs',
  'gh pr create --title "Guard reads of backend/.env" --body "uses .env.local"',
  'jq .env package.json',
  "git grep -n '\\.env'",
  'git grep -n DATABASE_URL',
  "sed -n '/\\.env/p' notes.txt",
  "awk '/\\.env/ {print}' notes.txt",
  'echo .env',
  "printf '%s\\n' backend/.env",
  'ls -la backend/.env',
  'ls backend/.env*',
  'stat backend/.env',
  'test -f backend/.env',
  '[ -f .env ] && echo yes',
  '[[ -f .env ]] && echo yes',
  'touch backend/.env',
  'rm backend/.env.bak',
  'chmod 600 backend/.env',
  'wc -l backend/.env',
  'sha256sum backend/.env',
  'realpath backend/.env',
  'basename backend/.env',
  'git add .env.example',
  'git add backend/.env',
  'git rm --cached backend/.env',
  'git status --short backend/.env',
  'git check-ignore -v backend/.env',
  'git ls-files backend/.env',
  'git -C ${P} status',
  'git commit -m "$(cat <<\'EOF\'\nDon\'t print the .env file\n\nIt\'s a rule: no `cat .env`.\nEOF\n)"',
  'gh pr create --title "t" --body "$(cat <<\'EOF\'\nHandles backend/.env\'s case; don\'t cat .env.\nEOF\n)"',
  'cp backend/.env.example backend/.env',
  'cp backend/.env backend/.env.bak',
  'cp backend/.env ${P}/dest/',
  'cp backend/.env ${P}/dest',
  'cp -r ${P}/backend ${P}/dest/.env',
  'mv backend/.env backend/.env.old',
  'install -m 600 backend/.env.example backend/.env',
  'ln -s ../backend/.env ${P}/dest/.env',
  'find . -name .env',
  'find . -name ".env*" -type f',
  'find . -name ".env*" -not -path "./node_modules/*"',
  'echo hi > backend/.env',
  'echo hi >> .env',
  'echo hi | tee .env',
  'cat x --exclude=.env',
  'tree -I ".env"',
  'git ls-files -- ":!.env"',
  'git ls-files -- ":(exclude).env"',
  'grep -rn X backend --exclude=".env*" --exclude="*.env"',
  "grep -rn X backend --exclude='.env*' --exclude='*.env'",
  'grep -rn X clean',
  'grep -rn X skipdir',
  'grep -rn X --include="*.js" backend',
  'grep -rn X backend/src',
  'rg X backend',
  'rg -u X backend',
  'find . -name "*.js" | xargs grep X',
  'find . -name "*.js" -exec grep X {} \\;',
  'find . -type f',
  'find . -type f | wc -l',
  'ls .env | wc -l',
  'node scripts/concertino/env-keys.cjs backend/.env',
  'node ${P}/scripts/concertino/env-keys.cjs ${P}/backend/.env',
  './scripts/concertino/env-keys.cjs backend/.env',
  'scripts/concertino/start-servers.sh CON-1 3000 8080',
  'scripts/concertino/setup-worktree.sh CON-1',
  'bash scripts/concertino/stop-servers.sh /x 1 2',
  'env NODE_ENV=test npm test',
  'env -u FOO NODE_ENV=test npm test',
  'env FOO=1 BAR=2 ./run.sh --flag',
  'FOO=1 npm test',
  'set -euo pipefail',
  'set -e',
  'set -- a b',
  'set -o pipefail',
  'set +o',
  'export X=1',
  'export PATH="$PATH:/x"',
  'declare -f',
  'declare -p FOO',
  'ps -e',
  'ps aux',
  'cat /etc/hostname',
  'cat $UNKNOWN_DIR/file.txt',
  'cat $(find . -name .env)',
  'echo "hello world" # cat backend/.env',
  'cat <<EOF\nplain text\nEOF',
  'diff -r a b',
  'grep -rn X $UNKNOWN',
  'python3 -c "print(1)"',
  'node -e "console.log(process.env.HOME)"',
  'python3 -c "import os; print(os.environ[\'HOME\'])"',
  'python3 -c "import os; print(os.environ.get(\'HOME\'))"',
  'sbt testFull',
  'sbt "show compile"',
  'cd ${P}/clean && grep -rn X src',
];
for (const cmd of ALLOW_ENV_FILE) {
  test('allows: ' + JSON.stringify(cmd), () => {
    const r = evaluate(bash(sub(cmd)), OPTS);
    assert.equal(r.allow, true, 'unexpected refusal: ' + JSON.stringify(r));
  });
}

// ---------- proc-environ ----------------------------------------------------
const REFUSE_PROC = [
  'cat /proc/$PID/environ | grep X',
  'cat /proc/1234/environ',
  'tr "\\0" "\\n" < /proc/self/environ',
  'strings /proc/${PID}/environ',
  'xargs -0 -n1 < /proc/1/environ',
  'grep -a DATABASE /proc/*/environ',
  'python3 -c "print(open(\'/proc/1/environ\').read())"',
  'bash -c "cat /proc/1/environ"',
];
for (const cmd of REFUSE_PROC) {
  test('refuses (proc-environ): ' + JSON.stringify(cmd), () => {
    const r = evaluate(bash(cmd), OPTS);
    assert.equal(r.allow, false);
    assert.equal(r.rule, 'proc-environ');
  });
}
const ALLOW_PROC = [
  'echo /proc/1/environ',
  'git commit -m "do not read /proc/1/environ"',
  'gh pr create --title "Refuse /proc/PID/environ reads"',
  'ls /proc/self',
];
for (const cmd of ALLOW_PROC) {
  test('allows (proc text): ' + JSON.stringify(cmd), () => {
    assert.equal(evaluate(bash(cmd), OPTS).allow, true);
  });
}

// ---------- env-dump --------------------------------------------------------
const REFUSE_DUMP = [
  'env',
  'env | grep X',
  'env -i',
  'env FOO=1',
  'printenv',
  'printenv DATABASE_URL',
  'printenv | sort',
  'set',
  'set | grep X',
  'export',
  'export -p',
  'declare -p',
  'declare -x',
  'declare',
  'typeset -p',
  'readonly',
  'readonly -p',
  'sbt "show Test/envVars"',
  'sbt "show backend/Test/envVars"',
  'sbt "print Compile/envVars"',
  'sbt "export Test/envVars"',
  'sbt show Test/envVars',
  'sbtn "show Test/envVars"',
  'echo "show Test/envVars" | sbt',
  'sbt <<EOF\nshow Test/envVars\nEOF',
  'ps auxe',
  'ps eww',
  'ps e',
  'python3 -c "import os; print(os.environ)"',
  'python3 -c "import os,json; print(json.dumps(dict(os.environ)))"',
  'python3 -c "import os; print(os.environ.items())"',
  'node -e "console.log(process.env)"',
  'node -e "console.log(JSON.stringify(process.env))"',
  'ruby -e "puts ENV.to_h"',
  'perl -e "print %ENV"',
  'sudo env',
  'bash -c "printenv"',
];
for (const cmd of REFUSE_DUMP) {
  test('refuses (env-dump): ' + JSON.stringify(cmd), () => {
    const r = evaluate(bash(cmd), OPTS);
    assert.equal(r.allow, false);
    assert.equal(r.rule, 'env-dump');
  });
}

// ---------- in-place-edit ---------------------------------------------------
const REFUSE_INPLACE = [
  'sed -i s/a/b/ src/x.js',
  "sed -i 's/a/b/' src/x.js",
  'sed -i.bak s/a/b/ src/x.js',
  'sed -Ei s/a/b/ src/x.js',
  'sed -ni s/a/b/p src/x.js',
  'sed --in-place s/a/b/ src/x.js',
  'sed --in-place=.bak s/a/b/ src/x.js',
  "perl -pi -e 's/a/b/' src/x.js",
  "perl -i.bak -pe 's/a/b/' src/x.js",
  "ruby -i -pe 'gsub(/a/,\"b\")' src/x.js",
  "gawk -i inplace '{print}' src/x.js",
  'python3 -c "open(\'x\',\'w\').write(\'a\')"',
  'python3 -c "from pathlib import Path; Path(\'x\').write_text(\'a\')"',
  'python3 - <<\'EOF\'\nfrom pathlib import Path\nPath("x").write_text("a")\nEOF',
  'node -e "require(\'fs\').writeFileSync(\'x\',\'a\')"',
  'node -e "require(\'fs\').appendFileSync(\'x\',\'a\')"',
  'ruby -e "File.write(\'x\',\'a\')"',
  'true && sed -i s/a/b/ f',
  'bash -c "sed -i s/a/b/ f"',
];
for (const agent of ['concertino-executor', 'concertino-evaluator']) {
  for (const cmd of REFUSE_INPLACE) {
    test('refuses in-place edit for ' + agent + ': ' + JSON.stringify(cmd), () => {
      const r = evaluate(bash(cmd, { agent_type: agent }), OPTS);
      assert.equal(r.allow, false);
      assert.equal(r.rule, 'in-place-edit');
      assert.match(r.detail, /Write\/Edit/);
    });
  }
}
test('in-place refusal for a mutation check points at git apply', () => {
  const r = evaluate(bash('sed -i s/a/b/ f', { agent_type: 'concertino-evaluator' }), OPTS);
  assert.match(r.detail, /git apply/);
});
const ALLOW_INPLACE = [
  "sed -n 's/a/b/p' src/x.js",
  'sed -es/i/x/ src/x.js',
  'sed s/a/b/ src/x.js',
  'ruby -Ilib x.rb',
  'perl -MTime::HiRes -e 1',
  "perl -e 'print 1'",
  'python3 -c "print(1)"',
  'node -e "console.log(1)"',
  'echo hi > x',
  'git commit -m "sed -i is refused"',
  'gawk "{print}" f',
];
for (const cmd of ALLOW_INPLACE) {
  test('allows (not in-place) for the executor: ' + JSON.stringify(cmd), () => {
    assert.equal(evaluate(bash(cmd, { agent_type: 'concertino-executor' }), OPTS).allow, true);
  });
}
test('in-place edits are allowed for other agents and for plain sessions', () => {
  assert.equal(evaluate(bash('sed -i s/a/b/ f', { agent_type: 'concertino-orchestrator' }), OPTS).allow, true);
  assert.equal(evaluate(bash('sed -i s/a/b/ f', { agent_type: 'concertino-skeptic' }), OPTS).allow, true);
  assert.equal(evaluate(bash('sed -i s/a/b/ f'), OPTS).allow, true);
});
test('the project can opt out of the in-place rule, and env reads are still refused', () => {
  const off = { refuseInPlaceEdits: false };
  assert.equal(evaluate(bash('sed -i s/a/b/ f', { agent_type: 'concertino-executor' }), off).allow, true);
  const r = evaluate(bash('cat backend/.env', { agent_type: 'concertino-executor' }), off);
  assert.equal(r.allow, false);
  assert.equal(r.rule, 'env-file-read');
});

// ---------- Read and Grep tools ---------------------------------------------
function tool(name, input, extra) {
  return Object.assign({ tool_name: name, tool_input: input, cwd: P }, extra || {});
}
test('Read refuses env files by any of its path fields', () => {
  for (const f of ['file_path', 'path', 'filePath']) {
    for (const p of ['backend/.env', path.join(P, 'backend', '.env.local'), path.join(P, '.env'), path.join(P, 'scripts/concertino/.concertino.env')]) {
      const r = evaluate(tool('Read', { [f]: p }), OPTS);
      assert.equal(r.allow, false, f + ' ' + p);
      assert.equal(r.rule, 'env-file-read');
    }
  }
});
test('Read allows the example file and ordinary files', () => {
  assert.equal(evaluate(tool('Read', { file_path: path.join(P, 'backend/.env.example') }), OPTS).allow, true);
  assert.equal(evaluate(tool('Read', { file_path: path.join(P, 'backend/src/a.txt') }), OPTS).allow, true);
  assert.equal(evaluate(tool('Read', { file_path: path.join(P, 'does/not/exist.txt') }), OPTS).allow, true);
});
test('Read refuses a symlink whose target is an env file, and judges a missing env file by name', () => {
  const r = evaluate(tool('Read', { file_path: path.join(P, 'clean', 'innocent.txt') }), OPTS);
  assert.equal(r.allow, false);
  assert.equal(r.rule, 'env-file-read');
  assert.equal(evaluate(tool('Read', { file_path: path.join(P, 'nope', '.env') }), OPTS).allow, false);
});
test('Grep refuses an env path or a glob that could match one', () => {
  assert.equal(evaluate(tool('Grep', { pattern: 'X', path: 'backend/.env' }), OPTS).allow, false);
  assert.equal(evaluate(tool('Grep', { pattern: 'X', path: P, glob: '.env*' }), OPTS).allow, false);
  assert.equal(evaluate(tool('Grep', { pattern: 'X', glob: '**/.env' }), OPTS).allow, false);
  assert.equal(evaluate(tool('Grep', { pattern: 'X', glob: '*.env' }), OPTS).allow, false);
  assert.equal(evaluate(tool('Grep', { pattern: 'X', path: path.join(P, 'clean', 'innocent.txt') }), OPTS).allow, false);
});
test('Grep allows ordinary paths and globs, negations, the example file and bare wildcards', () => {
  assert.equal(evaluate(tool('Grep', { pattern: '\\.env', path: 'backend/src' }), OPTS).allow, true);
  assert.equal(evaluate(tool('Grep', { pattern: 'X', glob: '*.js' }), OPTS).allow, true);
  assert.equal(evaluate(tool('Grep', { pattern: 'X', glob: '!.env*' }), OPTS).allow, true);
  assert.equal(evaluate(tool('Grep', { pattern: 'X', glob: '*.example' }), OPTS).allow, true);
  assert.equal(evaluate(tool('Grep', { pattern: 'X', glob: '.env.example' }), OPTS).allow, true);
  assert.equal(evaluate(tool('Grep', { pattern: 'X', glob: '*' }), OPTS).allow, true);
  assert.equal(evaluate(tool('Grep', { pattern: 'X', glob: '**/*' }), OPTS).allow, true);
  assert.equal(evaluate(tool('Grep', { pattern: '.env' }), OPTS).allow, true, 'the search pattern is not judged');
});
test('Monitor commands are judged like Bash commands', () => {
  assert.equal(evaluate(tool('Monitor', { command: 'tail -f backend/.env' }), OPTS).allow, false);
  assert.equal(evaluate(tool('Monitor', { command: 'tail -f build.log' }), OPTS).allow, true);
});

// ---------- failure behaviour (D6) --------------------------------------------
test('a payload that is not an object with a string tool_name is refused', () => {
  for (const bad of [null, undefined, 5, 'x', [], {}, { tool_name: 7 }, { tool_name: null }]) {
    const r = evaluate(bad, OPTS);
    assert.equal(r.allow, false, JSON.stringify(bad));
  }
});
test('Bash and Read with a missing or non-string main field are refused', () => {
  assert.equal(evaluate({ tool_name: 'Bash', tool_input: {} }, OPTS).allow, false);
  assert.equal(evaluate({ tool_name: 'Bash' }, OPTS).allow, false);
  assert.equal(evaluate({ tool_name: 'Bash', tool_input: { command: 5 } }, OPTS).allow, false);
  assert.equal(evaluate({ tool_name: 'Read', tool_input: {} }, OPTS).allow, false);
  assert.equal(evaluate({ tool_name: 'Read', tool_input: { file_path: 5 } }, OPTS).allow, false);
});
test('Monitor with no command is allowed, with a non-string command refused', () => {
  assert.equal(evaluate({ tool_name: 'Monitor', tool_input: { url: 'ws://x' } }, OPTS).allow, true);
  assert.equal(evaluate({ tool_name: 'Monitor', tool_input: { command: ['a'] } }, OPTS).allow, false);
});
test('Grep with no path or glob is allowed, and an unknown tool name is allowed', () => {
  assert.equal(evaluate({ tool_name: 'Grep', tool_input: { pattern: 'x' } }, OPTS).allow, true);
  assert.equal(evaluate({ tool_name: 'WebFetch', tool_input: { url: 'https://x' } }, OPTS).allow, true);
});
test('an exception inside the guard is a refusal that names the guard and agentGuard.enabled', () => {
  const hostile = { tool_name: 'Bash', get tool_input() { throw new Error('boom'); } };
  const r = evaluate(hostile, OPTS);
  assert.equal(r.allow, false);
  assert.match(r.detail + ' ' + r.rule, /agentGuard\.enabled/);
});
test('an unparseable command falls back to a text search for protected names', () => {
  assert.equal(evaluate(bash('echo "open backend/.env'), OPTS).allow, false);
  assert.equal(evaluate(bash('echo "open /proc/1/environ'), OPTS).allow, false);
  assert.equal(evaluate(bash('echo "plain text'), OPTS).allow, true);
});

// ---------- the real process --------------------------------------------------
function run(stdin, args) {
  const r = spawnSync(process.execPath, [GUARD].concat(args || ['--in-place-edits=refuse']), { input: stdin, encoding: 'utf8', cwd: P });
  return { status: r.status, out: r.stdout || '', err: r.stderr || '' };
}
function payloadText(cmd, extra) { return JSON.stringify(bash(cmd, extra)); }

test('process: a refusal exits 2 and tells the agent to park, without echoing the command', () => {
  const cmd = 'cat backend/.env # marker-' + 'zzqq';
  const r = run(payloadText(cmd));
  assert.equal(r.status, 2);
  assert.match(r.err, /env-file-read/);
  assert.match(r.err, /park/i);
  assert.match(r.err, /do not retry/i);
  assert.match(r.err, /another agent/i);
  assert.doesNotMatch(r.err, /zzqq/);
  assert.doesNotMatch(r.err, /cat backend/);
  assert.equal(r.out, '');
});
test('process: the refusal names the sanctioned route per rule', () => {
  assert.match(run(payloadText('cat backend/.env')).err, /env-keys\.cjs/);
  assert.match(run(payloadText('grep -rn X backend')).err, /git grep/);
  assert.match(run(payloadText('printenv')).err, /key names|env-keys/);
  assert.match(run(payloadText('sed -i s/a/b/ f', { agent_type: 'concertino-executor' })).err, /Write\/Edit/);
});
test('process: allowed calls exit 0 silently', () => {
  for (const cmd of ['cat backend/.env.example', 'git commit -m "never read .env"', 'env NODE_ENV=test npm test', 'scripts/concertino/start-servers.sh CON-1 1 2']) {
    const r = run(payloadText(cmd));
    assert.equal(r.status, 0, cmd);
    assert.equal(r.err, '');
  }
});
test('process: Read of an env file exits 2 and the example file exits 0', () => {
  assert.equal(run(JSON.stringify(tool('Read', { file_path: 'backend/.env' }))).status, 2);
  assert.equal(run(JSON.stringify(tool('Read', { file_path: 'backend/.env.example' }))).status, 0);
});
test('process: malformed stdin exits 2 with a reason', () => {
  for (const bad of ['', 'not json', '[]', '{}', '{"tool_name": 5}', 'null', '{"tool_name":"Bash"}']) {
    const r = run(bad);
    assert.equal(r.status, 2, JSON.stringify(bad));
    assert.ok(r.err.length > 0);
  }
});
test('process: Monitor without a command and Grep without a path exit 0', () => {
  assert.equal(run(JSON.stringify({ tool_name: 'Monitor', tool_input: { url: 'ws://x' } })).status, 0);
  assert.equal(run(JSON.stringify({ tool_name: 'Grep', tool_input: { pattern: 'x' } })).status, 0);
});
test('process: --in-place-edits selects the in-place rule', () => {
  const p = payloadText('sed -i s/a/b/ f', { agent_type: 'concertino-executor' });
  assert.equal(run(p, ['--in-place-edits=refuse']).status, 2);
  assert.equal(run(p, ['--in-place-edits=allow']).status, 0);
});
test('process: the guard never opens the file it judges', () => {
  // A directory named like an env file cannot be read as a file; the guard
  // must still answer from the name alone, without an error.
  const d = path.join(P, 'dirnamed', '.env');
  fs.mkdirSync(d, { recursive: true });
  const r = run(payloadText('cat dirnamed/.env'));
  assert.equal(r.status, 2);
  assert.match(r.err, /env-file-read/);
});

// ---------- review round 1: gaps found by a second probe ----------------------
const REFUSE_ROUND1 = [
  // sbt's spaced scope syntax
  ['sbt "show Test / envVars"', 'env-dump'],
  ['sbt "show backend / Test / envVars"', 'env-dump'],
  ['sbt "print Compile / envVars"', 'env-dump'],
  // find -exec judged as a command of its own
  ['find . -maxdepth 0 -exec env \;', 'env-dump'],
  ['find . -maxdepth 0 -exec printenv {} +', 'env-dump'],
  ['find . -maxdepth 0 -execdir cat /proc/1/environ \;', 'proc-environ'],
  ['find . -name "*.js" -exec cat backend/.env \;', 'env-file-read'],
  // brace expansion
  ['cat backend/{.env,x}', 'env-file-read'],
  ['cat backend/.en{v,x}', 'env-file-read'],
  ['grep X backend/{src,.env.local}', 'env-file-read'],
  // the ticket exempts only names that end in .example
  ['cat .env.example.bak', 'env-file-read'],
  ['cat backend/.env.example.old', 'env-file-read'],
];
for (const [cmd, rule] of REFUSE_ROUND1) {
  test('refuses (' + rule + '): ' + JSON.stringify(cmd), () => {
    const r = evaluate(bash(cmd), OPTS);
    assert.equal(r.allow, false);
    assert.equal(r.rule, rule);
  });
}
for (const agent of ['concertino-executor', 'concertino-evaluator']) {
  test('refuses a find -exec in-place edit for ' + agent, () => {
    for (const cmd of ['find . -name "*.js" -exec sed -i s/a/b/ {} +', 'find . -execdir perl -pi -e s/a/b/ {} \;']) {
      const r = evaluate(bash(cmd, { agent_type: agent }), OPTS);
      assert.equal(r.allow, false, cmd);
      assert.equal(r.rule, 'in-place-edit');
    }
  });
}
for (const cmd of ['sbt "show Test / name"', 'find . -name "*.js" -exec grep X {} \;', 'find clean -maxdepth 0 -exec env NODE_ENV=x ls \;', 'cat backend/{src,x}', 'cat backend/.env.{example,x}']) {
  test('allows: ' + JSON.stringify(cmd), () => {
    assert.equal(evaluate(bash(cmd, { agent_type: 'concertino-executor' }), OPTS).allow, cmd.includes('.env.{example,x}') ? false : true);
  });
}
test('Read and Grep refuse a process environment file, by any pid', () => {
  for (const p of ['/proc/self/environ', '/proc/123/environ', '/proc/thread-self/environ']) {
    for (const t of [tool('Read', { file_path: p }), tool('Grep', { pattern: 'X', path: p })]) {
      const r = evaluate(t, OPTS);
      assert.equal(r.allow, false, p);
      assert.equal(r.rule, 'proc-environ');
    }
  }
  assert.equal(evaluate(tool('Read', { file_path: '/proc/self/status' }), OPTS).allow, true);
});
test('Grep refuses a brace glob that names an env file, and allows one that does not', () => {
  for (const g of ['*.{env,js}', '{.env,x}', 'backend/{src,.env.local}']) {
    assert.equal(evaluate(tool('Grep', { pattern: 'X', glob: g }), OPTS).allow, false, g);
  }
  assert.equal(evaluate(tool('Grep', { pattern: 'X', glob: '*.{js,ts}' }), OPTS).allow, true);
});
test('Read and Grep refuse .env.example.bak', () => {
  assert.equal(evaluate(tool('Read', { file_path: 'backend/.env.example.bak' }), OPTS).allow, false);
  assert.equal(evaluate(tool('Grep', { pattern: 'X', glob: '.env.example.bak' }), OPTS).allow, false);
});

// ---------- env-keys: quotes opened by a skipped assignment ----------------------
const { keysOf } = require(path.join(path.dirname(GUARD), 'env-keys.cjs'));
test('env-keys: a skipped lower-case assignment that opens a quote hides its continuation lines', () => {
  const r = keysOf('foo="first\nABC=part-of-the-value"\nREAL=1\n');
  assert.deepEqual(r.names, ['REAL']);
});
test('env-keys: a skipped non-assignment line with an open quote is handled the same way', () => {
  assert.deepEqual(keysOf('export foo = "first\nABC=part"\nREAL=1\n').names, ['REAL']);
  assert.deepEqual(keysOf("my-key='a\nB=c'\nREAL=1\n").names, ['REAL']);
});

// ---------- review round 2 (evaluation-1) -----------------------------------
const { parse } = require(path.join(path.dirname(GUARD), 'lib', 'shell-words.cjs'));
const words = (src) => parse(src).commands.map((c) => c.words.map((w) => w.text));

test('parser: ${...} is one word and does not swallow what follows', () => {
  assert.deepEqual(words('echo ${x}'), [['echo', '${x}']]);
  assert.deepEqual(words('echo "${x}"'), [['echo', '${x}']]);
  assert.deepEqual(words('echo ${a:-${b}}'), [['echo', '${a:-${b}}']]);
  assert.deepEqual(words('{ echo ${x}; env; }'), [['{', 'echo', '${x}'], ['env'], ['}']]);
});
test('parser: a substitution inside $(( )) or a ${ } default is parsed as a command', () => {
  assert.ok(words('echo $(( $(cat backend/.env | wc -l) + 1 ))').some((w) => w[0] === 'cat' && w[1] === 'backend/.env'));
  assert.ok(words('echo ${x:-$(cat backend/.env)}').some((w) => w[0] === 'cat'));
});
test('parser: every tracked shell script under core/scripts parses', () => {
  const root = path.join(path.dirname(GUARD));
  const files = [];
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.isDirectory()) walk(path.join(d, e.name));
      else if (e.name.endsWith('.sh')) files.push(path.join(d, e.name));
    }
  })(root);
  assert.ok(files.length > 10, 'expected the script corpus, found ' + files.length);
  for (const f of files) {
    assert.doesNotThrow(() => parse(fs.readFileSync(f, 'utf8')), f);
  }
});

const REFUSE_R2 = [
  // CR1: ${...} in the same command
  ['env | sort; echo "${X}"', 'env-dump'],
  ['cd "${WORKTREE_PATH}" && env | grep DATABASE', 'env-dump'],
  ['grep -rn DATABASE_URL backend; echo "rc=${PIPESTATUS[0]}"', 'env-file-read'],
  ['find . -type f | xargs grep DB; echo ${x}', 'env-file-read'],
  ['cat backend/.env*; echo ${x}', 'env-file-read'],
  ['sbt "show Test/envVars"; echo ${PIPESTATUS[0]}', 'env-dump'],
  ['export -p; echo ${x}', 'env-dump'],
  ['echo $(( $(cat backend/.env | wc -l) + 1 ))', 'env-file-read'],
  // CR2: xargs after any later stage
  ['find . -type f | grep -v node_modules | xargs grep DB', 'env-file-read'],
  ['find . -type f | sort | xargs cat', 'env-file-read'],
  ['find . -name .env | head -1 | xargs cat', 'env-file-read'],
  ['ls backend/.env | head -1 | xargs cat', 'env-file-read'],
  ['xargs -a backend/.env', 'env-file-read'],
  ['xargs --arg-file backend/.env echo', 'env-file-read'],
  ['xargs -a /proc/1/environ', 'proc-environ'],
  // CR3: a glob operand under a recursive search
  ['grep -rn DATABASE_URL *', 'env-file-read'],
  ['grep -rn X b*', 'env-file-read'],
  ['find b* -type f -exec cat {} \;', 'env-file-read'],
  ['rg -uu X ba*', 'env-file-read'],
  // CR4: alternatives and globs for proc-environ, and ; before show
  ['cat /proc/1/{environ,status}', 'proc-environ'],
  ['cat /proc/1/env*', 'proc-environ'],
  ['sbt "compile;show Test/envVars"', 'env-dump'],
  ['sbt ";show Test/envVars"', 'env-dump'],
  // small ones from the non-blocking list
  ['rg -u --hidden X', 'env-file-read'],
  ['git grep --no-index X', 'env-file-read'],
  ['grep -rn X "$PWD"', 'env-file-read'],
  ['grep -rn X "$(pwd)"', 'env-file-read'],
];
for (const [cmd, rule] of REFUSE_R2) {
  test('refuses (' + rule + '): ' + JSON.stringify(cmd), () => {
    const r = evaluate(bash(cmd), OPTS);
    assert.equal(r.allow, false, 'expected a refusal');
    assert.equal(r.rule, rule);
  });
}
test('refuses sed -i with ${...} in the same command, for the executor', () => {
  const r = evaluate(bash('sed -i s/a/b/ "${F}"', { agent_type: 'concertino-executor' }), OPTS);
  assert.equal(r.allow, false);
  assert.equal(r.rule, 'in-place-edit');
});

const ALLOW_R2 = [
  // CR1
  'git commit -m "never read .env (${TICKET})"',
  'cp "${D}/.env.example" "${D}/.env"',
  'test -f "${WORKTREE_PATH}/backend/.env" && echo ok',
  'cd "${W}" && node scripts/concertino/env-keys.cjs backend/.env',
  // CR2 and CR3: shapes that name nothing protected
  'find . -name "*.js" | sort | xargs grep X',
  'grep -rn X clean/*',
  'grep -rn X src*',
  'find clean/* -type f -exec cat {} \;',
  // CR4
  'cat /proc/1/{status,stat}',
  'sbt "compile;show Test/name"',
  // CR6: passing the environment on prints nothing
  'node -e "require(\'child_process\').spawnSync(\'npm\', [\'test\'], { env: { ...process.env, CI: \'1\' } })"',
  'python3 -c "import subprocess, os; subprocess.run([\'x\'], env={**os.environ, \'A\': \'1\'})"',
  'python3 -c "import subprocess, os; subprocess.run([\'x\'], env=dict(os.environ, A=\'1\'))"',
  'python3 -c "import subprocess, os; subprocess.run([\'x\'], env=os.environ.copy())"',
  'node -e "const e = process.env; run(e)"',
  // non-blocking list
  'command -v env',
  'command -v printenv',
  'env --help',
  'gh pr view 1 -q .env',
  'gh pr view 1 --jq .env',
];
for (const cmd of ALLOW_R2) {
  test('allows: ' + JSON.stringify(cmd), () => {
    const r = evaluate(bash(cmd, { agent_type: 'concertino-executor' }), OPTS);
    assert.equal(r.allow, true, 'unexpected refusal: ' + JSON.stringify(r));
  });
}

// The whole table again with a ${...} appended: the verdict must not change.
function sameVerdictWithBraceVar(label, cmd, cwd, extra, wantAllow, wantRule) {
  if (cmd.includes('\n')) return;
  test('with "${X}" appended, ' + label + ': ' + JSON.stringify(cmd), () => {
    const r = evaluate(bash(sub(cmd) + '; echo "${X}"', Object.assign({ cwd: cwd || P }, extra || {})), OPTS);
    assert.equal(r.allow, wantAllow, JSON.stringify(r));
    if (!wantAllow) assert.equal(r.rule, wantRule);
  });
}
for (const c of REFUSE_ENV_FILE) sameVerdictWithBraceVar('refused', c, P, null, false, 'env-file-read');
for (const [c, cwd] of REFUSE_RECURSIVE) sameVerdictWithBraceVar('refused', c, cwd, null, false, 'env-file-read');
for (const c of REFUSE_PROC) sameVerdictWithBraceVar('refused', c, P, null, false, 'proc-environ');
for (const c of REFUSE_DUMP) sameVerdictWithBraceVar('refused', c, P, null, false, 'env-dump');
for (const c of REFUSE_INPLACE) sameVerdictWithBraceVar('refused', c, P, { agent_type: 'concertino-executor' }, false, 'in-place-edit');
for (const c of ALLOW_ENV_FILE) sameVerdictWithBraceVar('allowed', c, P, null, true);
for (const c of ALLOW_PROC) sameVerdictWithBraceVar('allowed', c, P, null, true);
for (const c of ALLOW_INPLACE) sameVerdictWithBraceVar('allowed', c, P, { agent_type: 'concertino-executor' }, true);

// ---------- a hostile glob finishes fast --------------------------------------
test('a glob with many stars does not take exponential time', () => {
  const g = '*a'.repeat(40) + 'b';
  const t0 = Date.now();
  const r = evaluate(tool('Grep', { pattern: 'X', glob: g }), OPTS);
  const r2 = evaluate(bash('find . -name "' + g + '" -exec cat {} \;'), OPTS);
  assert.ok(Date.now() - t0 < 500, 'took ' + (Date.now() - t0) + ' ms');
  assert.equal(r.allow, true);
  assert.equal(typeof r2.allow, 'boolean');
});

// ---------- review round 3 (evaluation-2) ------------------------------------------
const REFUSE_R3 = [
  // CR3: the environment is printed, however it is first held
  ['python3 -c "import os; print(os.environ.copy())"', 'env-dump'],
  ['python3 -c "import os,json; print(json.dumps(os.environ.copy()))"', 'env-dump'],
  ['node -e "const e = process.env; console.log(e)"', 'env-dump'],
  ['node -e "const env = {...process.env}; console.log(env)"', 'env-dump'],
  ['node -e "console.log({env:{...process.env}})"', 'env-dump'],
  ['python3 -c "import os; env={**os.environ}; print(env)"', 'env-dump'],
  ['node -e "let x = process.env; for (const k in x) console.log(k, x[k])"', 'env-dump'],
  ['python3 -c "import os\nenv = dict(os.environ)\nprint(\n  env\n)"', 'env-dump'],
  ['python3 -c "import os\nfor k, v in os.environ.items():\n    print(k, v)"', 'env-dump'],
  ["python3 - <<'EOF'\nimport os\nprint(os.environ)\nEOF", 'env-dump'],
  // CR5: an apostrophe inside a double-quoted ${...} default, then a real dump
  ['echo "${x:-it\'s}"; env', 'env-dump'],
  // CR5: every brace alternative is walked
  ['grep -rn DB {backend,src}', 'env-file-read'],
  ['grep -rn DB {src,backend}', 'env-file-read'],
  // non-blocking: a cd inside a subshell does not leak out, and one before it still counts
  ['(cd clean && ls); grep -rn DB .', 'env-file-read'],
  ['cd clean && (cd .. && ls) ; cd .. && grep -rn DB .', 'env-file-read'],
  ['(cd clean); grep -rn DB .', 'env-file-read'],
];
for (const [cmd, rule] of REFUSE_R3) {
  test('refuses (' + rule + '): ' + JSON.stringify(cmd), () => {
    const r = evaluate(bash(cmd), OPTS);
    assert.equal(r.allow, false, 'expected a refusal');
    assert.equal(r.rule, rule);
  });
}
const ALLOW_R3 = [
  // CR3: handing the whole environment to a child prints nothing
  'node -e "require(\'child_process\').spawnSync(\'ls\', { env: process.env })"',
  'node -e "require(\'child_process\').spawnSync(\'ls\', { env: Object.assign({}, process.env, { A: 1 }) })"',
  'python3 -c "import subprocess, os; subprocess.run([\'x\'], env=os.environ)"',
  'python3 -c "import os; env = dict(os.environ); run(env)"',
  'python3 -c "import os\nenv = {**os.environ, \'A\': \'1\'}\nrun(env)\nprint(\'done\')"',
  'node -e "const e = process.env; run(e); console.log(\'ok\')"',
  // CR4: a command that leaves env files out is not a read of one
  'git ls-files | grep -v .env | xargs grep -n X',
  'git diff --name-only | grep -v .env | xargs cat',
  "find . -type f ! -name '.env*' ! -name '*.env' | sort | xargs grep X",
  "find . -type f ! -name '.env*' ! -name '*.env' -exec grep X {} +",
  "find . -type f -not -name '.env*' -not -name '*.env' | xargs grep X",
  // CR5
  'echo "${x:-don\'t}"; git commit -m \'no .env\'',
  // non-blocking: the directory is back after a subshell
  'cd clean; (cd ..; ls); grep -rn X .',
  '(cd clean && grep -rn X .)',
];
for (const cmd of ALLOW_R3) {
  test('allows: ' + JSON.stringify(cmd), () => {
    const r = evaluate(bash(cmd, { agent_type: 'concertino-executor' }), OPTS);
    assert.equal(r.allow, true, 'unexpected refusal: ' + JSON.stringify(r));
  });
}
test('CR4: the positive forms stay refused', () => {
  for (const cmd of ["find . -type f -name '.env*' -exec cat {} +", 'find . -name .env | xargs cat', 'ls backend/.env | head -1 | xargs cat', "find . -type f ! -name '*.js' -name '.env*' | xargs cat"]) {
    assert.equal(evaluate(bash(cmd), OPTS).allow, false, cmd);
  }
});
test('CR5: a glob match is skipped like a directory name: node_modules, .git and --exclude-dir', () => {
  const cwd = path.join(P, 'skipdir');
  for (const cmd of ['grep -rn X *', 'grep -rn X * --exclude-dir=node_modules', 'grep -rn X .']) {
    assert.equal(evaluate(bash(cmd, { cwd }), OPTS).allow, true, cmd);
  }
  assert.equal(evaluate(bash('grep -rn X * .*', { cwd: P }), OPTS).allow, false);
});

// Shapes tried against the cycle 3 rules that the report did not list.
const REFUSE_R3B = [
  ['find . -type f ! -name "*.js" | xargs cat', 'env-file-read'],
  ['find . -iname ".env*" | sort | xargs cat', 'env-file-read'],
  ['grep -rn DB {.,clean}', 'env-file-read'],
  ['echo "${x:-a\'b}" && env', 'env-dump'],
  ['node -e "const e = {...process.env}; console.error(e)"', 'env-dump'],
  ['python3 -c "import os,sys; sys.stdout.write(str(os.environ))"', 'env-dump'],
  ['(cd clean; env)', 'env-dump'],
  ['ls backend/.env | sort | xargs cat', 'env-file-read'],
];
for (const [cmd, rule] of REFUSE_R3B) {
  test('refuses (' + rule + '): ' + JSON.stringify(cmd), () => {
    const r = evaluate(bash(cmd), OPTS);
    assert.equal(r.allow, false, 'expected a refusal');
    assert.equal(r.rule, rule);
  });
}
const ALLOW_R3B = [
  'git ls-files | grep -vE "\\.env|\\.lock" | xargs cat',
  'find . -type f -not -iname ".env*" -not -name "*.env" | sort | xargs cat',
  'grep -rn DB {clean,x}',
  'cd clean; (ls); grep -rn DB .',
  'cd clean; x=$(cd .. && pwd); grep -rn DB .',
  'node -e "const env = {...process.env, A: 1}; spawnSync(\'x\', {env}); console.log(\'done\')"',
  'python3 -c "import os\nenv = os.environ.copy()\nenv[\'A\']=\'1\'\nrun(env)"',
  'echo ${x:-\'a b\'}; ls',
];
for (const cmd of ALLOW_R3B) {
  test('allows: ' + JSON.stringify(cmd), () => {
    const r = evaluate(bash(cmd), OPTS);
    assert.equal(r.allow, true, 'unexpected refusal: ' + JSON.stringify(r));
  });
}

// ---- final gate round 1 ----------------------------------------------------
// Note 2: ps with a BSD option cluster anywhere in the arguments.
for (const cmd of ['ps -p 123 eww', 'ps -e e', 'ps -p 12,13 eww', 'ps -u root e', 'ps -C node e', 'ps ax e', 'ps -o pid -p 1 ewww', 'ps -p 123 -o pid= e']) {
  test('final gate: refuses ' + JSON.stringify(cmd), () => {
    const r = evaluate(bash(cmd), OPTS);
    assert.equal(r.allow, false, 'allowed');
    assert.equal(r.rule, 'env-dump');
  });
}
for (const cmd of ['ps -eo pid,etimes,args', 'ps -p 123 -o args=', 'ps aux', 'ps -C node -o pid', 'ps -p 123', 'ps -u root -o pid,comm', 'ps -ef', 'ps -p 1 -o comm=,etime= | head', 'ps -e --sort=-pcpu | head', 'ps -eo pid,comm -p 1,2']) {
  test('final gate: allows ' + JSON.stringify(cmd), () => {
    assert.equal(evaluate(bash(cmd), OPTS).allow, true);
  });
}
// Note 4: where a refusal names a route, it says that using the route is not a retry.
function stderrOf(cmd, extra) { return run(JSON.stringify(bash(cmd, extra))).err; }
test('final gate: a refusal with a route says using it is not a retry, right after the route and before the park sentence', () => {
  for (const [cmd, extra, route] of [
    ['cat backend/.env', undefined, /env-keys\.cjs/],
    ['grep -rn X backend', undefined, /git grep/],
    ['printenv', undefined, /key names/],
    ['cat /proc/self/environ', undefined, /health or config endpoint/],
    ['sed -i s/a/b/ f', { agent_type: 'concertino-executor' }, /Write\/Edit/],
  ]) {
    const err = stderrOf(cmd, extra);
    assert.match(err, route, cmd);
    const lines = err.split('\n');
    const at = lines.findIndex((l) => l === 'Using that route is not a retry.');
    assert.ok(at > 0, 'no route sentence: ' + cmd);
    assert.match(lines[at - 1], route, cmd);
    assert.match(lines[at + 1], /^Park this step and report it to your caller\. Do not retry it in another shape, with another tool, or through another agent\.$/, cmd);
  }
});
test('final gate: a refusal with no route does not carry the route sentence', () => {
  const err = run('not json').err;
  assert.ok(err.length > 0);
  assert.doesNotMatch(err, /not a retry/);
  assert.match(err, /Do not retry it in another shape/);
});

// ---- final gate round 2: ps values are not option clusters ----
const PS_ALLOWED = ['ps axo pid,etime,args', 'ps axo pid,command', 'ps ax -o pid,etime', 'ps -eo pid,etime --sort etime', 'ps -eo pid,rss --sort=-rss', 'ps --ppid 12 -o etime=', 'ps --pid 12 --format etime', 'ps -o pid= -o etime= -p 12', 'ps aux | grep -E "node|sbt"', 'ps -ef', 'ps -p "$SERVER_PID" -o args=', 'ps $NODE_PID', 'ps -C node,sleep -o pid', 'ps -u matte', 'ps o pid,etime', 'ps -p 12 -o etime', 'ps --user root --sort pid', 'ps t pts/1', 'ps p 12 -o etime'];
const PS_REFUSED = ['ps eww', 'ps auxe', 'ps axeo pid', 'ps -p 12 eww', 'ps -e e', 'ps -u root e', 'ps -C node e', 'ps --pid 12 e', 'ps -o pid -p 12 eww'];
for (const cmd of PS_ALLOWED) test('final gate 2: allows ' + JSON.stringify(cmd), () => assert.equal(evaluate(bash(cmd), OPTS).allow, true));
for (const cmd of PS_REFUSED) test('final gate 2: refuses ' + JSON.stringify(cmd), () => {
  const r = evaluate(bash(cmd), OPTS);
  assert.equal(r.allow, false);
  assert.equal(r.rule, 'env-dump');
});
