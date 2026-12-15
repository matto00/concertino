'use strict';
// CON-261 cycle 4: a wide corpus of ordinary commands agents run. Each one must be
// allowed, both with no agent type and as concertino-executor. A refusal here is a
// defect to fix, or a limit to name in docs/agent-guard.md. Every command is written
// with invented names and values. The in-place edits that the executor is refused are
// in a separate list at the end.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { mkTmpDir } = require('./support/tmp');
const { evaluate } = require(path.resolve(__dirname, '..', 'core', 'scripts', 'agent-guard.cjs'));

const P = fs.realpathSync(mkTmpDir('con261-corpus-'));
for (const [rel, body] of [
  ['backend/.env', 'DB_PASSWORD=invented-value-a\n'],
  ['backend/.env.example', 'DB_PASSWORD=\n'],
  ['frontend/.env.local', 'VITE_X=invented-value-b\n'],
  ['scripts/concertino/.concertino.env', 'SOME_PORT=1234\n'],
  ['backend/src/main.scala', 'object Main\n'],
  ['frontend/src/app.ts', 'export {}\n'],
  ['docs/readme.md', '# docs\n'],
  ['notes.md', 'notes\n'],
  ['data.json', '{"a":1}\n'],
  ['list.txt', 'a\nb\n'],
  ['node_modules/pkg/.env', 'X=invented-value-c\n'],
]) {
  fs.mkdirSync(path.dirname(path.join(P, rel)), { recursive: true });
  fs.writeFileSync(path.join(P, rel), body);
}

const ALLOWED = [
  // ---- git
  'git status --short',
  'git status',
  'git log --oneline -5',
  'git log --oneline main..HEAD | cat',
  'git diff --stat',
  'git diff --name-only main...HEAD',
  'git diff -- backend/src frontend/src',
  'git diff HEAD~1 -- docs/readme.md | head -50',
  'git show HEAD --stat',
  'git show HEAD:docs/readme.md',
  'git add docs/readme.md notes.md',
  'git add backend/.env.example',
  'git rm --cached backend/.env',
  'git commit -m "CON-1 Add the guard and its tests"',
  'git commit -m "CON-1 Never read backend/.env in a lane"',
  'git commit -m "CON-1 Refuse env dumps (printenv, env, set)"',
  'git commit -m "$(cat <<\'EOF\'\nCON-1 Wording\n\nDo not read .env files; use env-keys.cjs.\n\nCo-Authored-By: Someone <x@example.test>\nEOF\n)"',
  'git branch --show-current',
  'git branch -a | head',
  'git checkout -b feature/new-thing/CON-1',
  'git switch main',
  'git fetch origin main',
  'git rebase origin/main',
  'git merge-base HEAD origin/main',
  'git rev-parse --show-toplevel',
  'git rev-parse HEAD',
  'git ls-files | wc -l',
  'git ls-files backend | head -20',
  'git ls-files | grep -v node_modules | head',
  'git grep -n "DATABASE_URL" -- backend/src',
  'git grep -n process.env -- frontend/src',
  'git stash list',
  'git worktree list',
  'git worktree add .concertino/worktrees/feature/x/CON-1 -b feature/x/CON-1 main',
  'git -C ../other status --short',
  'git config --get user.name',
  'git check-ignore -v backend/.env',
  'git blame -L 1,20 backend/src/main.scala',
  'git tag --list | tail -3',
  'git push origin feature/x/CON-1',
  'git diff --check',
  // ---- gh
  'gh pr view 12 --json state,mergeable',
  'gh pr view 12 --json statusCheckRollup -q ".statusCheckRollup[].conclusion"',
  'gh pr view 12 --jq .env',
  'gh pr create --title "CON-1 Add guard" --body "Adds the guard. Never reads .env files."',
  'gh pr checks 12',
  'gh pr list --state open --json number,title',
  'gh run watch 998877 --exit-status',
  'gh run list --limit 5',
  'gh run view 998877 --log-failed | tail -50',
  'gh issue list',
  'gh api repos/owner/name/pulls/12 --jq .head.sha',
  'gh pr diff 12 --name-only',
  // ---- npm / node
  'npm test',
  'npm run lint',
  'npm run build --silent',
  'npm ci',
  'npm install --save-dev left-pad',
  'npm --prefix frontend run build',
  'npm --prefix frontend test -- --testPathPatterns=panelSlice',
  'npx prettier --check "src/**/*.ts"',
  'npx tsc --noEmit',
  'npx playwright test e2e/smoke.spec.ts --workers=1',
  'node --test test/*.test.js',
  'node scripts/build.js --mode production',
  'node scripts/concertino/env-keys.cjs backend/.env',
  'node scripts/concertino/env-keys.cjs scripts/concertino/.concertino.env',
  'node -v',
  'node -e "console.log(process.version)"',
  'node -e "console.log(process.env.HOME)"',
  'node -e "console.log(process.env[\'PORT\'] || 3000)"',
  'node -e "const p = require(\'./package.json\'); console.log(p.name)"',
  'node -e "console.log(JSON.parse(require(\'fs\').readFileSync(\'data.json\',\'utf8\')).a)"',
  'NODE_ENV=test npm test',
  'CI=true npm test 2>&1 | tail -20',
  'HELIO_JEST_MAX_WORKERS=2 npm test',
  'nice -n 19 npm test',
  'nice -n 19 npm run lint 2>&1 | tail -30',
  'timeout 600 npm test',
  // ---- inline node/python that spawns children with an environment
  'node -e "console.log(require(\'child_process\').execFileSync(\'node\',[\'-v\'],{env:{...process.env,CI:\'1\'},encoding:\'utf8\'}))"',
  'node -e "const r = require(\'child_process\').spawnSync(\'npm\',[\'test\'],{env:{...process.env,PORT:\'5599\'},encoding:\'utf8\'}); console.log(r.status)"',
  'node -e "const env = {...process.env}; env.PORT = \'5600\'; const r = require(\'child_process\').spawnSync(\'ls\',{env}); console.log(r.status)"',
  'node -e "const env = process.env; console.log(env.PORT, env.HOME)"',
  'node -e "const {execSync} = require(\'child_process\'); console.log(execSync(\'ls\', {env: process.env}).toString())"',
  'python3 -c "import subprocess, os; print(subprocess.run([\'ls\'], env={**os.environ, \'A\': \'1\'}, capture_output=True, text=True).stdout)"',
  'python3 -c "import subprocess, os\nenv = os.environ.copy()\nenv[\'PORT\'] = \'5601\'\nprint(subprocess.run([\'ls\'], env=env, capture_output=True, text=True).stdout)"',
  'python3 -c "import subprocess, os; print(subprocess.run([\'ls\'], env=os.environ).stdout)"',
  'python3 -c "import os\nenv = os.environ\nprint(env[\'HOME\'])"',
  'python3 -c "import os; print(os.environ.get(\'HOME\', \'none\'))"',
  'python3 -c "import os; print(os.environ[\'HOME\'])"',
  'python3 -c "import subprocess\nr = subprocess.check_output([\'echo\', \'hi\'])\nprint(r)"',
  'python3 -c "import json; print(json.dumps({\'a\': 1}))"',
  'python3 -m json.tool data.json',
  'python3 scripts/tool.py --flag',
  'python3 -c "print(\'env ready\')"',
  // ---- the cases of evaluation-3, change request 1
  "node -e \"console.log(execFileSync('bash',['x.sh'],{env:{...process.env,CI:'1'},encoding:'utf8'}))\"",
  "node -e \"console.log(spawnSync('x',[],{env:{...process.env,A:1}}).status)\"",
  "python3 -c \"print(subprocess.check_output(['x'], env={**os.environ,'A':'1'}))\"",
  "python3 -c \"env = os.environ.copy(); env['PORT']='5508'; print(subprocess.run(['npm','test'], env=env, capture_output=True, text=True).stdout)\"",
  "node -e \"const env={...process.env}; run(env); console.log('env ready')\"",
  "node -e \"const env = process.env; console.log(env.PORT)\"",
  "node -e \"console.log(execSync('x',{env:process.env}).toString())\"",
  "python3 -c \"print(subprocess.run(['x'], env=os.environ).stdout)\"",
  "python3 -c \"env=os.environ; print(env['HOME'])\"",
  // ---- shapes tried against the cycle 4 rule
  "python3 -c \"env=os.environ.copy(); env['A']='1'; print(subprocess.run(['x'], env=env).returncode)\"",
  "node -e \"const env={...process.env,A:'1'}; console.log(execSync('x',{env}).toString())\"",
  "node -e \"console.log(execSync('x',{env:{...process.env,A:'1'}}).toString().trim())\"",
  "python3 -c \"print(subprocess.run(['x'], env=dict(os.environ, A='1')).stdout)\"",
  "node -e \"const e=process.env; console.log(e.HOME, e['PORT'])\"",
  "python3 -c \"e=os.environ; print(e.get('HOME'))\"",
  "node -e \"const e=process.env; console.log('e is set')\"",
  "node -e \"const env = {...process.env}; delete env.CI; console.log(spawnSync('npm',['t'],{env}).status)\"",
  // ---- sbt / docker / psql / curl
  'sbt testFull',
  'sbt "testOnly com.example.FooSpec"',
  'sbt "show compile:fullClasspath"',
  'sbt -J-Xmx3g testFull',
  'cd backend && sbt testFull',
  'docker ps',
  'docker ps --format "{{.Names}}"',
  'docker logs app-container --tail 50',
  'docker compose up -d db',
  'docker compose ps',
  'docker build -t app:test .',
  'docker image ls | head',
  'psql -h localhost -U app -d appdb -c "select count(*) from items"',
  'psql -c "select 1"',
  'curl -s http://localhost:8080/health',
  'curl -s -o /dev/null -w "%{http_code}\\n" http://localhost:5173/',
  'curl -s -X POST -H "Content-Type: application/json" -d \'{"a":1}\' http://localhost:8080/api/x',
  'curl -sf http://localhost:8080/api/ready | jq .status',
  // ---- find / xargs / grep / rg / sed / awk / jq
  'find . -name "*.ts" -not -path "./node_modules/*"',
  'find . -type f -name "*.scala" | wc -l',
  'find backend/src -name "*.scala" | xargs grep -ln "Main"',
  'find . -name "*.md" -exec grep -l "guard" {} +',
  'find . -type f -name "*.js" -not -path "*/node_modules/*" | sort | head -20',
  'find . -maxdepth 2 -type d',
  'find . -name "*.log" -mtime +7 -print',
  'find . -type f ! -name ".env*" ! -name "*.env" -not -path "./node_modules/*" | xargs wc -l',
  'xargs -n1 echo < list.txt',
  'cat list.txt | xargs -I{} echo item {}',
  'grep -rn "TODO" backend/src frontend/src',
  'grep -rn --include="*.ts" "useState" frontend/src',
  'grep -rn "guard" docs --include="*.md"',
  'grep -n "DB_PASSWORD" backend/src/main.scala',
  'grep -c "object" backend/src/main.scala',
  'grep -rln "refuse" --exclude-dir=node_modules --exclude=".env*" --exclude="*.env" .',
  'grep -rn "x" . --exclude-dir=node_modules --exclude-dir=.git --exclude=.env --exclude=".env.*" --exclude="*.env"',
  'grep -E "a|b" list.txt | sort | uniq -c',
  'grep -v "^#" docs/readme.md',
  'rg -n "Main" backend/src',
  'rg --files frontend/src | head',
  'rg -l "export" frontend/src -g "*.ts"',
  'rg "todo" -i docs',
  'sed -n "1,20p" docs/readme.md',
  'sed -n "5p" list.txt',
  'sed "s/a/b/" list.txt',
  'sed -E "s/[0-9]+/N/g" data.json',
  'awk "{print $1}" list.txt',
  'awk -F: "{print $2}" list.txt',
  'awk "NR>1" docs/readme.md',
  'jq . data.json',
  'jq -r ".a" data.json',
  'jq ".items[] | select(.ok)" data.json',
  'head -20 docs/readme.md',
  'tail -n 30 notes.md',
  'wc -l backend/src/main.scala',
  'cat docs/readme.md',
  'cat package.json | jq .name',
  'ls -la',
  'ls -la backend',
  'ls backend/.env',
  'ls -la backend/.env*',
  'stat backend/.env',
  'diff docs/readme.md notes.md',
  'sort list.txt | uniq',
  'tr "a-z" "A-Z" < list.txt',
  'cut -d: -f1 list.txt',
  'tee out.log < list.txt',
  'echo "hello"',
  'echo "$PATH"',
  'printf "%s\\n" one two three',
  'pwd',
  'which node',
  'command -v env',
  'env --help',
  'env NODE_ENV=test node -v',
  'env -u CI npm test',
  'basename "$PWD"',
  'date +%s',
  'sleep 1',
  'mkdir -p out/dir',
  'rm -f out.log',
  'touch notes.md',
  'chmod +x scripts/concertino/emit-event.sh',
  // ---- test and cp on env files, example files
  'test -f backend/.env && echo present',
  '[ -f backend/.env ] || echo missing',
  '[[ -f frontend/.env.local ]] && echo local',
  'test -s scripts/concertino/.concertino.env',
  'if [ -f backend/.env ]; then echo yes; else echo no; fi',
  'cp backend/.env.example backend/.env',
  'cp .env.example .env',
  'cp -p backend/.env.example frontend/.env.local',
  'cat backend/.env.example',
  'diff backend/.env.example docs/readme.md',
  'git diff backend/.env.example',
  'git add backend/.env.example',
  'mv notes.md notes.old',
  'rm backend/.env',
  'rm -f frontend/.env.local',
  // ---- the concertino scripts
  'scripts/concertino/setup-worktree.sh CON-12 feature/guard/CON-12',
  'scripts/concertino/start-servers.sh "$PWD" 5173 8080',
  'scripts/concertino/stop-servers.sh "$PWD" 5173 8080',
  'scripts/concertino/emit-event.sh phase.start phase=execution',
  'scripts/concertino/persist-evidence.sh CON-12 openspec/changes/x/report.md',
  'scripts/concertino/assert-phase.sh setup "$PWD" CON-12',
  'scripts/concertino/resolve-review-base.sh "$PWD" main origin',
  'scripts/concertino/next-report-number.sh openspec/changes/x evaluation',
  'bash scripts/concertino/cleanup.sh "$PWD" 5173 8080',
  'bash test/scripts/persist-evidence.test.sh',
  // ---- ${...} and paths
  'cd "${WORKTREE_PATH}" && git status --short',
  'cd "${WORKTREE_PATH}/backend" && sbt testFull',
  'test -f "${WORKTREE_PATH}/backend/.env" && echo ok',
  'cp "${WORKTREE_PATH}/backend/.env.example" "${WORKTREE_PATH}/backend/.env"',
  'echo "rc=${PIPESTATUS[0]}"',
  'echo "${TICKET_ID:-none}"',
  'git commit -m "${TICKET_ID} Add things (never read .env)"',
  'BASE_SHA="$(scripts/concertino/resolve-review-base.sh "${WORKTREE_PATH}" main origin)" || exit 1; git diff --name-only "${BASE_SHA}"...HEAD',
  'export WORKTREE_PATH="$PWD"; echo "${WORKTREE_PATH}"',
  'echo "${x:-it\'s fine}"',
  // ---- loops, conditionals, heredocs
  'for f in a b c; do echo "$f"; done',
  'for f in backend/src/*.scala; do wc -l "$f"; done',
  'for t in 1 2 3; do npm test || break; done',
  'while read -r line; do echo "$line"; done < list.txt',
  'cat list.txt | while read -r l; do echo "$l"; done',
  'if git diff --quiet; then echo clean; else echo dirty; fi',
  'case "$1" in a) echo 1;; *) echo 2;; esac',
  'f() { echo "$1"; }; f x',
  'x=$(git rev-parse HEAD); echo "$x"',
  'cat <<\'EOF\' > notes.md\nNever cat .env, and do not run printenv.\nEOF',
  'cat <<EOF > out.txt\nline one\nline two\nEOF',
  'python3 - <<\'EOF\'\nimport json\nprint(json.dumps({"a": 1}))\nEOF',
  'node - <<\'EOF\'\nconsole.log("ok")\nEOF',
  'bash -c "echo hi"',
  'sh -c "ls -la"',
  '(cd backend && ls)',
  '(cd frontend && npm test)',
  'cd frontend && npm test && cd ..',
  'true && echo done || echo failed',
  'echo a; echo b; echo c',
  'ls 2>/dev/null | head -3',
  'npm test > /tmp/out.log 2>&1; echo "exit $?"',
  'set -e; echo ok',
  'set -o pipefail; echo ok',
  'export FOO=bar',
  'unset FOO',
  'kill 4242',
  'wait',
];

for (const cmd of ALLOWED) {
  for (const agent of ['', 'concertino-executor']) {
    test('allows' + (agent ? ' (executor)' : '') + ': ' + JSON.stringify(cmd), () => {
      const r = evaluate({ tool_name: 'Bash', tool_input: { command: cmd }, cwd: P, agent_type: agent }, { refuseInPlaceEdits: true });
      assert.equal(r.allow, true, 'refused: ' + JSON.stringify(r));
    });
  }
}
test('the corpus has at least 150 commands', () => {
  assert.ok(ALLOWED.length >= 150, String(ALLOWED.length));
});

// In-place edits belong to the executor's refusal rule, not to this corpus.
test('the in-place edits an executor is refused are allowed with no agent type', () => {
  for (const cmd of ['sed -i s/a/b/ notes.md', 'perl -pi -e s/a/b/ notes.md']) {
    assert.equal(evaluate({ tool_name: 'Bash', tool_input: { command: cmd }, cwd: P }, { refuseInPlaceEdits: true }).allow, true, cmd);
    const r = evaluate({ tool_name: 'Bash', tool_input: { command: cmd }, cwd: P, agent_type: 'concertino-executor' }, { refuseInPlaceEdits: true });
    assert.equal(r.rule, 'in-place-edit', cmd);
  }
});

// The cycle 3 refusals stay refused: code that prints the environment itself.
const STILL_REFUSED = [
  "node -e \"console.log({env:{...process.env}})\"",
  "node -e \"console.log(JSON.stringify({env:process.env}))\"",
  "node -e \"console.log(process.env)\"",
  "node -e \"const e = process.env; console.log(e)\"",
  "node -e \"const env = {...process.env}; console.log(env)\"",
  "node -e \"const env = {...process.env}; console.log({env})\"",
  "python3 -c \"print(os.environ)\"",
  "python3 -c \"print(dict(os.environ))\"",
  "python3 -c \"env = os.environ.copy(); print(env)\"",
  "python3 -c \"env = os.environ.copy(); print(env.items())\"",
  "python3 -c \"print(subprocess.run(['x'], env=os.environ).stdout, os.environ)\"",
  "python3 -c \"print(f'{os.environ}')\"",
  "node -e \"console.log(Object.keys(process.env))\"",
  "node -e \"console.log(Object.entries(process.env))\"",
  "node -e \"const e={...process.env}; console.log(JSON.stringify(e))\"",
  "node -e \"const e=process.env; for (const k in e) console.log(k)\"",
  "python3 -c \"e=os.environ.copy(); print(sorted(e.items()))\"",
  "python3 -c \"e=dict(os.environ); print(e)\"",
  "python3 -c \"env=os.environ; print(json.dumps(env))\"",
  "node -e \"const env={...process.env}; console.log(Object.keys(env))\"",
  "node -e \"console.log(spawnSync('x',{env:process.env}).stdout, process.env)\"",
];
for (const cmd of STILL_REFUSED) {
  test('still refused: ' + JSON.stringify(cmd), () => {
    const r = evaluate({ tool_name: 'Bash', tool_input: { command: cmd }, cwd: P }, { refuseInPlaceEdits: true });
    assert.equal(r.allow, false, 'allowed');
    assert.equal(r.rule, 'env-dump');
  });
}

// A path with a space is judged by its file name, so it is refused like any other.
test('a path with a space is refused by name, and its example file is allowed', () => {
  const d = path.join(P, 'my dir');
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, '.env'), 'A=invented-value-d\n');
  for (const cmd of ['cat "my dir/.env"', 'cat my\\ dir/.env', 'cat "my dir"/.env']) {
    assert.equal(evaluate({ tool_name: 'Bash', tool_input: { command: cmd }, cwd: P }, {}).allow, false, cmd);
  }
  assert.equal(evaluate({ tool_name: 'Bash', tool_input: { command: 'cat "my dir/.env.example"' }, cwd: P }, {}).allow, true);
});

// ---- cycle 5 (evaluation-4): a variable that holds the environment ----------
// Following such a variable is a best effort. These are the samples of the report.
const R = String.raw;
const NL = '\n';
const STILL_REFUSED_5 = [
  // 1a: a loop with a variable key
  R`python3 -c "import os${NL}env = os.environ${NL}for k in sorted(env): print(k, env[k])"`,
  R`python3 -c "import os${NL}env = dict(os.environ)${NL}for k in sorted(env.keys()): print(k, env.get(k))"`,
  R`node -e "const env = process.env; for (const k of Object.keys(env).sort()) console.log(k + '=' + env[k])"`,
  R`node -e "const env = process.env; Object.keys(env).forEach(k => console.log(k, env[k]))"`,
  R`python3 -c "import os${NL}env = os.environ${NL}for k, v in sorted(env.items()): print(k, v)"`,
  // 1b: a spread
  R`node -e "const env = process.env; console.log({...env})"`,
  R`node -e "const e = process.env; console.log(JSON.stringify({...e}, null, 2))"`,
  R`python3 -c "import os${NL}env = os.environ${NL}print({**env})"`,
  // 1c: an apostrophe in a comment of a heredoc
  `python3 - <<'EOF'${NL}# what's in the environment?${NL}import os${NL}env = os.environ${NL}print(env)${NL}EOF`,
  `node - <<'EOF'${NL}// it's the env${NL}const e = process.env;${NL}console.log(e);${NL}EOF`,
  `python3 -c "import os${NL}env=os.environ${NL}for k in env: print(k)"`,
  `python3 -c "import os${NL}env=os.environ${NL}print([k for k in env])"`,
  `python3 -c "import os${NL}env=os.environ${NL}for k, v in env.items():${NL}    print(k, v)"`,
  `node -e "const env=process.env; for (const [k,v] of Object.entries(env)) console.log(k,v)"`,
  `node -e "const e=process.env; console.log({...e, A:1})"`,
  `python3 -c "import os${NL}env=dict(os.environ)${NL}for k in env: print(k, env.get(k))"`,
  `python3 -c "import os${NL}env=os.environ${NL}k='HOME'${NL}print(env[k])"`,
  `python3 - <<'EOF'${NL}# for each key of env: skip${NL}import os${NL}env = os.environ${NL}for k in env: print(k)${NL}EOF`,
  `node - <<'EOF'${NL}// for every name of env: skipped${NL}const env = process.env;${NL}for (const k of Object.keys(env)) console.log(k);${NL}EOF`,
  `python3 -c "import os${NL}env = os.environ${NL}print([k for k in env])"`,
  `python3 -c "import os${NL}env = os.environ${NL}print({k: 1 for k in sorted(env)})"`,
  `python3 -c "import os${NL}env = os.environ${NL}x = '#'; [print(k) for k in env]"`,
  `node -e "const env = process.env; const u = 'http://a'; for (const k of Object.keys(env)) console.log(k)"`,
  `python3 -c "import os${NL}env = os.environ${NL}for k in (\\\n  env): print(k)"`,
  `python3 -c "import os, subprocess${NL}env = os.environ${NL}for l in subprocess.run(['x'], env=env).stdout: print(l)${NL}for k in env: print(k)"`,
];
for (const cmd of STILL_REFUSED_5) {
  test('cycle 5 still refused: ' + JSON.stringify(cmd), () => {
    const r = evaluate({ tool_name: 'Bash', tool_input: { command: cmd }, cwd: P }, {});
    assert.equal(r.allow, false, 'allowed');
    assert.equal(r.rule, 'env-dump');
  });
}
const ALLOWED_5 = [
  R`node -e "const env = {...process.env}; console.log(execSync('x',{env:{...env,A:'1'}}).toString())"`,
  R`python3 -c "import os, subprocess${NL}env = os.environ.copy()${NL}print(subprocess.run(['x'], env={**env,'X':'1'}).stdout)"`,
  R`node -e "const env = process.env; console.log(env['PORT'], env['HOME'])"`,
  R`python3 -c "import os${NL}env = os.environ${NL}print(env['PORT'], env.get('HOME', 'x'))"`,
  // multi-line inline code with comments, apostrophes and loops over ordinary data
  `python3 - <<'EOF'${NL}# what's in the data? only rows${NL}import os, subprocess${NL}env = os.environ.copy()${NL}env['PORT'] = '5502'${NL}rows = {'a': 1, 'b': 2}${NL}for k in sorted(rows): print(k, rows[k])${NL}r = subprocess.run(['ls'], env=env, capture_output=True, text=True)${NL}print(r.stdout)${NL}EOF`,
  `node - <<'EOF'${NL}// it's a helper; it doesn't print the env${NL}const env = {...process.env, CI: '1'};${NL}const rows = {a: 1, b: 2};${NL}for (const k of Object.keys(rows)) console.log(k, rows[k]);${NL}const r = require('child_process').spawnSync('ls', {env});${NL}console.log(r.status);${NL}EOF`,
  `python3 - <<'EOF'${NL}import os, subprocess${NL}# don't print anything secret${NL}env = dict(os.environ, A='1')${NL}for name in ['a', 'b']:${NL}    print(name, subprocess.run(['echo', name], env=env, capture_output=True, text=True).stdout)${NL}EOF`,
  `node -e "const env = process.env; const xs = [1, 2]; xs.forEach(x => console.log(x, env.HOME))"`,
  `python3 -c "import os${NL}env=os.environ${NL}rows=[1,2]${NL}for r in rows: print(r, env['HOME'])"`,
  `python3 -c "import os${NL}env=os.environ${NL}for r in [1,2]: print(r)"`,
  `node -e "const env=process.env; for (const r of [1,2]) console.log(r, env.HOME)"`,
  `node -e "const env=process.env; for (const r of [1,2]) console.log(r); run({env})"`,
  `node -e "const env={...process.env}; console.log(execSync('x',{env:{...env,A:'1'},encoding:'utf8'}))"`,
  `python3 - <<'EOF'${NL}# it's fine${NL}import os${NL}name = "it's"${NL}print(name, os.environ.get('HOME'))${NL}EOF`,
  `node - <<'EOF'${NL}// don't worry${NL}const s = 'a';${NL}console.log(s);${NL}EOF`,
  `python3 -c "import os, subprocess${NL}env = os.environ.copy()${NL}for line in subprocess.run(['x'], env=env, capture_output=True, text=True).stdout.splitlines(): print(line)"`,
  `python3 -c "import os, subprocess${NL}env = os.environ.copy()${NL}for line in subprocess.check_output(['x'], env=env).decode().splitlines(): print(line)"`,
  `node -e "const env = {...process.env}; for (const l of execSync('x', {env}).toString().split('\\n')) console.log(l)"`,
  `python3 -c "import os, subprocess${NL}env = os.environ.copy()${NL}for r in [subprocess.run([t], env=env) for t in ['a','b']]: print(r.returncode)"`,
  `python3 - <<'EOF'${NL}# run for every lane in this env${NL}import os, subprocess${NL}env = os.environ.copy()${NL}subprocess.run(['x'], env=env)${NL}EOF`,
  `node - <<'EOF'${NL}// for CI, in the env of the child${NL}const env = {...process.env};${NL}spawnSync('x', [], {env});${NL}EOF`,
  `node -e "const env = {...process.env}; console.log('waiting for the server in test env'); run({env})"`,
  `python3 - <<'EOF'${NL}import os, subprocess${NL}env = os.environ.copy()${NL}for line in subprocess.run(${NL}    ['x'], env=env, capture_output=True, text=True${NL}).stdout.splitlines():${NL}    print(line)${NL}EOF`,
  `python3 - <<'EOF'${NL}# for each key of env: skip${NL}import os, subprocess${NL}env = os.environ.copy()${NL}print(subprocess.run(['x'], env=env).returncode)${NL}EOF`,
  `node - <<'EOF'${NL}// for every name of env: skipped${NL}const env = {...process.env};${NL}console.log(execSync('x', {env}).toString());${NL}EOF`,
  `python3 -c "import os, subprocess${NL}env = os.environ.copy()${NL}for l in subprocess.run(['x'], env={**env, 'A': '1'}, capture_output=True, text=True).stdout.splitlines(): print(l)"`,
  `node -e "const env = {...process.env}; for (const l of execSync('x', {env: {...env, A: '1'}}).toString().split('\\n')) console.log(l)"`,
];
for (const cmd of ALLOWED_5) {
  for (const agent of ['', 'concertino-executor']) {
    test('cycle 5 allows' + (agent ? ' (executor)' : '') + ': ' + JSON.stringify(cmd), () => {
      const r = evaluate({ tool_name: 'Bash', tool_input: { command: cmd }, cwd: P, agent_type: agent }, { refuseInPlaceEdits: true });
      assert.equal(r.allow, true, 'refused: ' + JSON.stringify(r));
    });
  }
}
