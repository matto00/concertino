#!/usr/bin/env bash
# CON-351: a new worktree gets its own installed packages for the folders
# CONCERTINO_LINK_MODULES names, and the main checkout is guarded against a
# stray `npm install`. Every case runs setup-worktree.sh from a throwaway
# project's own scripts/concertino/ with a stand-in `npm`: nothing is
# downloaded.
#
# Run: bash test/scripts/worktree-packages.test.sh
set -uo pipefail

# CON-181: scope every mktemp call in this file to a scratch TMPDIR.
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"
trap con181_cleanup_scratch EXIT

export NO_COLOR=1
unset FORCE_COLOR
unset $(compgen -v CONCERTINO_) $(compgen -v GIT_) 2>/dev/null

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); echo "  ok   $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  FAIL $1"; echo "       $2"; }
check(){ if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected [$3] got [$2]"; fi; }
. "$ROOT/test/scripts/lib/assert.sh" || exit 1
echo "worktree-packages.test.sh (CON-351: a worktree's own packages)"

# --- the stand-in npm -----------------------------------------------------------
# `npm ci` installs what the lock file lists into node_modules and records the
# folder, and the names of any GIT_* variables it was given.
NPM_BIN="$(mktemp -d)"
cat > "$NPM_BIN/npm" <<'EOF'
#!/usr/bin/env bash
[ "$1" = ci ] || exit 2
echo "$PWD" >> "$NPM_LOG"
compgen -v GIT_ > "$NPM_LOG.gitvars"
rm -rf node_modules
if [ -e "$NPM_FAIL" ]; then mkdir -p node_modules; echo half > node_modules/partial; echo "stand-in failure"; exit 1; fi
if [ -e "$NPM_HANG" ]; then mkdir -p node_modules; echo half > node_modules/partial; : > "$NPM_HANG.started"; exec sleep 60; fi
if [ -e "$NPM_EDITS_LOCK" ]; then echo ' ' >> package-lock.json; fi
node -e '
  const fs = require("fs");
  const file = fs.existsSync("npm-shrinkwrap.json") ? "npm-shrinkwrap.json" : "package-lock.json";
  let lock = {}; try { lock = JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) {}
  for (const [key, e] of Object.entries(lock.packages || {})) {
    if (!key.includes("node_modules/") || e.optional) continue;
    fs.mkdirSync(key, { recursive: true });
    fs.writeFileSync(key + "/package.json", JSON.stringify({ version: e.version }));
    fs.writeFileSync(key + "/from-npm-ci", "");
  }
'
EOF
chmod +x "$NPM_BIN/npm"

# --- the world -------------------------------------------------------------------
lock() { # [packages JSON]: a version 3 lock file
  local p="${1:-}"
  [ -n "$p" ] || p='{"node_modules/dep":{"version":"1.0.0"}}'
  printf '{"lockfileVersion":3,"packages":%s}' "$p"
}
pkg() { printf '{"name":"x","dependencies":{"dep":"1.0.0"}}'; }
put() { mkdir -p "$(dirname "$MAIN/$1")"; printf '%s\n' "$2" > "$MAIN/$1"; }
g() { git -C "$MAIN" -c user.email=t@t.test -c user.name=t "$@"; }
installed() { # <package dir in main> [version]: what a normal install leaves
  put "${1}node_modules/dep/package.json" "{\"version\":\"${2:-1.0.0}\"}"
}

new_world() {
  W="$(mktemp -d)"; MAIN="$W/main"; mkdir -p "$MAIN"
  export NPM_LOG="$W/npm.log" NPM_FAIL="$W/fail" NPM_HANG="$W/hang" NPM_EDITS_LOCK="$W/edits"
  git -C "$MAIN" init -q -b main
  printf '.concertino/\nnode_modules/\nscripts/\n' > "$MAIN/.gitignore"
  S="$MAIN/scripts/concertino"; mkdir -p "$S"
  cp -r "$ROOT/core/scripts/." "$S/"
  printf '{"rendered":[]}\n' > "$S/.instrumentation-manifest.json"
  cat > "$S/speeds.json" <<'EOF'
{ "budgets": { "executionCycles": 1, "skepticDesignRounds": 1, "skepticFinalRounds": 1, "debugAttempts": 1 },
  "speeds": { "default": { "budgets": {}, "roleTiers": { "orchestrator": "s", "executor": "s", "evaluator": "s", "skeptic": "s", "auditor": "s" } } },
  "modelTiers": { "claude-code": { "s": "sonnet" } }, "models": { "claude-code": {} } }
EOF
  put README.md x
}
commit_world() { g add -A; g commit -q -m init; }
# setup <n> [linkModules]: sets OUT, ERR, RC and WT
setup() {
  T="T-$1"; WT="$MAIN/.concertino/worktrees/bug/x/$T"
  OUT="$(cd "$MAIN" && PATH="$NPM_BIN:$PATH" CLAUDECODE=1 CONCERTINO_LINK_MODULES="${2:-}" \
    "$S/setup-worktree.sh" "$T" "bug/x/$T" 2>"$W/err")"; RC=$?
  ERR="$(cat "$W/err")"
}
gate() { # assert-phase.sh setup for the last setup
  mkdir -p "$MAIN/.concertino/runs/$T/evidence"
  printf '## Premise Validation\n\n**Claims checked:** none\n**Already-done scope:** none\n**Sibling collisions:** none found\n**Verdict:** no-drift\n' \
    > "$MAIN/.concertino/runs/$T/evidence/premise-validation.md"
  GATE="$(cd "$MAIN" && "$S/assert-phase.sh" setup "$WT" "$T" 2>&1)"; GRC=$?
}
installs() { al_or_absent "$W" "$NPM_LOG" 0 al_file_lines "$NPM_LOG"; }
markers() {
  local d
  d="$(git -C "$WT" rev-parse --absolute-git-dir)" || return 2
  al_or_absent "$d" "$d/concertino-installs" 0 al_output_lines ls "$d/concertino-installs"
}
there() { if [ -e "$1" ] || [ -L "$1" ]; then echo there; else echo absent; fi; }
run_starts() {
  local f="$MAIN/.concertino/runs/$T/events.jsonl"
  al_or_absent "$MAIN" "$f" 0 al_grep_count "$f" -F -e '"kind":"run.start"'
}
M=node_modules

# root_world: a root npm package whose main checkout is installed to match
root_world() { new_world; put package.json "$(pkg)"; put package-lock.json "$(lock)"; installed ""; commit_world; }

echo "- copy, resume, failure"
root_world
setup 1 $M
check "1.1 a matching main checkout is copied, with no npm" "$RC:$(installs):$(there "$WT/$M/dep/package.json")" "0:0:there"
assert_str_has "1.2 and the time is printed" "note: installed node_modules (copied) in " "$ERR"
check "1.3 no marker is left, and the gate passes" "$(markers):$(gate; echo "$GATE")" "0:PASS setup"
setup 1 $M
check "1.4 a re-run installs and copies nothing" "$RC:$(installs)" "0:0"
assert_str_lacks "1.5 (no second install line)" "note: installed" "$ERR"

root_world
touch "$NPM_FAIL"; export GIT_AUTHOR_NAME=poison
setup 2 $M
unset GIT_AUTHOR_NAME
check "2.0 control: a copy needs no npm even when npm would fail" "$RC:$(installs)" "0:0"
rm -rf "$MAIN/$M"
setup 3 $M
check "2.1 a failed npm ci fails setup" "$RC" "1"
assert_str_has "2.2 naming the folder" "FAIL npm ci failed for node_modules" "$ERR"
assert_str_has "2.3 and the way out" "remove node_modules from worktree.linkModules" "$ERR"
LOG="$(printf '%s' "$ERR" | sed -n 's/.*(log: \([^)]*\)).*/\1/p')"
assert_str_has "2.4 the log holds npm's output" "stand-in failure" "$(cat "$LOG" 2>/dev/null)"
assert_str_lacks "2.5 which setup does not echo" "stand-in failure" "$ERR$OUT"
check "2.6 no partial folder, no run.start, one marker" "$(there "$WT/$M"):$(run_starts):$(markers)" "absent:0:1"
gate
check "2.7 assert-phase.sh setup fails" "$GRC" "1"
assert_str_has "2.8 naming the folder" "package install unfinished for node_modules" "$GATE"
rm "$NPM_FAIL"
setup 3 $M
check "2.9 the next setup installs it and clears the marker" "$RC:$(there "$WT/$M/dep/from-npm-ci"):$(markers)" "0:there:0"
assert_str_has "2.10 with its time" "note: installed node_modules (npm ci) in " "$ERR"

echo "- interrupted install, GIT_* stripping"
root_world; rm -rf "$MAIN/$M"
setup 4 ""            # a finished run first: it has a run.start
check "3.0 control: the gate passes on the finished run" "$(gate; echo "$GATE")" "PASS setup"
touch "$NPM_HANG"
( cd "$MAIN" && PATH="$NPM_BIN:$PATH" CLAUDECODE=1 CONCERTINO_LINK_MODULES=$M GIT_AUTHOR_NAME=poison \
    exec setsid "$S/setup-worktree.sh" T-4 bug/x/T-4 >/dev/null 2>&1 ) &
PID=$!
for _ in $(seq 1 300); do [ -e "$NPM_HANG.started" ] && break; sleep 0.1; done
PGID="$(ps -o pgid= -p "$PID" | tr -d ' ')"
check "3.1 the setup under test leads its own process group" "$PGID" "$PID"
[ "$PGID" = "$PID" ] && kill -KILL -- "-$PID"
wait "$PID" 2>/dev/null
rm "$NPM_HANG"
check "3.2 killed mid install: a partial folder and a marker stay" "$(there "$WT/$M/partial"):$(markers)" "there:1"
check "3.3 npm ran without any GIT_* variable" "$(cat "$NPM_LOG.gitvars")" ""
gate
check "3.4 the earlier run.start does not make it look set up" "$GRC:$(run_starts)" "1:1"
setup 4 $M
check "3.5 the next setup installs again" "$RC:$(there "$WT/$M/partial"):$(there "$WT/$M/dep/from-npm-ci"):$(markers)" "0:absent:there:0"

echo "- stale markers"
root_world; rm -rf "$MAIN/$M"; touch "$NPM_FAIL"
setup 5 $M
rm "$NPM_FAIL"
mkdir -p "$W/outside"; echo keep > "$W/outside/file"; ln -s "$W/outside" "$WT/$M"
setup 5 ""
check "4.1 no longer named: partial link and marker go, the target stays" "$RC:$(there "$WT/$M"):$(markers):$(there "$W/outside/file")" "0:absent:0:there"
check "4.2 and the gate passes" "$(gate; echo "$GATE")" "PASS setup"
touch "$NPM_FAIL"; setup 6 $M; rm "$NPM_FAIL"
mkdir -p "$WT/$M"; echo half > "$WT/$M/partial"; rm "$WT/package-lock.json"; echo x > "$WT/yarn.lock"
setup 6 $M
check "4.3 no longer an npm folder: the same" "$RC:$(there "$WT/$M"):$(markers)" "0:absent:0"
touch "$NPM_FAIL"; setup 7 $M; rm "$NPM_FAIL"
printf '%s\n' "$(lock '{"":{}}')" > "$WT/package-lock.json"
setup 7 $M
check "4.4 redone with nothing to install counts as success" "$RC:$(markers)" "0:0"
assert_str_has "4.5 and says so" "nothing to install" "$ERR"

echo "- the main checkout's tree is checked before it is copied"
copy_case() { # <label> <expected: copied|npm ci>
  setup 8 $M
  check "$1" "$RC:$(installs)" "0:$([ "$2" = copied ] && echo 0 || echo 1)"
  assert_str_has "$1 ($2)" "note: installed node_modules ($2)" "$ERR"
}
root_world; installed "" 2.0.0; copy_case "5.1 a drifted version" "npm ci"
check "5.1b the main checkout is left alone" "$(cat "$MAIN/$M/dep/package.json")" '{"version":"2.0.0"}'
root_world; rm -rf "$MAIN/$M/dep"; copy_case "5.2 a missing package" "npm ci"
root_world; put $M/.package-lock.json "$(lock '{"node_modules/dep":{"version":"1.0.0"},"node_modules/extra":{"version":"1.0.0"}}')"
copy_case "5.3 a package the lock file does not list" "npm ci"
for flag in optional devOptional; do
  new_world; put package.json "$(pkg)"
  put package-lock.json "$(lock "{\"node_modules/dep\":{\"version\":\"1.0.0\"},\"node_modules/opt\":{\"version\":\"1.0.0\",\"$flag\":true}}")"
  installed ""; commit_world; copy_case "5.4 an absent $flag package" copied
done
new_world; put package.json "$(pkg)"
put package-lock.json "$(lock '{"node_modules/dep":{"version":"1.0.0"},"packages/a/node_modules/dep":{"version":"2.0.0"}}')"
installed ""; commit_world; copy_case "5.5 a workspaces tree" "npm ci"
new_world; put package.json "$(pkg)"; put package-lock.json '{"lockfileVersion":1,"dependencies":{"dep":{"version":"1.0.0"}}}'
installed ""; commit_world
mkdir -p "$W/bin"; printf '#!/usr/bin/env bash\necho "$PWD" >> "$NPM_LOG"; mkdir -p node_modules\n' > "$W/bin/npm"; chmod +x "$W/bin/npm"
KEEP="$NPM_BIN"; NPM_BIN="$W/bin"; copy_case "5.6 a version 1 lock file cannot be verified" "npm ci"; NPM_BIN="$KEEP"
root_world; printf '#!/usr/bin/env bash\n:\n' > "$W/npm"; chmod +x "$W/npm"; rm -rf "$MAIN/$M"
KEEP="$NPM_BIN"; NPM_BIN="$W"; setup 9 $M; NPM_BIN="$KEEP"
check "5.7 an npm that leaves no node_modules fails" "$RC" "1"
assert_str_has "5.8 and says so" "it left no node_modules" "$ERR"
root_world; rm -rf "$MAIN/$M"; touch "$NPM_EDITS_LOCK"
setup 10 $M
check "5.9 an npm that changes the lock file fails, and it is restored" "$RC:$(git -C "$WT" status --porcelain):$(there "$WT/$M")" "1::absent"
root_world; rm -rf "$MAIN/$M"; touch "$NPM_FAIL"; put yarn.lock x; commit_world
setup 11 $M
assert_str_has "5.10 a leftover npm lock beside another manager's is named" "also has yarn.lock" "$ERR"

echo "- shrinkwrap"
new_world; put package.json "$(pkg)"; put npm-shrinkwrap.json "$(lock)"; installed ""; commit_world
copy_case "6.1 a shrinkwrap-only folder is copied when it matches" copied
new_world; put package.json "$(pkg)"; put npm-shrinkwrap.json "$(lock)"; commit_world
copy_case "6.2 and installed when the main checkout has none" "npm ci"

echo "- no lock file at all"
new_world; put package.json "$(pkg)"; installed ""; commit_world
setup 12 $M
check "7.1 a named node_modules that cannot be installed fails" "$RC:$(markers):$(installs)" "1:1:0"
assert_str_has "7.2 naming the folder, the lock file and the fix" "node_modules is missing: no lock file in .. Commit a package-lock.json, or remove node_modules from worktree.linkModules" "$ERR"
gate; check "7.3 and the gate fails too" "$GRC" "1"
setup 12 ""
check "7.4 until it is no longer named" "$RC:$(markers):$(gate; echo "$GATE")" "0:0:PASS setup"
setup 13 $M; printf '%s\n' "$(lock)" > "$WT/package-lock.json"
setup 13 $M
check "7.5 or a lock file is added" "$RC:$(markers):$(there "$WT/$M/dep")" "0:0:there"
for other in yarn.lock pnpm-lock.yaml bun.lock bun.lockb; do
  new_world; put package.json "$(pkg)"; put "$other" x; installed ""; commit_world
  setup 14 $M
  check "7.6 a $other project is not affected" "$RC:$(installs):$(there "$WT/$M")" "0:0:absent"
done
new_world; put package.json "$(pkg)"; put yarn.lock x; put web/package.json "$(pkg)"; commit_world
setup 15 web/$M
check "7.7 nor a workspace member whose lock file sits above" "$RC" "0"
new_world; put package.json "$(pkg)"; commit_world
OUT="$(cd "$MAIN" && CLAUDECODE=1 CONCERTINO_LINK_MODULES=$M CONCERTINO_WORKTREE_HOOKS="mkdir -p node_modules/dep" \
  "$S/setup-worktree.sh" T-16 bug/x/T-16 2>&1)"
check "7.8 nor a folder that a hook installs" "$?" "0"

echo "- a node_modules that holds only tool caches"
cache_only() { mkdir -p "$WT/$M/.cache/tool" "$WT/$M/.vite"; }
root_world
setup 25 ""
cache_only
setup 25 ""
assert_str_has "11.1 unnamed: it still warns" "WARNING . has a lock file but no node_modules" "$ERR"
setup 25 $M
check "11.2 named: it is replaced by the packages, not copied into" \
  "$RC:$(installs):$(there "$WT/$M/dep/package.json"):$(there "$WT/$M/$M"):$(there "$WT/$M/.cache")" "0:0:there:absent:absent"
assert_str_has "11.3 and says why" "holds no package (dot entries only)" "$ERR"
check "11.4 the gate passes" "$(gate; echo "$GATE")" "PASS setup"
mkdir -p "$WT/$M/.cache"
setup 25 $M
check "11.5 a folder with packages and a cache is kept" "$RC:$(there "$WT/$M/.cache")" "0:there"
assert_str_lacks "11.6 (nothing installed)" "note: installed" "$ERR"
new_world; put package.json "$(pkg)"; put package-lock.json "$(lock '{"node_modules/opt":{"version":"1.0.0","optional":true}}')"; commit_world
setup 26 ""; cache_only
setup 26 $M
check "11.7 with no required package, a cache-only folder is kept" "$RC:$(installs):$(there "$WT/$M/.cache")" "0:0:there"
new_world; put package.json "$(pkg)"; commit_world
setup 27 ""; cache_only
setup 27 $M
check "11.8 with no lock file, a cache-only folder is still missing" "$RC:$(markers)" "1:1"
assert_str_has "11.9 and says so" "node_modules is missing: no lock file" "$ERR"

echo "- warnings for folders nobody named"
new_world; put package.json "$(pkg)"; put package-lock.json "$(lock)"
put web/package.json "$(pkg)"; put web/package-lock.json "$(lock)"
put empty/package.json '{}'; put empty/package-lock.json "$(lock '{"":{}}')"; commit_world
setup 17 ""
check "8.1 setup succeeds and runs no npm" "$RC:$(installs)" "0:0"
assert_str_has "8.2 warns for the root" "WARNING . has a lock file but no node_modules" "$ERR"
assert_str_has "8.3 with the config change" "Add web/node_modules to worktree.linkModules and run \`concertino sync\`" "$ERR"
assert_str_lacks "8.4 not for a lock file that lists nothing" "empty" "$ERR"
setup 18 "./web/node_modules/"
assert_str_lacks "8.5 not for a named one, however it is written" "WARNING web" "$ERR"

echo "- a project without npm"
new_world; put main.go x; commit_world
setup 19 ""
check "9.1 succeeds with no npm and no guard" "$RC:$(installs):$(there "$MAIN/.concertino/scratch")" "0:0:absent"
assert_str_lacks "9.2 and no warning" "WARNING" "$ERR"
setup 20 vendor/$M
check "9.3 also with a folder named" "$RC:$(installs)" "0:0"

echo "- the scratch guard"
G=.concertino/scratch
new_world; put package.json '{"name":"x","type":"module"}'; commit_world
setup 21 ""
check "10.1 written, private, with the root's type" \
  "$(node -p 'const g=require(process.argv[1]); [g.private, g.type, Boolean(g.name && g.description)].join()' "$MAIN/$G/package.json")" "true,module,true"
check "10.2 git sees nothing new, and no .gitignore is needed" "$(g status --porcelain):$(there "$MAIN/$G/.gitignore")" ":absent"
printf 'mine\n' > "$MAIN/$G/package.json"
setup 22 ""
check "10.3 an existing file is left alone" "$(cat "$MAIN/$G/package.json")" "mine"
unignored() { new_world; printf 'node_modules/\nscripts/\n.concertino/worktrees/\n.concertino/runs/\n' > "$MAIN/.gitignore"; put package.json '{}'; commit_world; }
unignored
setup 23 ""
check "10.4 not ignored by the repository: it brings its own ignore file" "$RC:$(there "$MAIN/$G/package.json"):$(g status --porcelain)" "0:there:"
mkdir -p "$MAIN/$G/node_modules/y"; echo y > "$MAIN/$G/node_modules/y/f"; echo '{}' > "$MAIN/$G/package-lock.json"
check "10.5 which also covers an install made there" "$(g status --porcelain)" ""
unignored; mkdir -p "$MAIN/$G"; echo 'other' > "$MAIN/$G/.gitignore"; commit_world
setup 24 ""
check "10.6 an ignore file that does not cover it: no guard, nothing new" "$RC:$(there "$MAIN/$G/package.json"):$(g status --porcelain)" "0:absent:"
assert_str_has "10.7 and it says so" "no scratch guard" "$ERR"

echo
echo "  $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
