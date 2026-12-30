#!/usr/bin/env bash
# Shell tests for scripts/concertino/check-gate-chain-change.sh (CON-132):
# mechanical classification of a branch's diff as touching the target
# repo's commit-gate chain. Every case runs the REAL script against a
# throwaway `mktemp -d` fixture repo, never a reimplementation.
set -uo pipefail

# CON-181: scope every mktemp/mktemp -d call in this file to a scratch
# TMPDIR removed on exit -- see test/scripts/lib/tmp-scratch.sh.
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"
trap con181_cleanup_scratch EXIT

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SCRIPT="$ROOT/core/scripts/check-gate-chain-change.sh"
PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); echo "  ok   $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  FAIL $1"; echo "       $2"; }
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/assert.sh" || exit 1
has()  { assert_str_has "$1" "$3" "$2"; }
lacks(){ assert_str_lacks "$1" "$3" "$2"; }

echo "check-gate-chain-change.sh (CON-132)"

# A base fixture repo shaped like a real target repo's commit-gate chain: a
# .husky/pre-commit hook that runs `npm run check:foo`, a package.json
# resolving that script name to scripts/check-foo.mjs, and an unrelated
# README the "ordinary diff" case touches instead.
new_base_repo() {
  local d; d="$(mktemp -d)"
  git -C "$d" init -q -b main
  mkdir -p "$d/.husky" "$d/scripts"
  cat > "$d/.husky/pre-commit" <<'EOF'
#!/usr/bin/env sh
npm run check:foo
EOF
  cat > "$d/package.json" <<'EOF'
{"scripts": {"check:foo": "node scripts/check-foo.mjs"}}
EOF
  cat > "$d/scripts/check-foo.mjs" <<'EOF'
console.log("ok");
EOF
  echo "hello" > "$d/README.md"
  git -C "$d" add -A
  git -C "$d" -c user.email=t@t.test -c user.name=t commit -q -m init
  printf '%s' "$d"
}

# --- Case 1: .husky/**-touching diff -> flagged -----------------------------
REPO="$(new_base_repo)"
git -C "$REPO" checkout -q -b feature-husky
cat > "$REPO/.husky/pre-commit" <<'EOF'
#!/usr/bin/env sh
npm run check:foo
npm run check:bar
EOF
git -C "$REPO" add -A
git -C "$REPO" -c user.email=t@t.test -c user.name=t commit -q -m "add gate"
OUT1="$("$SCRIPT" "$REPO" main 2>&1)"
has "husky-touching diff flagged" "$OUT1" "GATECHAIN yes"
has "husky-touching diff names .husky/pre-commit" "$OUT1" "HUSKY .husky/pre-commit"

# --- Case 2: hook-invoked-script-touching diff -> flagged -------------------
REPO2="$(new_base_repo)"
git -C "$REPO2" checkout -q -b feature-script
cat > "$REPO2/scripts/check-foo.mjs" <<'EOF'
console.log("changed");
EOF
git -C "$REPO2" add -A
git -C "$REPO2" -c user.email=t@t.test -c user.name=t commit -q -m "modify hook-invoked script"
OUT2="$("$SCRIPT" "$REPO2" main 2>&1)"
has "hook-invoked script diff flagged" "$OUT2" "GATECHAIN yes"
has "hook-invoked script diff names the script" "$OUT2" "SCRIPT scripts/check-foo.mjs"
lacks "hook-invoked script diff (no .husky/ path touched) has no HUSKY line" "$OUT2" "HUSKY "

# --- Case 3: ordinary diff -> not flagged -----------------------------------
REPO3="$(new_base_repo)"
git -C "$REPO3" checkout -q -b feature-ordinary
echo "more docs" >> "$REPO3/README.md"
git -C "$REPO3" add -A
git -C "$REPO3" -c user.email=t@t.test -c user.name=t commit -q -m "docs only"
OUT3="$("$SCRIPT" "$REPO3" main 2>&1)"
has "ordinary diff not flagged" "$OUT3" "GATECHAIN no"
lacks "ordinary diff has no HUSKY line" "$OUT3" "HUSKY "
lacks "ordinary diff has no SCRIPT line" "$OUT3" "SCRIPT "

rm -rf "$REPO" "$REPO2" "$REPO3"

# --- CON-323 review: names git would quote, renames and a diff that fails ----
committed() { git -C "$1" add -A; git -C "$1" -c user.email=t@t.test -c user.name=t commit -q -m "$2"; }
REPO4="$(new_base_repo)"
git -C "$REPO4" checkout -q -b feature-quoted
echo "exit 0" > "$REPO4/.husky/pre-pusé"
committed "$REPO4" "a hook with a non-ascii name"
has "a .husky file git would quote is flagged" "$("$SCRIPT" "$REPO4" main 2>&1)" "GATECHAIN yes"

REPO5="$(new_base_repo)"
printf '{"scripts": {"check:foo": "node scripts/chéck.mjs"}}\n' > "$REPO5/package.json"
echo "1" > "$REPO5/scripts/chéck.mjs"
committed "$REPO5" "a hook script with a non-ascii name"
git -C "$REPO5" checkout -q -b feature-quoted-script
echo "2" > "$REPO5/scripts/chéck.mjs"
committed "$REPO5" "change it"
has "a hook-invoked script git would quote is flagged" "$("$SCRIPT" "$REPO5" main 2>&1)" "SCRIPT scripts/chéck.mjs"

REPO6="$(new_base_repo)"
git -C "$REPO6" checkout -q -b feature-moved-hook
git -C "$REPO6" mv .husky/pre-commit old-hook.sh
committed "$REPO6" "move the hook away"
has "a hook renamed out of .husky is flagged" "$("$SCRIPT" "$REPO6" main 2>&1)" "HUSKY .husky/pre-commit"

WRAP="$(mktemp -d)"
printf '#!/usr/bin/env bash\ncase " $* " in *" diff "*) exit 128 ;; esac\nexec %q "$@"\n' "$(command -v git)" > "$WRAP/git"
chmod +x "$WRAP/git"
OUT7="$(PATH="$WRAP:$PATH" "$SCRIPT" "$REPO6" main 2>/dev/null)"; RC7=$?
if [ "$RC7" -ne 0 ]; then ok "a diff that fails is an error, not \"no\""; else bad "a diff that fails is an error, not \"no\"" "exit $RC7: $OUT7"; fi
rm -rf "$REPO4" "$REPO5" "$REPO6" "$WRAP"

echo ""
echo "check-gate-chain-change.sh: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
