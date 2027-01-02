#!/usr/bin/env bash
# Shell tests for core/scripts/test-gate-in-isolation.sh (CON-132).
#
# Every case runs the REAL helper against a throwaway repo (never this
# checkout, never the real concertino repo) so `persist-evidence.sh`'s own
# main-checkout resolution lands inside the throwaway repo, exactly like
# test/scripts/persist-evidence.test.sh's own pattern.
#
# Proves the methodology (known-bad reference script IS detected as
# corrupting the fixture; known-good reference script is detected as
# leaving it intact), decoupled from whatever real target script a delivery
# run later exercises — see design.md Decision 5 / the Risks section.
set -uo pipefail

# CON-181: scope every mktemp/mktemp -d call in this file to a scratch
# TMPDIR removed on exit -- see test/scripts/lib/tmp-scratch.sh.
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"
trap con181_cleanup_scratch EXIT

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SCRIPT="$ROOT/core/scripts/test-gate-in-isolation.sh"
FIXTURES_DIR="$ROOT/test/scripts/fixtures/gate-in-isolation"

PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); echo "  ok   $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  FAIL $1"; echo "       $2"; }
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/assert.sh" || exit 1
has()  { assert_str_has "$1" "$3" "$2"; }

echo "test-gate-in-isolation.sh (CON-132)"

new_repo_with_worktree() {
  local d; d="$(mktemp -d)"
  git -C "$d" init -q -b main
  git -C "$d" -c user.email=t@t.test -c user.name=t commit -q --allow-empty -m init
  git -C "$d" worktree add -q "$d/wt" -b feat 2>/dev/null
  printf '%s' "$d"
}

# --- Case A: known-bad reference script is DETECTED as corrupting the fixture ---
REPO_A="$(new_repo_with_worktree)"
cp "$FIXTURES_DIR/known-bad-git-init.sh" "$REPO_A/wt/known-bad.sh"
chmod +x "$REPO_A/wt/known-bad.sh"
OUT_A="$(cd "$REPO_A/wt" && "$SCRIPT" CON-132 "./known-bad.sh" 2>&1)"
RC_A=$?
[ "$RC_A" -ne 0 ] && ok "known-bad script: helper exits non-zero" \
  || bad "known-bad script: helper exits non-zero" "exit code was 0"
has "known-bad script: FAIL corruption message" "$OUT_A" "corrupted the fixture"
TRANSCRIPT_A="${REPO_A}/.concertino/runs/CON-132/evidence/.concertino/gate-chain-isolation-evidence/known-bad.sh.md"
[ -f "$TRANSCRIPT_A" ] && ok "known-bad script: transcript persisted" \
  || bad "known-bad script: transcript persisted" "missing: $TRANSCRIPT_A"
if [ -f "$TRANSCRIPT_A" ]; then
  has "known-bad script: transcript records FAIL verdict" "$(cat "$TRANSCRIPT_A")" "**FAIL**"
fi
rm -rf "$REPO_A"

# --- Case B: known-good reference script is DETECTED as leaving fixture intact ---
REPO_B="$(new_repo_with_worktree)"
cp "$FIXTURES_DIR/known-good-noop.sh" "$REPO_B/wt/known-good.sh"
chmod +x "$REPO_B/wt/known-good.sh"
OUT_B="$(cd "$REPO_B/wt" && "$SCRIPT" CON-132 "./known-good.sh" 2>&1)"
RC_B=$?
[ "$RC_B" -eq 0 ] && ok "known-good script: helper exits zero" \
  || bad "known-good script: helper exits zero" "exit code was $RC_B: $OUT_B"
has "known-good script: PASS line printed" "$OUT_B" "PASS known-good.sh"
TRANSCRIPT_B="${REPO_B}/.concertino/runs/CON-132/evidence/.concertino/gate-chain-isolation-evidence/.__known-good.sh.md"
# Destination naming flattens "/" -> "__"; "./known-good.sh" resolves relative
# to WORKTREE_PATH as "known-good.sh" (no leading "./" survives git's
# toplevel-relative resolution) — assert against the actual persisted path
# instead of assuming the exact flattening of a "./"-prefixed argument.
FOUND_TRANSCRIPT_B="$(find "${REPO_B}/.concertino/runs/CON-132/evidence" -name '*known-good*' 2>/dev/null | head -1)"
[ -n "$FOUND_TRANSCRIPT_B" ] && ok "known-good script: transcript persisted" \
  || bad "known-good script: transcript persisted" "no matching transcript under ${REPO_B}/.concertino/runs/CON-132/evidence"
if [ -n "$FOUND_TRANSCRIPT_B" ]; then
  has "known-good script: transcript records PASS verdict" "$(cat "$FOUND_TRANSCRIPT_B")" "**PASS**"
fi
rm -rf "$REPO_B"

# --- Case C: a real target already-safe under the hook-shaped env produces ---
# --- passing evidence from its single run (the case the round-1 REFUTE'd  ---
# --- red/green design made unobtainable) -----------------------------------
REPO_C="$(new_repo_with_worktree)"
cat > "$REPO_C/wt/safe-gate.sh" <<'EOF'
#!/usr/bin/env bash
# A representative "already safe" gate: reads git state via -C, never a
# bare `git init`/`git` call that would inherit an ambient GIT_DIR.
set -uo pipefail
git -C "$(pwd)" rev-parse --show-toplevel >/dev/null 2>&1 || true
exit 0
EOF
chmod +x "$REPO_C/wt/safe-gate.sh"
OUT_C="$(cd "$REPO_C/wt" && "$SCRIPT" CON-132 "./safe-gate.sh" 2>&1)"
RC_C=$?
[ "$RC_C" -eq 0 ] && ok "already-safe target: single run produces passing evidence" \
  || bad "already-safe target: single run produces passing evidence" "exit code was $RC_C: $OUT_C"
rm -rf "$REPO_C"

# --- CON-289: every target is run, or fails by name ---------------------------
# run_case <file> <mode> <content>: a fresh repo holding one target; sets OUT,
# RC and BODY (the persisted transcript).
run_case() {
  local repo; repo="$(new_repo_with_worktree)"
  printf '%b' "$3" > "$repo/wt/$1"
  chmod "$2" "$repo/wt/$1"
  OUT="$(cd "$repo/wt" && "$SCRIPT" CON-289 "./$1" 2>&1)"
  RC=$?
  BODY="$(cat "$repo/.concertino/runs/CON-289/evidence/.concertino/gate-chain-isolation-evidence/$1.md" 2>/dev/null)"
  rm -rf "$repo"
}

# runs <label> <file> <mode> <content> <expected output in the transcript>
runs() {
  run_case "$2" "$3" "$4"
  [ "$RC" -eq 0 ] && ok "$1: helper exits zero" || bad "$1: helper exits zero" "exit code was $RC: $OUT"
  has "$1: its output is in the transcript" "$BODY" "$5"
}

# not_run <label> <file> <mode> <content>
not_run() {
  run_case "$2" "$3" "$4"
  [ "$RC" -ne 0 ] && ok "$1: helper exits non-zero" || bad "$1: helper exits non-zero" "exit code was 0"
  has "$1: message names the target" "$OUT" "target script '$2' could not be run"
  has "$1: transcript records FAIL verdict" "$BODY" "**FAIL**"
  case "$BODY" in
    *'**PASS**'*) bad "$1: transcript has no bold PASS" "found one" ;;
    *) ok "$1: transcript has no bold PASS" ;;
  esac
}

runs "non-executable .cjs" gate.cjs 644 'console.log("ran-" + "cjs");\n' "ran-cjs"
runs "executable .cjs without #!" gate.cjs 755 'console.log("ran-" + "cjs");\n' "ran-cjs"
runs "executable .cjs with a bare #!" gate.cjs 755 '#! \nconsole.log("ran-" + "cjs");\n' "ran-cjs"
runs "executable .cjs keeps its shebang flags" gate.cjs 755 \
  '#!/usr/bin/env -S node --no-warnings\nconsole.log("argv=" + process.execArgv);\n' "argv=--no-warnings"
runs "non-executable .sh" gate.sh 644 'echo "ran-$((40 + 2))"\n' "ran-42"
runs "non-executable .js" gate.js 644 'console.log("ran-" + "js");\n' "ran-js"
runs "non-executable .mjs" gate.mjs 644 'console.log("ran-" + "mjs");\n' "ran-mjs"
runs "started target exiting 126" gate 755 '#!/usr/bin/env bash\necho "ran-$((40 + 2))"\nexit 126\n' "ran-42"
has "started target exiting 126: exit status recorded" "$BODY" 'own run: `126`'
runs "started target exiting 127" gate 755 '#!/usr/bin/env bash\necho "ran-$((40 + 2))"\nexit 127\n' "ran-42"
has "started target exiting 127: exit status recorded" "$BODY" 'own run: `127`'
runs "trailing blanks after the interpreter" gate 755 '#!/usr/bin/env bash \t\necho "ran-$((40 + 2))"\n' "ran-42"
runs "env -S with a quoted name" gate 755 '#!/usr/bin/env -S "bash" -e\necho "ran-$((40 + 2))"\n' "ran-42"

case "$OSTYPE" in
  darwin*) echo "  skip env -S with CRLF line endings (its env may split differently)" ;;
  *) runs "env -S with CRLF line endings" gate.cjs 755 '#!/usr/bin/env -S node\r\nconsole.log("ran-" + "crlf");\r\n' "ran-crlf" ;;
esac

not_run "non-executable unknown type" gate.txt 644 'echo hi\n'
not_run "missing shebang interpreter" gate 755 '#!/no/such/interpreter\necho hi\n'
not_run "CR after the shebang" gate 755 '#!/usr/bin/env bash\r\necho hi\r\n'
not_run "env with a missing name" gate 755 '#!/usr/bin/env con289-missing-tool\necho hi\n'
not_run "env -S with a missing name" gate 755 '#!/usr/bin/env -S con289-missing-tool --x\necho hi\n'
not_run "env -S, assignment before a missing name" gate 755 '#!/usr/bin/env -S FOO=1 con289-missing-tool\necho hi\n'
not_run "env -S -i before a missing name" gate 755 '#!/usr/bin/env -S -i con289-missing-tool\necho hi\n'
runs "env -S with -i and an assignment" gate 755 '#!/usr/bin/env -S -i FOO=1 bash\necho "ran-$((40 + FOO + 1))"\n' "ran-42"
TOOLS="$(mktemp -d)" # holds an interpreter that only the assigned PATH finds
printf '#!/bin/sh\necho "ran-$((40 + 2))"\n' > "$TOOLS/con289-tool"
chmod +x "$TOOLS/con289-tool"
runs "env -S assigning PATH" gate 755 "#!/usr/bin/env -S PATH=${TOOLS}:/usr/bin:/bin con289-tool\n" "ran-42"
runs "env -S -i with an assignment that starts with a digit" gate 755 '#!/usr/bin/env -S -i 9X=1 bash\necho "ran-$((40 + 2))"\n' "ran-42"
runs "env -S with a quoted assignment" gate 755 '#!/usr/bin/env -S FOO="a b c" bash\necho "ran-$((40 + 2))"\n' "ran-42"
PATH="$TOOLS:$PATH" not_run "env -S -i with a name only on the caller's PATH" gate 755 '#!/usr/bin/env -S -i con289-tool\necho hi\n'
printf 'echo hi\n' > "$TOOLS/con289-noexec"
chmod 644 "$TOOLS/con289-noexec"
PATH="$TOOLS:$PATH" not_run "env with a name whose only file is not executable" gate 755 '#!/usr/bin/env con289-noexec\necho hi\n'
not_run "wrong-format binary" gate 755 '\0177ELF\0002\0001\0001\0000garbage\0000\n'
not_run "executable .cjs with a missing interpreter name" gate.cjs 755 '#!/usr/bin/env -S con289-missing-tool\n'

# A target that started gives a result, whatever it then fails to start. Each
# inner binary is one the target writes into the disposable fixture.
BIN='printf "\\177ELF\\002\\001\\001\\000junk\\000" > inner; chmod +x inner\n'
for shebang in '#!/usr/bin/env bash\n' ''; do
  kind="${shebang:+with}"; kind="${kind:-without} #!"
  for body in 'exit 126' 'exit 127' "${BIN}exec ./inner" "${BIN}./inner" 'exec ./con289-absent' 'con289-absent-command'; do
    runs "started target $kind (${body##*\\n})" gate 755 "${shebang}echo \"ran-\$((40 + 2))\"\n${body}\n" "ran-42"
    has "started target $kind (${body##*\\n}): exit status recorded" "$BODY" 'own run: `12'
  done
  # Nothing printed before the failure: the error is the whole output.
  runs "silent start $kind, inner exec of a binary" gate 755 "${shebang}${BIN}exec ./inner\n" "/fixture-wt/inner: "
done

if [ "$(id -u)" -eq 0 ]; then
  echo "  skip unreadable target (root reads every file)"
else
  not_run "unreadable target" gate 111 '#!/usr/bin/env bash\necho hi\n'
fi
case "$OSTYPE" in
  darwin*) echo "  skip env bash -e (macOS splits the shebang line)" ;;
  *) not_run "env bash -e" gate 755 '#!/usr/bin/env bash -e\necho hi\n' ;;
esac

echo ""
echo "test-gate-in-isolation.sh: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
