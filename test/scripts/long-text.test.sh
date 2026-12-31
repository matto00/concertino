#!/usr/bin/env bash
# CON-369: a search finds its line however long the text is. Under `pipefail`,
# `writer | grep -q` reads a match as "no match" once the text is longer than a
# pipe buffer: grep stops at the first match and the writer gets a broken pipe.
# Every case runs the real script, or a function taken from it, on long text
# with an early match.
#
# Run: bash test/scripts/long-text.test.sh
set -uo pipefail

# CON-181: scope every mktemp call in this file to a scratch TMPDIR.
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"
trap con181_cleanup_scratch EXIT

export NO_COLOR=1
unset FORCE_COLOR
unset $(compgen -v CONCERTINO_) $(compgen -v GIT_) 2>/dev/null

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
CORE="$ROOT/core/scripts"
PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); echo "  ok   $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  FAIL $1"; echo "       $2"; }
check(){ if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected [$3] got [$2]"; fi; }
. "$ROOT/test/scripts/lib/assert.sh" || exit 1
# Longer than any default pipe buffer.
over() { if [ "$1" -gt 100000 ]; then echo yes; else echo "no ($1 bytes)"; fi; }
g() { git -C "$REPO" -c user.email=t@t.test -c user.name=t "$@"; }
# many <dir>: 600 files with long names, so a list of their paths is long.
many() {
  local pad i
  pad="$(printf '%0200d' 0)"
  mkdir -p "$1"
  for i in $(seq 1000 1599); do : > "$1/$i-$pad"; done
}

echo "long-text.test.sh (CON-369: a match is found however long the text is)"

# --- the gate-chain check of assert-phase.sh delivery ---------------------------
W="$(mktemp -d)"; REPO="$W/main"
git init -q -b main "$REPO"
echo .concertino/ > "$REPO/.gitignore"
g add -A; g commit -q -m init
git init -q --bare "$W/remote.git"
g remote add origin "$W/remote.git"
g push -q origin main
g checkout -q -b long
many "$REPO/.husky"
g add -A; g commit -q -m hooks
g push -q origin long
OUT="$("$CORE/check-gate-chain-change.sh" "$REPO" origin/main T-1)"
check "gate-chain: control: the classifier says yes first" "${OUT%%$'\n'*}" "GATECHAIN yes"
check "gate-chain: control: and prints a long list" "$(over "${#OUT}")" "yes"
ERR="$(cd "$REPO" && "$CORE/assert-phase.sh" delivery "$REPO" long T-1 2>&1)"
assert_str_has "gate-chain: a long list of files still needs the evidence" \
  "Gate-Chain Implications Checklist evidence is missing" "$ERR"

# --- the overlap score of triage-followup.sh ------------------------------------
REPO="$W/triage"
git init -q -b main "$REPO"
g commit -q --allow-empty -m init
g checkout -q -b long
many "$REPO/src"
g add -A; g commit -q -m files
LIST="$(g diff --name-only main...HEAD)"
check "overlap: control: the diff list is long" "$(over "${#LIST}")" "yes"
OUT="$("$CORE/triage-followup.sh" description=x "files=${LIST%%$'\n'*}" ac_relevant=no effort=small worktree="$REPO" base=main)"
assert_str_has "overlap: a file early in a long diff counts" '"overlap":"high"' "$OUT"

# --- an existing worktree in setup-worktree.sh ----------------------------------
REPO="$W/setup"; S="$REPO/scripts/concertino"
git init -q -b main "$REPO"
mkdir -p "$S"
cp -r "$CORE/." "$S/"
printf '{"rendered":[]}\n' > "$S/.instrumentation-manifest.json"
cat > "$S/speeds.json" <<'EOF'
{ "budgets": { "executionCycles": 1, "skepticDesignRounds": 1, "skepticFinalRounds": 1, "debugAttempts": 1 },
  "speeds": { "default": { "budgets": {}, "roleTiers": { "orchestrator": "s", "executor": "s", "evaluator": "s", "skeptic": "s", "auditor": "s" } } },
  "modelTiers": { "claude-code": { "s": "sonnet" } }, "models": { "claude-code": {} } }
EOF
printf 'scripts/\n.concertino/\n' > "$REPO/.gitignore"
g add -A; g commit -q -m init
setup() { OUT="$(cd "$REPO" && PATH="${1:-}$PATH" CLAUDECODE=1 "$S/setup-worktree.sh" T-2 bug/x/T-2 2>&1)"; RC=$?; }
setup
check "worktree: control: the first setup passes" "$RC" "0"
# 40 more worktrees with very long paths, listed after this one.
LONG=""
for _ in $(seq 1 15); do LONG="$LONG/$(printf '%0200d' 0)"; done
for i in $(seq 1 40); do
  d="$REPO/.git/worktrees/fake$i"; mkdir -p "$d"
  echo "/zzz$i$LONG/.git" > "$d/gitdir"
  echo "ref: refs/heads/fake$i" > "$d/HEAD"
  echo ../.. > "$d/commondir"
done
LIST="$(git -C "$REPO" worktree list --porcelain)"
check "worktree: control: the worktree list is long" "$(over "${#LIST}")" "yes"
setup
check "worktree: the existing worktree is found in a long list" "$RC" "0"
assert_str_has "worktree: and reused" "note: worktree already present, reusing" "$OUT"

# A list that cannot be read stops setup: it is not "no such worktree".
mkdir "$W/bin"
cat > "$W/bin/git" <<EOF
#!/usr/bin/env bash
[ "\$1 \$2" = "worktree list" ] && exit 1
exec "$(command -v git)" "\$@"
EOF
chmod +x "$W/bin/git"
setup "$W/bin:"
check "worktree: a failed list fails setup" "$RC" "1"
assert_str_has "worktree: and says why" "FAIL could not list the worktrees" "$OUT"

# --- the owner of a port in start-servers.sh and stop-servers.sh ----------------
# No real port has this many sockets: awk and readlink stand in for /proc, and
# the PATH has no lsof. The wanted inode sorts first.
mkdir "$W/path"
for c in grep sort sed; do ln -s "$(command -v "$c")" "$W/path/$c"; done
for script in start-servers.sh stop-servers.sh; do
  FN="$(sed -n '/^pids_on_local_port() {/,/^}/p' "$CORE/$script")"
  check "port: control: the function is in $script" "${FN%% *}" "pids_on_local_port()"
  INODES="$(seq 1000000 1019999)"
  check "port: control: the inode list is long" "$(over "${#INODES}")" "yes"
  OUT="$(
    eval "$FN"
    me="$BASHPID"
    awk() { printf '%s\n' "$INODES"; }
    readlink() { [ "$1" = "/proc/${me}/fd/0" ] && echo 'socket:[1000000]'; }
    PATH="$W/path"
    found="$(pids_on_local_port 80 </dev/null)"
    [ "$found" = "$me" ] && echo found || echo "got '$found', wanted $me"
  )"
  check "port: $script finds the owner among many sockets" "$OUT" "found"
done

# --- pkg_is_named ----------------------------------------------------------------
named() { # <M>
  (
    . "$CORE/lib/worktree-packages.sh"
    CONCERTINO_LINK_MODULES="a $(seq -s ' ' 100000 120000)"
    pkg_is_named "$1"
  ); echo $?
}
check "packages: the first of many named folders is named" "$(named a)" "0"
check "packages: control: another folder is not" "$(named b)" "1"

echo "---"
echo "passed: $PASS, failed: $FAIL"
[ "$FAIL" -eq 0 ]
