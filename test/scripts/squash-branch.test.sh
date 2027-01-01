#!/usr/bin/env bash
set -uo pipefail

# CON-181: scope every mktemp/mktemp -d call in this file to a scratch
# TMPDIR removed on exit -- see test/scripts/lib/tmp-scratch.sh. This file
# already installs its own EXIT trap below (restore_script), so
# restore_script() also calls con181_cleanup_scratch instead of a second
# `trap ... EXIT`.
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"

# ===========================================================================
# squash-branch.test.sh (CON-129) — throwaway-repo acceptance test for the
# guarded Delivery squash step.
#
# Every fixture repo built here lives under a fresh temp dir created by
# `mktemp -d`. NEVER this repo (concertino) or helio. All assertions invoke
# the REAL `core/scripts/squash-branch.sh` file via subprocess against its
# real repo path — never an inline reimplementation of its logic — so a
# guard that's actually broken in the real file cannot pass by accident
# (the self-referential-test trap a past review caught).
# ===========================================================================

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SCRIPT="$ROOT/core/scripts/squash-branch.sh"
PASS=0; FAIL=0
ok()  { PASS=$((PASS+1)); echo "  ok   $1"; }
bad() { FAIL=$((FAIL+1)); echo "  FAIL $1"; echo "       $2"; }

# CON-151: restore from a snapshot taken NOW, not from git HEAD. The former
# `git checkout -- core/scripts/squash-branch.sh` did not restore this test's
# own mutation -- it discarded ANY uncommitted change to that file, so merely
# running this suite silently reverted a legitimate in-progress edit to the
# script, with no error and no diff to notice. Snapshotting the live file
# restores exactly what was there, whether or not it matches HEAD.
PRISTINE_SCRIPT="$(mktemp)"
cp "$ROOT/core/scripts/squash-branch.sh" "$PRISTINE_SCRIPT"
restore_script() {
  con181_cleanup_scratch
  cp "$PRISTINE_SCRIPT" "$ROOT/core/scripts/squash-branch.sh" 2>/dev/null || true
  rm -f "$PRISTINE_SCRIPT" "$ROOT/core/scripts/squash-branch.sh".bak.* \
        "$ROOT/core/scripts/squash-branch.sh".bak2.* \
        "$ROOT/core/scripts/squash-branch.sh".bak3.* 2>/dev/null || true
}
# Belt-and-braces: whatever else happens, the real script must never be left
# mutated when this test process exits.
trap restore_script EXIT

commit_all() {
  local repo="$1" msg="$2"
  git -C "$repo" add -A
  git -C "$repo" -c user.email=t@t.com -c user.name=t commit -q -m "$msg"
}

# ---------------------------------------------------------------------
# Scenario 1 (tasks 3.1-3.4): base advances mid-run with a sibling merge;
# prove the naive `git reset --soft origin/main` WOULD revert it, then
# prove the real script does not, then prove the guard can be made to fail
# by mutating the real file in place.
# ---------------------------------------------------------------------
echo "Scenario 1: base advanced mid-run must not be absorbed as a revert"

BASE1="$(mktemp -d)"
REMOTE1="$BASE1/remote.git"
PRIMARY1="$BASE1/primary"
BRANCH1="$BASE1/branch-checkout"

git init -q --bare "$REMOTE1"
git clone -q "$REMOTE1" "$PRIMARY1" 2>/dev/null
echo "root" > "$PRIMARY1/root.txt"
commit_all "$PRIMARY1" "init"
git -C "$PRIMARY1" branch -M main
git -C "$PRIMARY1" push -q origin main

# Second clone as the feature branch's own checkout (this simulates the
# worktree the executor works in).
git clone -q "$REMOTE1" "$BRANCH1" 2>/dev/null
git -C "$BRANCH1" checkout -q -b feature/con-129/CON-129 origin/main
echo "own work" > "$BRANCH1/own-file.txt"
commit_all "$BRANCH1" "feature commit 1"
echo "own work 2" >> "$BRANCH1/own-file.txt"
commit_all "$BRANCH1" "feature commit 2"

# Meanwhile, a SIBLING run merges to origin/main via the primary checkout —
# this simulates HEL-772 landing while HEL-548 (this branch) is still in
# Execution/Evaluation.
echo "sibling feature" > "$PRIMARY1/sibling-file.txt"
commit_all "$PRIMARY1" "sibling merge: unrelated work"
git -C "$PRIMARY1" push -q origin main

git -C "$BRANCH1" fetch -q origin

# What the naive reset would do to a REAL repo, stated before any experiment:
# `git reset --soft origin/main` reads origin/main's CURRENT tip (which now
# includes the sibling commit) rather than the commit this branch actually
# diverged from. Since origin/main is now AHEAD of the merge-base by the
# sibling commit, and the feature branch's own commits are on top of the old
# main, resetting to the live tip and then committing "everything currently
# different from origin/main" would stage sibling-file.txt for DELETION
# (it exists on origin/main but the reset target now includes it as
# "already committed", except our tree lacks it via checkout — in the
# canonical failure this manifests as the sibling's files disappearing from
# the squashed diff / being staged as reverted). We demonstrate this
# concretely via the mutated-script scenario below (3.4) rather than via a
# second hand-rolled naive command here, exactly to avoid re-deriving the
# bug from an inline copy of the buggy logic.
echo "  [pre-check] if reset naively against origin/main's live tip, the" \
     "sibling commit's file (sibling-file.txt) would be excluded from what" \
     "the feature branch \"owns\", and a squash commit built off that reset" \
     "would stage sibling-file.txt for deletion relative to the prior tree."

CHANGE_DIR1="openspec/changes/con-129-demo"
mkdir -p "$BRANCH1/$CHANGE_DIR1"
cat > "$BRANCH1/$CHANGE_DIR1/files-modified.md" <<'EOF'
- `own-file.txt` — feature work
EOF
commit_all "$BRANCH1" "add change artifacts"

OUT1="$("$SCRIPT" "$BRANCH1" origin main "CON-129 test squash" "$CHANGE_DIR1" 2>&1)"
RC1=$?
if [ "$RC1" -eq 0 ]; then ok "3.3 real script exits 0 against the advanced-base fixture"; else bad "3.3 real script exits 0 against the advanced-base fixture" "exit=$RC1 output=$OUT1"; fi

if ! FILES="$(git -C "$BRANCH1" show --name-only --pretty=format: HEAD 2>/dev/null)" || grep -qx "sibling-file.txt" <<<"$FILES"; then
  bad "3.3 squash commit must not touch sibling-file.txt" "it appeared in HEAD's file list"
else
  ok "3.3 squash commit does not touch sibling-file.txt"
fi

if FILES="$(git -C "$BRANCH1" show --name-only --pretty=format: HEAD 2>/dev/null)" && grep -qx "own-file.txt" <<<"$FILES"; then
  ok "3.3 squash commit contains the branch's own file"
else
  bad "3.3 squash commit contains the branch's own file" "own-file.txt missing from HEAD"
fi

grep -qi "base ${BASE1##*/}" <<<"$OUT1" 2>/dev/null # no-op guard against unbound var warnings
if grep -qi "advanced" <<<"$OUT1"; then
  ok "3.1/D3 base advancement is logged"
else
  bad "3.1/D3 base advancement is logged" "no 'advanced' text in output: $OUT1"
fi

# --- 3.4: prove the guard can actually fire by mutating the REAL script ---
echo "Scenario 1b: guard must fire when the real script is degraded to the naive reset"

BRANCH1B="$BASE1/branch-checkout-2"
git clone -q "$REMOTE1" "$BRANCH1B" 2>/dev/null
git -C "$BRANCH1B" checkout -q -b feature/con-129/CON-129-b origin/main
git -C "$BRANCH1B" reset -q --hard "$(git -C "$BRANCH1" merge-base HEAD origin/main)" 2>/dev/null || true
# Rebuild the same feature commits on the pre-sibling base for a clean second fixture.
git -C "$BRANCH1B" checkout -q -b feature/con-129/CON-129-c "$(git -C "$PRIMARY1" rev-parse HEAD~1)"
echo "own work" > "$BRANCH1B/own-file.txt"
commit_all "$BRANCH1B" "feature commit 1"
echo "own work 2" >> "$BRANCH1B/own-file.txt"
commit_all "$BRANCH1B" "feature commit 2"
mkdir -p "$BRANCH1B/$CHANGE_DIR1"
cat > "$BRANCH1B/$CHANGE_DIR1/files-modified.md" <<'EOF'
- `own-file.txt` — feature work
EOF
commit_all "$BRANCH1B" "add change artifacts"
git -C "$BRANCH1B" fetch -q origin

cp "$SCRIPT" "$SCRIPT.bak.$$"
cat > "$SCRIPT" <<'NAIVE'
#!/usr/bin/env bash
set -uo pipefail
WORKTREE_PATH="$1"; BASE_REMOTE="$2"; BASE_BRANCH="$3"; SUBJECT="$4"
git -C "$WORKTREE_PATH" reset --soft "${BASE_REMOTE}/${BASE_BRANCH}"
git -C "$WORKTREE_PATH" commit -q -m "$SUBJECT"
echo "READY naive squash"
exit 0
NAIVE
chmod +x "$SCRIPT"

OUT1B="$("$SCRIPT" "$BRANCH1B" origin main "CON-129 naive squash" "$CHANGE_DIR1" 2>&1)"
if FILES="$(git -C "$BRANCH1B" show --name-only --pretty=format: HEAD 2>/dev/null)" && grep -qx "sibling-file.txt" <<<"$FILES"; then
  ok "3.4 naive (mutated) script reproduces the revert (sibling-file.txt staged/committed)"
else
  bad "3.4 naive (mutated) script reproduces the revert" "sibling-file.txt did not appear; naive fixture invalid: $OUT1B"
fi

mv "$SCRIPT.bak.$$" "$SCRIPT"
chmod +x "$SCRIPT"

BRANCH1C="$BASE1/branch-checkout-3"
git clone -q "$REMOTE1" "$BRANCH1C" 2>/dev/null
git -C "$BRANCH1C" checkout -q -b feature/con-129/CON-129-d "$(git -C "$PRIMARY1" rev-parse HEAD~1)"
echo "own work" > "$BRANCH1C/own-file.txt"
commit_all "$BRANCH1C" "feature commit 1"
echo "own work 2" >> "$BRANCH1C/own-file.txt"
commit_all "$BRANCH1C" "feature commit 2"
mkdir -p "$BRANCH1C/$CHANGE_DIR1"
cat > "$BRANCH1C/$CHANGE_DIR1/files-modified.md" <<'EOF'
- `own-file.txt` — feature work
EOF
commit_all "$BRANCH1C" "add change artifacts"
git -C "$BRANCH1C" fetch -q origin

OUT1C="$("$SCRIPT" "$BRANCH1C" origin main "CON-129 restored squash" "$CHANGE_DIR1" 2>&1)"
RC1C=$?
if [ "$RC1C" -eq 0 ] && FILES="$(git -C "$BRANCH1C" show --name-only --pretty=format: HEAD 2>/dev/null)" && ! grep -qx "sibling-file.txt" <<<"$FILES"; then
  ok "3.4 real (restored) script passes again after trap-restore"
else
  bad "3.4 real (restored) script passes again after trap-restore" "exit=$RC1C output=$OUT1C"
fi

# ---------------------------------------------------------------------
# Scenario 2 (tasks 3.5): files-modified.md guard, non-default change-dir.
# ---------------------------------------------------------------------
echo "Scenario 2: files-modified.md guard trips on an undeclared stray file (non-default change-dir)"

BASE2="$(mktemp -d)"
REMOTE2="$BASE2/remote.git"
BRANCH2="$BASE2/branch-checkout"

git init -q --bare "$REMOTE2"
git clone -q "$REMOTE2" "$BASE2/primary" 2>/dev/null
echo "root" > "$BASE2/primary/root.txt"
commit_all "$BASE2/primary" "init"
git -C "$BASE2/primary" branch -M main
git -C "$BASE2/primary" push -q origin main

git clone -q "$REMOTE2" "$BRANCH2" 2>/dev/null
git -C "$BRANCH2" checkout -q -b feature/con-129/CON-129-e origin/main
CHANGE_DIR2="spec/changes/con-129-demo"
mkdir -p "$BRANCH2/$CHANGE_DIR2"
cat > "$BRANCH2/$CHANGE_DIR2/files-modified.md" <<'EOF'
- `declared-file.txt` — the only file this run declares
EOF
echo "declared" > "$BRANCH2/declared-file.txt"
echo "stray" > "$BRANCH2/stray-unrelated-file.txt"
commit_all "$BRANCH2" "executor commit (with an undeclared stray file)"

HEAD_BEFORE2="$(git -C "$BRANCH2" rev-parse HEAD)"
COMMIT_COUNT_BEFORE2="$(git -C "$BRANCH2" rev-list --count HEAD)"

OUT2="$("$SCRIPT" "$BRANCH2" origin main "CON-129 should not commit" "$CHANGE_DIR2" 2>&1)"
RC2=$?
if [ "$RC2" -ne 0 ]; then ok "3.5 guard exits non-zero for an undeclared stray file"; else bad "3.5 guard exits non-zero for an undeclared stray file" "exit=0 output=$OUT2"; fi
if grep -qF "stray-unrelated-file.txt" <<<"$OUT2"; then
  ok "3.5 guard output names the unexpected file explicitly"
else
  bad "3.5 guard output names the unexpected file explicitly" "output: $OUT2"
fi
# No new commit should have been created, and — per the validate-before-reset
# contract (CON-163) — HEAD must not have moved at all: the guard now runs
# BEFORE any reset, so a refusal leaves the branch's own commits exactly
# where the executor left them, reachable from HEAD. Compare against values
# recorded before the run, never against a literal.
COMMIT_COUNT2="$(git -C "$BRANCH2" rev-list --count HEAD)"
if [ "$COMMIT_COUNT2" -eq "$COMMIT_COUNT_BEFORE2" ]; then
  ok "3.5 no squash commit was created on guard trip (commit count unchanged)"
else
  bad "3.5 no squash commit was created on guard trip (commit count unchanged)" "before=$COMMIT_COUNT_BEFORE2 after=$COMMIT_COUNT2"
fi
HEAD_AFTER2="$(git -C "$BRANCH2" rev-parse HEAD)"
if [ "$HEAD_AFTER2" = "$HEAD_BEFORE2" ]; then
  ok "3.5 HEAD is unchanged across the guard trip"
else
  bad "3.5 HEAD is unchanged across the guard trip" "before=$HEAD_BEFORE2 after=$HEAD_AFTER2"
fi
# The stray file is not lost: it is still present and reachable from HEAD.
# In this fixture it was committed by the executor before the script ran, so
# the index is legitimately clean after the fix (nothing was ever reset) —
# the old "remains staged" form cannot hold under the new ordering. What
# matters is that the file still exists on the branch's own history.
if FILES="$(git -C "$BRANCH2" show --name-only --pretty=format: HEAD 2>/dev/null)" && grep -qx "stray-unrelated-file.txt" <<<"$FILES"; then
  ok "3.5 the stray file remains reachable from HEAD after the guard trip (work not lost)"
else
  bad "3.5 the stray file remains reachable from HEAD after the guard trip (work not lost)" "not found in HEAD's tree"
fi

echo "Scenario 2b: deleting the guard block from the real script makes this fail (exit 0, commits)"
cp "$SCRIPT" "$SCRIPT.bak2.$$"
# Neutralize the "Any staged path outside the allowed union" hard-stop by
# turning its exit 1 into exit 0, mutating the REAL file in place (not an
# inline copy) via a targeted, unique-line sed substitution.
python3 - "$SCRIPT" <<'PYEOF'
import sys
path = sys.argv[1]
with open(path) as f:
    lines = f.readlines()
target = '    echo "Refusing to commit. Investigate before re-running." >&2\n'
idx = lines.index(target)
# The next line is this stop's exit — comment it out so control falls
# through to the commit section below, proving the guard block (not some
# other unrelated line) was what stopped the commit.
assert lines[idx + 1].strip() == 'exit "$LIST_EXIT"', lines[idx + 1]
lines[idx + 1] = "    : # guard exit removed by test mutation\n"
with open(path, "w") as f:
    f.writelines(lines)
PYEOF
chmod +x "$SCRIPT"

BRANCH2B="$BASE2/branch-checkout-2"
git clone -q "$REMOTE2" "$BRANCH2B" 2>/dev/null
git -C "$BRANCH2B" checkout -q -b feature/con-129/CON-129-f origin/main
mkdir -p "$BRANCH2B/$CHANGE_DIR2"
cat > "$BRANCH2B/$CHANGE_DIR2/files-modified.md" <<'EOF'
- `declared-file.txt` — the only file this run declares
EOF
echo "declared" > "$BRANCH2B/declared-file.txt"
echo "stray" > "$BRANCH2B/stray-unrelated-file.txt"
commit_all "$BRANCH2B" "executor commit (with an undeclared stray file)"

OUT2B="$("$SCRIPT" "$BRANCH2B" origin main "CON-129 guard removed" "$CHANGE_DIR2" 2>&1)"
RC2B=$?
if [ "$RC2B" -eq 0 ]; then
  ok "3.5 guard-removed mutation now fails-to-fail (exits 0, proving the guard block was load-bearing)"
else
  bad "3.5 guard-removed mutation now fails-to-fail" "expected exit 0 (bug reproduced) but got exit=$RC2B output=$OUT2B"
fi

mv "$SCRIPT.bak2.$$" "$SCRIPT"
chmod +x "$SCRIPT"

BRANCH2C="$BASE2/branch-checkout-3"
git clone -q "$REMOTE2" "$BRANCH2C" 2>/dev/null
git -C "$BRANCH2C" checkout -q -b feature/con-129/CON-129-g origin/main
mkdir -p "$BRANCH2C/$CHANGE_DIR2"
cat > "$BRANCH2C/$CHANGE_DIR2/files-modified.md" <<'EOF'
- `declared-file.txt` — the only file this run declares
EOF
echo "declared" > "$BRANCH2C/declared-file.txt"
echo "stray" > "$BRANCH2C/stray-unrelated-file.txt"
commit_all "$BRANCH2C" "executor commit (with an undeclared stray file)"

OUT2C="$("$SCRIPT" "$BRANCH2C" origin main "CON-129 restored guard" "$CHANGE_DIR2" 2>&1)"
RC2C=$?
if [ "$RC2C" -ne 0 ]; then
  ok "3.5 restored real script trips the guard again after trap-restore"
else
  bad "3.5 restored real script trips the guard again after trap-restore" "exit=$RC2C output=$OUT2C"
fi

# ---------------------------------------------------------------------
# Scenario 2d (task 3.2, design.md D4): mutation proof for the
# validate-before-reset ordering (CON-163). The regression guard added
# above (HEAD unchanged across a refused run) must be mutation-failable by
# reintroducing the EARLY reset specifically -- not by weakening the guard's
# strictness, which would prove the wrong thing. Uses a fixture whose branch
# carries its own commit past the merge-base (declared-file.txt +
# stray-unrelated-file.txt, committed via commit_all below), so HEAD and the
# merge-base do not coincide and the assertion is not vacuous.
# ---------------------------------------------------------------------
echo "Scenario 2d: mutation proof -- reintroducing the early reset makes the HEAD-unchanged guard go red"

BRANCH2D="$BASE2/branch-checkout-4"
git clone -q "$REMOTE2" "$BRANCH2D" 2>/dev/null
git -C "$BRANCH2D" checkout -q -b feature/con-129/CON-129-h origin/main
mkdir -p "$BRANCH2D/$CHANGE_DIR2"
cat > "$BRANCH2D/$CHANGE_DIR2/files-modified.md" <<'EOF'
- `declared-file.txt` — the only file this run declares
EOF
echo "declared" > "$BRANCH2D/declared-file.txt"
echo "stray" > "$BRANCH2D/stray-unrelated-file.txt"
commit_all "$BRANCH2D" "executor commit (with an undeclared stray file)"

cp "$SCRIPT" "$SCRIPT.bak.$$"
# Reintroduce the early reset at its OLD position -- immediately after the
# merge-base is computed, before the staged-set inspection -- exactly the
# defect CON-163 fixes. This is the ordering mutation, not a guard-strictness
# mutation.
python3 - "$SCRIPT" <<'PYEOF'
import sys
path = sys.argv[1]
with open(path) as f:
    lines = f.readlines()
target = "# --- Staged file set (prospective: computed against the merge-base without\n"
idx = lines.index(target)
early_reset = (
    'if ! git_wt reset --soft "$MERGE_BASE" >/dev/null 2>&1; then\n'
    '  echo "FAIL git reset --soft ${MERGE_BASE} failed" >&2\n'
    '  exit 1\n'
    'fi\n\n'
)
lines.insert(idx, early_reset)
with open(path, "w") as f:
    f.writelines(lines)
PYEOF
chmod +x "$SCRIPT"

HEAD_BEFORE2D="$(git -C "$BRANCH2D" rev-parse HEAD)"
OUT2D="$("$SCRIPT" "$BRANCH2D" origin main "CON-129 should not commit" "$CHANGE_DIR2" 2>&1)"
RC2D=$?
HEAD_AFTER2D="$(git -C "$BRANCH2D" rev-parse HEAD)"

if [ "$RC2D" -ne 0 ] && [ "$HEAD_AFTER2D" != "$HEAD_BEFORE2D" ]; then
  ok "3.2 HEAD-unchanged guard is mutation-failable by reintroducing the early reset (HEAD moved: before=$HEAD_BEFORE2D after=$HEAD_AFTER2D)"
else
  bad "3.2 HEAD-unchanged guard is mutation-failable by reintroducing the early reset" "expected refusal with HEAD moved; got exit=$RC2D before=$HEAD_BEFORE2D after=$HEAD_AFTER2D output=$OUT2D"
fi

mv "$SCRIPT.bak.$$" "$SCRIPT"
chmod +x "$SCRIPT"

# ---------------------------------------------------------------------
# Scenario 3 (tasks 3.6): always print staged count/list, no violations.
# ---------------------------------------------------------------------
echo "Scenario 3: staged count + list always printed on an ordinary clean squash"

BASE3="$(mktemp -d)"
REMOTE3="$BASE3/remote.git"
BRANCH3="$BASE3/branch-checkout"

git init -q --bare "$REMOTE3"
git clone -q "$REMOTE3" "$BASE3/primary" 2>/dev/null
echo "root" > "$BASE3/primary/root.txt"
commit_all "$BASE3/primary" "init"
git -C "$BASE3/primary" branch -M main
git -C "$BASE3/primary" push -q origin main

git clone -q "$REMOTE3" "$BRANCH3" 2>/dev/null
git -C "$BRANCH3" checkout -q -b feature/con-129/CON-129-h origin/main
CHANGE_DIR3="openspec/changes/con-129-clean-demo"
mkdir -p "$BRANCH3/$CHANGE_DIR3"
cat > "$BRANCH3/$CHANGE_DIR3/files-modified.md" <<'EOF'
- `clean-file.txt` — the only file this run declares
EOF
echo "clean" > "$BRANCH3/clean-file.txt"
commit_all "$BRANCH3" "clean executor commit"

OUT3="$("$SCRIPT" "$BRANCH3" origin main "CON-129 clean squash" "$CHANGE_DIR3" 2>&1)"
RC3=$?
if [ "$RC3" -eq 0 ]; then ok "3.6 clean squash exits 0"; else bad "3.6 clean squash exits 0" "exit=$RC3 output=$OUT3"; fi
if grep -qF "Staged file count:" <<<"$OUT3"; then
  ok "3.6 staged file count is printed"
else
  bad "3.6 staged file count is printed" "output: $OUT3"
fi
if grep -qF "clean-file.txt" <<<"$OUT3"; then
  ok "3.6 staged file list names the staged file"
else
  bad "3.6 staged file list names the staged file" "output: $OUT3"
fi
# Order: count/list must appear before "READY" (the commit having happened).
COUNT_LINE="$(echo "$OUT3" | grep -n "Staged file count:" | head -1 | cut -d: -f1)"
READY_LINE="$(echo "$OUT3" | grep -n "^READY" | head -1 | cut -d: -f1)"
if [ -n "$COUNT_LINE" ] && [ -n "$READY_LINE" ] && [ "$COUNT_LINE" -lt "$READY_LINE" ]; then
  ok "3.6 staged count/list printed before the commit-confirming READY line"
else
  bad "3.6 staged count/list printed before the commit-confirming READY line" "count_line=$COUNT_LINE ready_line=$READY_LINE"
fi

# ---------------------------------------------------------------------
# Scenario 4 (tasks 3.7): unparseable files-modified.md, non-default change-dir.
# ---------------------------------------------------------------------
echo "Scenario 4: unparseable files-modified.md fails loudly, --allow-empty-declaration opts in"

BASE4="$(mktemp -d)"
REMOTE4="$BASE4/remote.git"

git init -q --bare "$REMOTE4"
git clone -q "$REMOTE4" "$BASE4/primary" 2>/dev/null
echo "root" > "$BASE4/primary/root.txt"
commit_all "$BASE4/primary" "init"
git -C "$BASE4/primary" branch -M main
git -C "$BASE4/primary" push -q origin main

CHANGE_DIR4="spec/changes/con-129-unparseable-demo"

make_branch4() {
  local dir="$1"
  git clone -q "$REMOTE4" "$dir" 2>/dev/null
  git -C "$dir" checkout -q -b "feature/con-129/$(basename "$dir")" origin/main
  mkdir -p "$dir/$CHANGE_DIR4"
  cat > "$dir/$CHANGE_DIR4/files-modified.md" <<'EOF'
This run touched about 190 files across the reorganized directory tree; see
the accompanying commit for the full list rather than an enumeration here.
EOF
  echo "outstanding" > "$dir/outstanding-file.txt"
  commit_all "$dir" "executor commit (free-form, unenumerated declaration)"
}

BRANCH4A="$BASE4/branch-a"
make_branch4 "$BRANCH4A"
HEAD_BEFORE4A="$(git -C "$BRANCH4A" rev-parse HEAD)"
OUT4A="$("$SCRIPT" "$BRANCH4A" origin main "CON-129 unparseable, no opt-in" "$CHANGE_DIR4" 2>&1)"
RC4A=$?
if [ "$RC4A" -ne 0 ]; then ok "3.7 unparseable declaration fails loudly without --allow-empty-declaration"; else bad "3.7 unparseable declaration fails loudly without --allow-empty-declaration" "exit=0 output=$OUT4A"; fi
if grep -qF "outstanding-file.txt" <<<"$OUT4A" && grep -qi "190 files" <<<"$OUT4A"; then
  ok "3.7 output includes both the raw declaration content and the outstanding staged path"
else
  bad "3.7 output includes both the raw declaration content and the outstanding staged path" "output: $OUT4A"
fi
HEAD_AFTER4A="$(git -C "$BRANCH4A" rev-parse HEAD)"
if [ "$HEAD_AFTER4A" = "$HEAD_BEFORE4A" ]; then
  ok "3.3 HEAD is unchanged across the missing/unparseable-declaration refusal"
else
  bad "3.3 HEAD is unchanged across the missing/unparseable-declaration refusal" "before=$HEAD_BEFORE4A after=$HEAD_AFTER4A"
fi

BRANCH4B="$BASE4/branch-b"
make_branch4 "$BRANCH4B"
OUT4B="$("$SCRIPT" "$BRANCH4B" origin main "CON-129 unparseable, with opt-in" "$CHANGE_DIR4" --allow-empty-declaration 2>&1)"
RC4B=$?
if [ "$RC4B" -eq 0 ]; then ok "3.7 --allow-empty-declaration opts in and succeeds"; else bad "3.7 --allow-empty-declaration opts in and succeeds" "exit=$RC4B output=$OUT4B"; fi

# ---------------------------------------------------------------------
# Scenario 5 (CON-151): a grouped bullet declares EVERY path on it, and the
# widened parse does not overshoot into over-declaring.
# ---------------------------------------------------------------------
echo "Scenario 5: grouped-bullet declarations (CON-151)"

BASE5="$(mktemp -d)"
REMOTE5="$BASE5/remote.git"
git init -q --bare "$REMOTE5"
git clone -q "$REMOTE5" "$BASE5/primary" 2>/dev/null
echo "root" > "$BASE5/primary/root.txt"
commit_all "$BASE5/primary" "init"
git -C "$BASE5/primary" branch -M main
git -C "$BASE5/primary" push -q origin main
CHANGE_DIR5="spec/changes/con-151-demo"

# 5a: three paths on ONE bullet, plus a continuation line. Before the fix the
# parse kept only alpha.txt, so beta/gamma tripped the guard as "undeclared".
BRANCH5A="$BASE5/branch-a"
git clone -q "$REMOTE5" "$BRANCH5A" 2>/dev/null
git -C "$BRANCH5A" checkout -q -b feature/con-151/CON-151-a origin/main
mkdir -p "$BRANCH5A/$CHANGE_DIR5"
cat > "$BRANCH5A/$CHANGE_DIR5/files-modified.md" <<'EOF'
- `alpha.txt`, `beta.txt` and `gamma.txt` — all three rewritten together
EOF
for f in alpha beta gamma; do echo "$f" > "$BRANCH5A/$f.txt"; done
commit_all "$BRANCH5A" "executor commit (grouped bullet)"
OUT5A="$("$SCRIPT" "$BRANCH5A" origin main "CON-151 grouped bullet" "$CHANGE_DIR5" 2>&1)"
RC5A=$?
if [ "$RC5A" -eq 0 ]; then
  ok "CON-151 every path on a grouped bullet is declared"
else
  bad "CON-151 every path on a grouped bullet is declared" "exit=$RC5A output=$OUT5A"
fi

# 5b: guards the guard. A genuinely undeclared stray must STILL trip, and an
# inline code span on a bullet (`--allow-empty-declaration`) must not become a
# declaration. Over-declaring is the one direction that would weaken D2a.
BRANCH5B="$BASE5/branch-b"
git clone -q "$REMOTE5" "$BRANCH5B" 2>/dev/null
git -C "$BRANCH5B" checkout -q -b feature/con-151/CON-151-b origin/main
mkdir -p "$BRANCH5B/$CHANGE_DIR5"
cat > "$BRANCH5B/$CHANGE_DIR5/files-modified.md" <<'EOF'
- `alpha.txt`, `beta.txt` — declared pair; pass `--allow-empty-declaration` to skip
  `sneaky.txt` — continuation line, carries no bullet, declares nothing
EOF
for f in alpha beta sneaky; do echo "$f" > "$BRANCH5B/$f.txt"; done
commit_all "$BRANCH5B" "executor commit (undeclared continuation-line file)"
OUT5B="$("$SCRIPT" "$BRANCH5B" origin main "CON-151 no overshoot" "$CHANGE_DIR5" 2>&1)"
RC5B=$?
if [ "$RC5B" -ne 0 ] && grep -qF "sneaky.txt" <<<"$OUT5B"; then
  ok "CON-151 a continuation-line path is still undeclared and still trips the guard"
else
  bad "CON-151 a continuation-line path is still undeclared and still trips the guard" "exit=$RC5B output=$OUT5B"
fi
if grep -q "chained to one by a trailing comma" <<<"$OUT5B"; then
  ok "CON-151 refusal explains the bullet/continuation format rule"
else
  bad "CON-151 refusal explains the bullet/continuation format rule" "output: $OUT5B"
fi

# ---------------------------------------------------------------------
# Scenario 6 (CON-162, tasks 4.1-4.5, 4.4c): the guard must validate the
# STAGED BLOB of files-modified.md, not the worktree copy, and an
# index/worktree divergence of the declaration file itself must be a loud
# refusal rather than silently resolved either way.
# ---------------------------------------------------------------------
echo "Scenario 6: CON-162 -- guard validates the staged declaration blob, not the worktree copy"

BASE6="$(mktemp -d)"
REMOTE6="$BASE6/remote.git"
git init -q --bare "$REMOTE6"
git clone -q "$REMOTE6" "$BASE6/primary" 2>/dev/null
echo "root" > "$BASE6/primary/root.txt"
commit_all "$BASE6/primary" "init"
git -C "$BASE6/primary" branch -M main
git -C "$BASE6/primary" push -q origin main
CHANGE_DIR6="openspec/changes/con-162-demo"

# --- 4.1: stage one declaration content, write DIFFERENT content to disk;
# the script must refuse and commit nothing. ---
BRANCH6A="$BASE6/branch-a"
git clone -q "$REMOTE6" "$BRANCH6A" 2>/dev/null
git -C "$BRANCH6A" checkout -q -b feature/con-162/CON-162-a origin/main
mkdir -p "$BRANCH6A/$CHANGE_DIR6"
cat > "$BRANCH6A/$CHANGE_DIR6/files-modified.md" <<'EOF'
- `own-file.txt` — feature work
EOF
echo "own work" > "$BRANCH6A/own-file.txt"
commit_all "$BRANCH6A" "executor commit (declaration + own file)"
# Executor keeps editing the declaration on disk AFTER committing it, without
# re-staging -- the exact HEL-732 shape.
cat > "$BRANCH6A/$CHANGE_DIR6/files-modified.md" <<'EOF'
- `own-file.txt` — feature work (corrected wording)
EOF

HEAD_BEFORE6A="$(git -C "$BRANCH6A" rev-parse HEAD)"
COUNT_BEFORE6A="$(git -C "$BRANCH6A" rev-list --count HEAD)"
OUT6A="$("$SCRIPT" "$BRANCH6A" origin main "CON-162 divergent declaration" "$CHANGE_DIR6" 2>&1)"
RC6A=$?
if [ "$RC6A" -ne 0 ]; then ok "4.1 divergent worktree declaration is refused"; else bad "4.1 divergent worktree declaration is refused" "exit=0 output=$OUT6A"; fi
if grep -qi "differs between the staged index and the worktree" <<<"$OUT6A"; then
  ok "4.1 refusal names the index/worktree divergence"
else
  bad "4.1 refusal names the index/worktree divergence" "output: $OUT6A"
fi
HEAD_AFTER6A="$(git -C "$BRANCH6A" rev-parse HEAD)"
COUNT_AFTER6A="$(git -C "$BRANCH6A" rev-list --count HEAD)"
if [ "$HEAD_AFTER6A" = "$HEAD_BEFORE6A" ] && [ "$COUNT_AFTER6A" = "$COUNT_BEFORE6A" ]; then
  ok "4.1 no squash commit created; HEAD unchanged"
else
  bad "4.1 no squash commit created; HEAD unchanged" "before=$HEAD_BEFORE6A/$COUNT_BEFORE6A after=$HEAD_AFTER6A/$COUNT_AFTER6A"
fi

# --- 4.2: the divergent on-disk declaration must not be able to authorise a
# staged file the STAGED declaration does not declare (the live-bypass
# shape from the probe at fc88cd0). ---
BRANCH6B="$BASE6/branch-b"
git clone -q "$REMOTE6" "$BRANCH6B" 2>/dev/null
git -C "$BRANCH6B" checkout -q -b feature/con-162/CON-162-b origin/main
mkdir -p "$BRANCH6B/$CHANGE_DIR6"
cat > "$BRANCH6B/$CHANGE_DIR6/files-modified.md" <<'EOF'
- `own-file.txt` — feature work
EOF
echo "own work" > "$BRANCH6B/own-file.txt"
commit_all "$BRANCH6B" "executor commit (declaration + own file)"
# Stage an UNDECLARED file (per the committed declaration).
echo "sneaky" > "$BRANCH6B/sneaky.txt"
git -C "$BRANCH6B" add sneaky.txt
# Then "correct" the declaration ON DISK ONLY to permit it, without staging
# that correction -- the committed blob still does not declare sneaky.txt.
cat > "$BRANCH6B/$CHANGE_DIR6/files-modified.md" <<'EOF'
- `own-file.txt` — feature work
- `sneaky.txt` — added later
EOF

HEAD_BEFORE6B="$(git -C "$BRANCH6B" rev-parse HEAD)"
OUT6B="$("$SCRIPT" "$BRANCH6B" origin main "CON-162 bypass attempt" "$CHANGE_DIR6" 2>&1)"
RC6B=$?
# Pin WHICH refusal fired, not merely that the script exited non-zero --
# a bare non-zero exit is also satisfied by an unrelated early failure (e.g.
# a broken merge-base computation), which would not actually exercise the
# divergence guard this scenario is named for.
if [ "$RC6B" -ne 0 ] && grep -qi "differs between the staged index and the worktree" <<<"$OUT6B"; then
  ok "4.2 divergent worktree declaration cannot authorise an undeclared staged file"
else
  bad "4.2 divergent worktree declaration cannot authorise an undeclared staged file" "exit=$RC6B (bypass succeeded, or wrong refusal fired) output=$OUT6B"
fi
HEAD_AFTER6B="$(git -C "$BRANCH6B" rev-parse HEAD)"
if [ "$HEAD_AFTER6B" = "$HEAD_BEFORE6B" ]; then
  ok "4.2 HEAD unchanged (sneaky.txt not committed)"
else
  bad "4.2 HEAD unchanged (sneaky.txt not committed)" "before=$HEAD_BEFORE6B after=$HEAD_AFTER6B"
fi

# --- 4.3 (D5, structural): the same divergence WITH
# --allow-empty-declaration passed still refuses. ---
BRANCH6C="$BASE6/branch-c"
git clone -q "$REMOTE6" "$BRANCH6C" 2>/dev/null
git -C "$BRANCH6C" checkout -q -b feature/con-162/CON-162-c origin/main
mkdir -p "$BRANCH6C/$CHANGE_DIR6"
cat > "$BRANCH6C/$CHANGE_DIR6/files-modified.md" <<'EOF'
- `own-file.txt` — feature work
EOF
echo "own work" > "$BRANCH6C/own-file.txt"
commit_all "$BRANCH6C" "executor commit (declaration + own file)"
cat > "$BRANCH6C/$CHANGE_DIR6/files-modified.md" <<'EOF'
- `own-file.txt` — feature work (corrected wording)
EOF
OUT6C="$("$SCRIPT" "$BRANCH6C" origin main "CON-162 divergence + flag" "$CHANGE_DIR6" --allow-empty-declaration 2>&1)"
RC6C=$?
# Pin the divergence refusal specifically -- see the 4.2 comment above for why
# a bare non-zero exit is not sufficient evidence that this refusal fired.
if [ "$RC6C" -ne 0 ] && grep -qi "differs between the staged index and the worktree" <<<"$OUT6C"; then
  ok "4.3 --allow-empty-declaration does not suppress the divergence refusal"
else
  bad "4.3 --allow-empty-declaration does not suppress the divergence refusal" "exit=$RC6C output=$OUT6C"
fi

# --- 4.3b (D5, CR3): declaration on disk but NOT in the index, with
# --allow-empty-declaration passed, still refuses and commits nothing. ---
BRANCH6D="$BASE6/branch-d"
git clone -q "$REMOTE6" "$BRANCH6D" 2>/dev/null
git -C "$BRANCH6D" checkout -q -b feature/con-162/CON-162-d origin/main
echo "own work" > "$BRANCH6D/own-file.txt"
commit_all "$BRANCH6D" "executor commit (own file only)"
mkdir -p "$BRANCH6D/$CHANGE_DIR6"
cat > "$BRANCH6D/$CHANGE_DIR6/files-modified.md" <<'EOF'
- `own-file.txt` — feature work
EOF
# Deliberately never `git add` the declaration: untracked at squash time.
HEAD_BEFORE6D="$(git -C "$BRANCH6D" rev-parse HEAD)"
OUT6D="$("$SCRIPT" "$BRANCH6D" origin main "CON-162 untracked declaration + flag" "$CHANGE_DIR6" --allow-empty-declaration 2>&1)"
RC6D=$?
# Pin the D4 not-in-index refusal specifically (its distinguishing text is the
# same "no staged blob in the index" diagnostic 4.4 asserts) -- see the 4.2
# comment above for why a bare non-zero exit is not sufficient evidence.
if [ "$RC6D" -ne 0 ] && grep -qi "no staged blob in the index" <<<"$OUT6D"; then
  ok "4.3b --allow-empty-declaration does not suppress the not-in-index refusal"
else
  bad "4.3b --allow-empty-declaration does not suppress the not-in-index refusal" "exit=$RC6D output=$OUT6D"
fi
HEAD_AFTER6D="$(git -C "$BRANCH6D" rev-parse HEAD)"
if [ "$HEAD_AFTER6D" = "$HEAD_BEFORE6D" ]; then
  ok "4.3b HEAD unchanged"
else
  bad "4.3b HEAD unchanged" "before=$HEAD_BEFORE6D after=$HEAD_AFTER6D"
fi

# --- 4.4: declaration on disk but not in the index refuses with its own
# diagnostic, and the remedy text (git add ...) is present. ---
BRANCH6E="$BASE6/branch-e"
git clone -q "$REMOTE6" "$BRANCH6E" 2>/dev/null
git -C "$BRANCH6E" checkout -q -b feature/con-162/CON-162-e origin/main
echo "own work" > "$BRANCH6E/own-file.txt"
commit_all "$BRANCH6E" "executor commit (own file only)"
mkdir -p "$BRANCH6E/$CHANGE_DIR6"
cat > "$BRANCH6E/$CHANGE_DIR6/files-modified.md" <<'EOF'
- `own-file.txt` — feature work
EOF
OUT6E="$("$SCRIPT" "$BRANCH6E" origin main "CON-162 untracked declaration" "$CHANGE_DIR6" 2>&1)"
RC6E=$?
if [ "$RC6E" -ne 0 ]; then ok "4.4 declaration on disk but not staged is refused"; else bad "4.4 declaration on disk but not staged is refused" "exit=0 output=$OUT6E"; fi
if grep -qF "git add ${CHANGE_DIR6}/files-modified.md" <<<"$OUT6E"; then
  ok "4.4 refusal states the self-service remedy (git add ...)"
else
  bad "4.4 refusal states the self-service remedy (git add ...)" "output: $OUT6E"
fi

# --- 4.4b (D4a / 3.2): declaration absent on disk with a staged blob
# present -- the blob must still be parsed and enforced, so an undeclared
# staged file is still refused (the structural check that D4a's exemption
# did not become a blanket amnesty). ---
BRANCH6F="$BASE6/branch-f"
git clone -q "$REMOTE6" "$BRANCH6F" 2>/dev/null
git -C "$BRANCH6F" checkout -q -b feature/con-162/CON-162-f origin/main
mkdir -p "$BRANCH6F/$CHANGE_DIR6"
cat > "$BRANCH6F/$CHANGE_DIR6/files-modified.md" <<'EOF'
- `own-file.txt` — feature work
EOF
echo "own work" > "$BRANCH6F/own-file.txt"
commit_all "$BRANCH6F" "executor commit (declaration + own file)"
# Remove the declaration from the worktree WITHOUT staging the deletion --
# the index still carries the committed blob.
rm "$BRANCH6F/$CHANGE_DIR6/files-modified.md"
# Stage an undeclared file: the enforced blob does not declare it.
echo "sneaky" > "$BRANCH6F/sneaky.txt"
git -C "$BRANCH6F" add sneaky.txt
OUT6F="$("$SCRIPT" "$BRANCH6F" origin main "CON-162 D4a enforcement" "$CHANGE_DIR6" 2>&1)"
RC6F=$?
if [ "$RC6F" -ne 0 ]; then
  ok "4.4b D4a still enforces the blob (undeclared staged file refused)"
else
  bad "4.4b D4a still enforces the blob (undeclared staged file refused)" "exit=0 output=$OUT6F"
fi
# Anchored to the "unexpected file" refusal reason, not merely to the
# filename appearing anywhere (the routine "Staged files:" listing above the
# refusal also contains sneaky.txt, so a bare grep for the filename would not
# actually pin that the blob was enforced as the refusal's cause).
if grep -qi "exceeds the run's declared touched-file set" <<<"$OUT6F" && grep -qF "sneaky.txt" <<<"$OUT6F"; then
  ok "4.4b refusal names the undeclared file as the cause"
else
  bad "4.4b refusal names the undeclared file as the cause" "output: $OUT6F"
fi

# --- 4.4c (CR1, round 2): staged blob present, NO worktree file, blob
# declares every staged path -- the script must COMMIT, proving the D7
# divergence detector was never reached on this path. ---
BRANCH6G="$BASE6/branch-g"
git clone -q "$REMOTE6" "$BRANCH6G" 2>/dev/null
git -C "$BRANCH6G" checkout -q -b feature/con-162/CON-162-g origin/main
mkdir -p "$BRANCH6G/$CHANGE_DIR6"
cat > "$BRANCH6G/$CHANGE_DIR6/files-modified.md" <<'EOF'
- `own-file.txt` — feature work
EOF
echo "own work" > "$BRANCH6G/own-file.txt"
commit_all "$BRANCH6G" "executor commit (declaration + own file)"
rm "$BRANCH6G/$CHANGE_DIR6/files-modified.md"
OUT6G="$("$SCRIPT" "$BRANCH6G" origin main "CON-162 D4a clean pass" "$CHANGE_DIR6" 2>&1)"
RC6G=$?
if [ "$RC6G" -eq 0 ]; then
  ok "4.4c D4a shape with a fully-declaring blob commits (divergence detector not reached)"
else
  bad "4.4c D4a shape with a fully-declaring blob commits (divergence detector not reached)" "exit=$RC6G output=$OUT6G"
fi

# --- 4.5 (regression): ordinary run, declaration identical in index and
# worktree, still commits normally. ---
BRANCH6H="$BASE6/branch-h"
git clone -q "$REMOTE6" "$BRANCH6H" 2>/dev/null
git -C "$BRANCH6H" checkout -q -b feature/con-162/CON-162-h origin/main
mkdir -p "$BRANCH6H/$CHANGE_DIR6"
cat > "$BRANCH6H/$CHANGE_DIR6/files-modified.md" <<'EOF'
- `own-file.txt` — feature work
EOF
echo "own work" > "$BRANCH6H/own-file.txt"
commit_all "$BRANCH6H" "executor commit (declaration + own file, consistent)"
OUT6H="$("$SCRIPT" "$BRANCH6H" origin main "CON-162 ordinary consistent run" "$CHANGE_DIR6" 2>&1)"
RC6H=$?
if [ "$RC6H" -eq 0 ]; then
  ok "4.5 ordinary consistent-declaration run still commits"
else
  bad "4.5 ordinary consistent-declaration run still commits" "exit=$RC6H output=$OUT6H"
fi

# ---------------------------------------------------------------------
# Scenario 7 (CON-164, tasks 2.1-2.6, 3.1-3.3): DRY_RUN=1 must run the full
# guard and report the same verdict without ever mutating the branch.
# ---------------------------------------------------------------------
echo "Scenario 7: DRY_RUN=1 consults the guard without committing"

BASE7="$(mktemp -d)"
REMOTE7="$BASE7/remote.git"

git init -q --bare "$REMOTE7"
git clone -q "$REMOTE7" "$BASE7/primary" 2>/dev/null
echo "root" > "$BASE7/primary/root.txt"
commit_all "$BASE7/primary" "init"
git -C "$BASE7/primary" branch -M main
git -C "$BASE7/primary" push -q origin main

CHANGE_DIR7="openspec/changes/con-164-dry-run-demo"

# --- 7a (task 2.1-2.3): passing fixture -- guard would pass. Prove
# DRY_RUN=1 exits 0, prints the dry-run marker, and mutates nothing. ---
BRANCH7A="$BASE7/branch-a"
git clone -q "$REMOTE7" "$BRANCH7A" 2>/dev/null
git -C "$BRANCH7A" checkout -q -b feature/con-164/CON-164-a origin/main
mkdir -p "$BRANCH7A/$CHANGE_DIR7"
cat > "$BRANCH7A/$CHANGE_DIR7/files-modified.md" <<'EOF'
- `own-file.txt` — feature work
EOF
echo "own work" > "$BRANCH7A/own-file.txt"
commit_all "$BRANCH7A" "executor commit (declaration + own file, consistent)"

HEAD_BEFORE7A="$(git -C "$BRANCH7A" rev-parse HEAD)"
TREE_BEFORE7A="$(git -C "$BRANCH7A" write-tree)"
STATUS_BEFORE7A="$(git -C "$BRANCH7A" status --porcelain)"
COUNT_BEFORE7A="$(git -C "$BRANCH7A" rev-list --count HEAD)"

OUT7A="$(DRY_RUN=1 "$SCRIPT" "$BRANCH7A" origin main "CON-164 dry run passing" "$CHANGE_DIR7" 2>&1)"
RC7A=$?

HEAD_AFTER7A="$(git -C "$BRANCH7A" rev-parse HEAD)"
TREE_AFTER7A="$(git -C "$BRANCH7A" write-tree)"
STATUS_AFTER7A="$(git -C "$BRANCH7A" status --porcelain)"
COUNT_AFTER7A="$(git -C "$BRANCH7A" rev-list --count HEAD)"

if [ "$RC7A" -eq 0 ]; then
  ok "2.3 DRY_RUN=1 on a passing fixture exits 0"
else
  bad "2.3 DRY_RUN=1 on a passing fixture exits 0" "exit=$RC7A output=$OUT7A"
fi
if [ "$HEAD_BEFORE7A" = "$HEAD_AFTER7A" ]; then
  ok "2.3 DRY_RUN=1 does not move HEAD"
else
  bad "2.3 DRY_RUN=1 does not move HEAD" "before=$HEAD_BEFORE7A after=$HEAD_AFTER7A"
fi
if [ "$TREE_BEFORE7A" = "$TREE_AFTER7A" ]; then
  ok "2.3 DRY_RUN=1 leaves the staged tree hash unchanged"
else
  bad "2.3 DRY_RUN=1 leaves the staged tree hash unchanged" "before=$TREE_BEFORE7A after=$TREE_AFTER7A"
fi
if [ "$STATUS_BEFORE7A" = "$STATUS_AFTER7A" ]; then
  ok "2.3 DRY_RUN=1 leaves git status --porcelain unchanged"
else
  bad "2.3 DRY_RUN=1 leaves git status --porcelain unchanged" "before=[$STATUS_BEFORE7A] after=[$STATUS_AFTER7A]"
fi
if [ "$COUNT_BEFORE7A" = "$COUNT_AFTER7A" ]; then
  ok "2.3 DRY_RUN=1 creates no squash commit (commit count unchanged)"
else
  bad "2.3 DRY_RUN=1 creates no squash commit (commit count unchanged)" "before=$COUNT_BEFORE7A after=$COUNT_AFTER7A"
fi
if grep -qF "READY dry run: guard passed, nothing committed (DRY_RUN=1)" <<<"$OUT7A"; then
  ok "2.3 DRY_RUN=1 output contains the dry-run marker"
else
  bad "2.3 DRY_RUN=1 output contains the dry-run marker" "output: $OUT7A"
fi
if grep -qF "squash commit created" <<<"$OUT7A"; then
  bad "2.3 DRY_RUN=1 output does not contain the wet 'squash commit created' wording" "output: $OUT7A"
else
  ok "2.3 DRY_RUN=1 output does not contain the wet 'squash commit created' wording"
fi

# --- 7b (task 2.4): refusal-path identity -- same fixture, run once with
# DRY_RUN=1 and once without; same exit code, same refusal diagnostic. Not
# cited as evidence dry-run mode exists (task 2.6): it passes vacuously
# against a script that ignores DRY_RUN entirely. 2.3 above is load-bearing.
# ---------------------------------------------------------------------
BRANCH7B_WET="$BASE7/branch-b-wet"
git clone -q "$REMOTE7" "$BRANCH7B_WET" 2>/dev/null
git -C "$BRANCH7B_WET" checkout -q -b feature/con-164/CON-164-b-wet origin/main
mkdir -p "$BRANCH7B_WET/$CHANGE_DIR7"
cat > "$BRANCH7B_WET/$CHANGE_DIR7/files-modified.md" <<'EOF'
- `declared-file.txt` — the only file this run declares
EOF
echo "declared" > "$BRANCH7B_WET/declared-file.txt"
echo "stray" > "$BRANCH7B_WET/stray-unrelated-file.txt"
commit_all "$BRANCH7B_WET" "executor commit (with an undeclared stray file)"
OUT7B_WET="$("$SCRIPT" "$BRANCH7B_WET" origin main "CON-164 refusal wet" "$CHANGE_DIR7" 2>&1)"
RC7B_WET=$?

BRANCH7B_DRY="$BASE7/branch-b-dry"
git clone -q "$REMOTE7" "$BRANCH7B_DRY" 2>/dev/null
git -C "$BRANCH7B_DRY" checkout -q -b feature/con-164/CON-164-b-dry origin/main
mkdir -p "$BRANCH7B_DRY/$CHANGE_DIR7"
cat > "$BRANCH7B_DRY/$CHANGE_DIR7/files-modified.md" <<'EOF'
- `declared-file.txt` — the only file this run declares
EOF
echo "declared" > "$BRANCH7B_DRY/declared-file.txt"
echo "stray" > "$BRANCH7B_DRY/stray-unrelated-file.txt"
commit_all "$BRANCH7B_DRY" "executor commit (with an undeclared stray file)"
OUT7B_DRY="$(DRY_RUN=1 "$SCRIPT" "$BRANCH7B_DRY" origin main "CON-164 refusal dry" "$CHANGE_DIR7" 2>&1)"
RC7B_DRY=$?

if [ "$RC7B_WET" -eq "$RC7B_DRY" ] && [ "$RC7B_DRY" -ne 0 ]; then
  ok "2.4 DRY_RUN=1 refusal exit code matches the wet refusal exit code"
else
  bad "2.4 DRY_RUN=1 refusal exit code matches the wet refusal exit code" "wet=$RC7B_WET dry=$RC7B_DRY"
fi
if [ "$OUT7B_WET" = "$OUT7B_DRY" ]; then
  ok "2.4 DRY_RUN=1 refusal diagnostic is byte-identical to the wet refusal diagnostic"
else
  bad "2.4 DRY_RUN=1 refusal diagnostic is byte-identical to the wet refusal diagnostic" "wet=[$OUT7B_WET] dry=[$OUT7B_DRY]"
fi

# --- 7c (task 2.5): exact-match semantics -- DRY_RUN=true must take the wet
# path and commit, proving no looser truthiness test was adopted. Uses its
# own fresh fixture so this commit does not make 7a's assertions
# order-dependent. ---
BRANCH7C="$BASE7/branch-c"
git clone -q "$REMOTE7" "$BRANCH7C" 2>/dev/null
git -C "$BRANCH7C" checkout -q -b feature/con-164/CON-164-c origin/main
mkdir -p "$BRANCH7C/$CHANGE_DIR7"
cat > "$BRANCH7C/$CHANGE_DIR7/files-modified.md" <<'EOF'
- `own-file-c.txt` — feature work
EOF
echo "own work" > "$BRANCH7C/own-file-c.txt"
commit_all "$BRANCH7C" "executor commit (declaration + own file, consistent)"

HEAD_BEFORE7C="$(git -C "$BRANCH7C" rev-parse HEAD)"
OUT7C="$(DRY_RUN=true "$SCRIPT" "$BRANCH7C" origin main "CON-164 truthy DRY_RUN" "$CHANGE_DIR7" 2>&1)"
RC7C=$?
HEAD_AFTER7C="$(git -C "$BRANCH7C" rev-parse HEAD)"

if [ "$RC7C" -eq 0 ] && [ "$HEAD_BEFORE7C" != "$HEAD_AFTER7C" ]; then
  ok "2.5 DRY_RUN=true (not exact-match '1') takes the wet path and commits"
else
  bad "2.5 DRY_RUN=true (not exact-match '1') takes the wet path and commits" "exit=$RC7C before=$HEAD_BEFORE7C after=$HEAD_AFTER7C output=$OUT7C"
fi
if grep -qF "squash commit created" <<<"$OUT7C"; then
  ok "2.5 DRY_RUN=true output is the wet success message"
else
  bad "2.5 DRY_RUN=true output is the wet success message" "output: $OUT7C"
fi

# --- 7d (tasks 3.1-3.2, D4a): failability proof -- mutate the real script to
# delete the dry-run early return, re-run the 2.3 passing fixture with
# DRY_RUN=1, and assert HEAD moved. Assert the mutation actually changed the
# file (task 3.1a) before trusting the result. Reuses the file's existing
# snapshot-and-trap machinery (PRISTINE_SCRIPT / restore_script / trap). ---
BRANCH7D="$BASE7/branch-d"
git clone -q "$REMOTE7" "$BRANCH7D" 2>/dev/null
git -C "$BRANCH7D" checkout -q -b feature/con-164/CON-164-d origin/main
mkdir -p "$BRANCH7D/$CHANGE_DIR7"
cat > "$BRANCH7D/$CHANGE_DIR7/files-modified.md" <<'EOF'
- `own-file-d.txt` — feature work
EOF
echo "own work" > "$BRANCH7D/own-file-d.txt"
commit_all "$BRANCH7D" "executor commit (declaration + own file, consistent)"

cp "$SCRIPT" "$SCRIPT.bak3.$$"
BEFORE_MUTATE_HASH="$(sha256sum "$SCRIPT" | cut -d' ' -f1)"
# Delete the dry-run early-return block: the marker line, its exit 0, and the
# guarding `if` block. Anchored on the marker string per task 3.1a.
python3 - "$SCRIPT" <<'PYEOF'
import sys
path = sys.argv[1]
with open(path) as f:
    lines = f.readlines()
marker_idx = None
for i, line in enumerate(lines):
    if "READY dry run:" in line:
        marker_idx = i
        break
assert marker_idx is not None, "dry-run marker line not found"
# The block is: if [ "$DRY_RUN_MODE" = "1" ]; then / echo marker / exit 0 / fi
start = marker_idx - 1
assert lines[start].strip().startswith("if"), lines[start]
end = marker_idx + 2
assert lines[end].strip() == "fi", lines[end]
del lines[start:end + 1]
with open(path, "w") as f:
    f.writelines(lines)
PYEOF
chmod +x "$SCRIPT"
AFTER_MUTATE_HASH="$(sha256sum "$SCRIPT" | cut -d' ' -f1)"

if [ "$BEFORE_MUTATE_HASH" != "$AFTER_MUTATE_HASH" ]; then
  ok "3.1a mutation actually changed the script file (hash before != after)"
else
  bad "3.1a mutation actually changed the script file (hash before != after)" "hash unchanged: $BEFORE_MUTATE_HASH"
fi

HEAD_BEFORE7D="$(git -C "$BRANCH7D" rev-parse HEAD)"
OUT7D_MUTATED="$(DRY_RUN=1 "$SCRIPT" "$BRANCH7D" origin main "CON-164 mutated should still commit" "$CHANGE_DIR7" 2>&1)"
RC7D_MUTATED=$?
HEAD_AFTER7D_MUTATED="$(git -C "$BRANCH7D" rev-parse HEAD)"

if [ "$RC7D_MUTATED" -eq 0 ] && [ "$HEAD_BEFORE7D" != "$HEAD_AFTER7D_MUTATED" ]; then
  ok "3.1 mutation-guarded no-mutation proof is failable: deleting the dry-run early return makes DRY_RUN=1 commit anyway (HEAD moved: before=$HEAD_BEFORE7D after=$HEAD_AFTER7D_MUTATED)"
else
  bad "3.1 mutation-guarded no-mutation proof is failable: deleting the dry-run early return makes DRY_RUN=1 commit anyway" "expected exit 0 with HEAD moved; got exit=$RC7D_MUTATED before=$HEAD_BEFORE7D after=$HEAD_AFTER7D_MUTATED output=$OUT7D_MUTATED"
fi

# Restore, then prove the restored real script does NOT move HEAD on the
# same fixture (task 3.2/3.3 transcript: mutated-moved vs restored-unchanged).
mv "$SCRIPT.bak3.$$" "$SCRIPT"
chmod +x "$SCRIPT"

BRANCH7D2="$BASE7/branch-d2"
git clone -q "$REMOTE7" "$BRANCH7D2" 2>/dev/null
git -C "$BRANCH7D2" checkout -q -b feature/con-164/CON-164-d2 origin/main
mkdir -p "$BRANCH7D2/$CHANGE_DIR7"
cat > "$BRANCH7D2/$CHANGE_DIR7/files-modified.md" <<'EOF'
- `own-file-d2.txt` — feature work
EOF
echo "own work" > "$BRANCH7D2/own-file-d2.txt"
commit_all "$BRANCH7D2" "executor commit (declaration + own file, consistent)"

HEAD_BEFORE7D2="$(git -C "$BRANCH7D2" rev-parse HEAD)"
OUT7D_RESTORED="$(DRY_RUN=1 "$SCRIPT" "$BRANCH7D2" origin main "CON-164 restored should not commit" "$CHANGE_DIR7" 2>&1)"
RC7D_RESTORED=$?
HEAD_AFTER7D2="$(git -C "$BRANCH7D2" rev-parse HEAD)"

if [ "$RC7D_RESTORED" -eq 0 ] && [ "$HEAD_BEFORE7D2" = "$HEAD_AFTER7D2" ]; then
  ok "3.2 restored real script leaves HEAD unchanged under DRY_RUN=1 after trap-restore"
else
  bad "3.2 restored real script leaves HEAD unchanged under DRY_RUN=1 after trap-restore" "exit=$RC7D_RESTORED before=$HEAD_BEFORE7D2 after=$HEAD_AFTER7D2 output=$OUT7D_RESTORED"
fi

# Task 3.3: the mutation transcript is committed, static evidence in the
# change directory (openspec/changes/squash-branch-dry-run-mode/mutation-
# transcript.txt) -- it is NOT regenerated on every ordinary test run. This
# suite is permanent; the change directory is not (it disappears once the
# change is archived), so writing into it unconditionally would dirty a
# tracked file on every `npm test` and, post-archive, would target a
# directory that no longer exists. Always compute the transcript to a
# throwaway temp file; only copy it into the change directory when a caller
# explicitly opts in via CON164_RECORD_TRANSCRIPT=1 (to deliberately
# regenerate the committed evidence), and even then, report -- rather than
# silently swallow via a failed redirect -- the case where the change
# directory is gone.
CON164_TRANSCRIPT_TMP="$(mktemp)"
{
  echo "CON-164 dry-run mutation-failability transcript"
  echo "================================================="
  echo
  echo "Mutated run (dry-run early return deleted from squash-branch.sh):"
  echo "  HEAD before: $HEAD_BEFORE7D"
  echo "  HEAD after:  $HEAD_AFTER7D_MUTATED"
  echo "  exit code:   $RC7D_MUTATED"
  echo "  HEAD moved:  $([ "$HEAD_BEFORE7D" != "$HEAD_AFTER7D_MUTATED" ] && echo yes || echo no)"
  echo
  echo "  --- output ---"
  echo "$OUT7D_MUTATED"
  echo "  --------------"
  echo
  echo "Restored run (pristine squash-branch.sh, same DRY_RUN=1 invocation shape):"
  echo "  HEAD before: $HEAD_BEFORE7D2"
  echo "  HEAD after:  $HEAD_AFTER7D2"
  echo "  exit code:   $RC7D_RESTORED"
  echo "  HEAD moved:  $([ "$HEAD_BEFORE7D2" != "$HEAD_AFTER7D2" ] && echo yes || echo no)"
  echo
  echo "  --- output ---"
  echo "$OUT7D_RESTORED"
  echo "  --------------"
} > "$CON164_TRANSCRIPT_TMP"

if [ "${CON164_RECORD_TRANSCRIPT:-0}" = "1" ]; then
  CON164_TRANSCRIPT_DEST="$ROOT/openspec/changes/squash-branch-dry-run-mode/mutation-transcript.txt"
  if [ -d "$(dirname "$CON164_TRANSCRIPT_DEST")" ]; then
    cp "$CON164_TRANSCRIPT_TMP" "$CON164_TRANSCRIPT_DEST"
    echo "  (CON164_RECORD_TRANSCRIPT=1: mutation transcript written to $CON164_TRANSCRIPT_DEST)"
  else
    echo "  INFO CON164_RECORD_TRANSCRIPT=1 set but $(dirname "$CON164_TRANSCRIPT_DEST") no longer exists (change likely archived) -- transcript left only at $CON164_TRANSCRIPT_TMP"
  fi
fi
rm -f "$CON164_TRANSCRIPT_TMP"

# ---------------------------------------------------------------------
# Scenario 8 (CON-170, tasks 3.1-3.3): a pre-commit hook rejection after the
# guard passes must restore the branch, not strand it at the merge-base.
# Also proves hooks still run (D1/D5's double-duty fixture).
# ---------------------------------------------------------------------
echo "Scenario 8: commit failure after a passing guard restores the branch"

make_hook_rejecting_fixture() {
  # $1 = dest dir for the fixture repo (already created), $2 = change dir,
  # $3 = path (OUTSIDE the repo working tree) the hook marks to prove it
  # ran. Installs a rejecting pre-commit hook and a declared, guard-passing
  # commit. The marker lives outside the working tree so writing it never
  # perturbs `git status --porcelain` inside the fixture -- the hook's own
  # untracked-file side effect must not be conflated with the script's.
  local branch_dir="$1" change_dir="$2" marker_path="$3"
  mkdir -p "$branch_dir/$change_dir"
  cat > "$branch_dir/$change_dir/files-modified.md" <<EOF
- \`own-file.txt\` — feature work
EOF
  echo "own work" > "$branch_dir/own-file.txt"
  commit_all "$branch_dir" "executor commit (declaration + own file, consistent)"
  mkdir -p "$branch_dir/.git/hooks"
  # The script's `git commit` invocation redirects the child's stdout/stderr
  # to /dev/null, so proving the hook ran (D1/D5's second job for this
  # fixture) is asserted via a marker FILE the hook writes, not via captured
  # output.
  cat > "$branch_dir/.git/hooks/pre-commit" <<EOF
#!/bin/sh
touch "${marker_path}"
echo "pre-commit: rejecting on purpose (CON-170 fixture)" >&2
exit 1
EOF
  chmod +x "$branch_dir/.git/hooks/pre-commit"
}

BASE8="$(mktemp -d)"
REMOTE8="$BASE8/remote.git"
git init -q --bare "$REMOTE8"
git clone -q "$REMOTE8" "$BASE8/primary" 2>/dev/null
echo "root" > "$BASE8/primary/root.txt"
commit_all "$BASE8/primary" "init"
git -C "$BASE8/primary" branch -M main
git -C "$BASE8/primary" push -q origin main

CHANGE_DIR8="openspec/changes/con-170-restore-demo"
BRANCH8="$BASE8/branch-a"
git clone -q "$REMOTE8" "$BRANCH8" 2>/dev/null
git -C "$BRANCH8" checkout -q -b feature/con-170/CON-170-a origin/main
HOOK_MARKER8="$BASE8/.hook-ran-marker"
make_hook_rejecting_fixture "$BRANCH8" "$CHANGE_DIR8" "$HOOK_MARKER8"

HEAD_BEFORE8="$(git -C "$BRANCH8" rev-parse HEAD)"
TREE_BEFORE8="$(git -C "$BRANCH8" write-tree)"
STATUS_BEFORE8="$(git -C "$BRANCH8" status --porcelain)"
COUNT_BEFORE8="$(git -C "$BRANCH8" rev-list --count HEAD)"

OUT8="$("$SCRIPT" "$BRANCH8" origin main "CON-170 commit should fail" "$CHANGE_DIR8" 2>&1)"
RC8=$?

HEAD_AFTER8="$(git -C "$BRANCH8" rev-parse HEAD)"
TREE_AFTER8="$(git -C "$BRANCH8" write-tree)"
STATUS_AFTER8="$(git -C "$BRANCH8" status --porcelain)"
COUNT_AFTER8="$(git -C "$BRANCH8" rev-list --count HEAD)"

if [ "$RC8" -ne 0 ]; then ok "3.2 hook-rejected commit exits non-zero"; else bad "3.2 hook-rejected commit exits non-zero" "exit=$RC8 output=$OUT8"; fi
if [ "$HEAD_BEFORE8" = "$HEAD_AFTER8" ]; then
  ok "3.2 hook-rejected commit leaves HEAD unchanged (before=$HEAD_BEFORE8)"
else
  bad "3.2 hook-rejected commit leaves HEAD unchanged" "before=$HEAD_BEFORE8 after=$HEAD_AFTER8"
fi
if [ "$TREE_BEFORE8" = "$TREE_AFTER8" ]; then
  ok "3.2 hook-rejected commit leaves the staged tree hash unchanged"
else
  bad "3.2 hook-rejected commit leaves the staged tree hash unchanged" "before=$TREE_BEFORE8 after=$TREE_AFTER8"
fi
if [ "$STATUS_BEFORE8" = "$STATUS_AFTER8" ]; then
  ok "3.2 hook-rejected commit leaves git status --porcelain unchanged"
else
  bad "3.2 hook-rejected commit leaves git status --porcelain unchanged" "before=[$STATUS_BEFORE8] after=[$STATUS_AFTER8]"
fi
if [ "$COUNT_BEFORE8" = "$COUNT_AFTER8" ]; then
  ok "3.2 hook-rejected commit creates no new commit on the branch"
else
  bad "3.2 hook-rejected commit creates no new commit on the branch" "before=$COUNT_BEFORE8 after=$COUNT_AFTER8"
fi
if grep -qF "FAIL git commit failed after guard passed" <<<"$OUT8"; then
  ok "3.2 output names the commit failure"
else
  bad "3.2 output names the commit failure" "output: $OUT8"
fi
if grep -qF "Branch restored to pre-squash HEAD" <<<"$OUT8"; then
  ok "3.2 output names the restoration"
else
  bad "3.2 output names the restoration" "output: $OUT8"
fi
if [ -f "$HOOK_MARKER8" ]; then
  ok "3.1/D5 the fixture's pre-commit hook actually ran (proves hooks still fire, D1's argument)"
else
  bad "3.1/D5 the fixture's pre-commit hook actually ran" "marker file not found at $HOOK_MARKER8"
fi

# --- 3.3: failability -- mutate the real script to delete the explicit
# restore call, re-run the same fixture shape, assert HEAD IS the
# merge-base (the exact stranding this change fixes), then restore. ---
BRANCH8M="$BASE8/branch-mutation"
git clone -q "$REMOTE8" "$BRANCH8M" 2>/dev/null
git -C "$BRANCH8M" checkout -q -b feature/con-170/CON-170-mutation origin/main
make_hook_rejecting_fixture "$BRANCH8M" "$CHANGE_DIR8" "$BASE8/.hook-ran-marker-mutation"
MERGE_BASE8M="$(git -C "$BRANCH8M" merge-base HEAD origin/main)"

cp "$SCRIPT" "$SCRIPT.bak.$$"
python3 - "$SCRIPT" <<'PYEOF'
import sys
path = sys.argv[1]
with open(path) as f:
    text = f.read()
needle = (
    '  echo "FAIL git commit failed after guard passed" >&2\n'
    '  if restore_pre_squash_head; then\n'
    '    echo "Branch restored to pre-squash HEAD ${PRE_SQUASH_HEAD}." >&2\n'
    '  fi\n'
    '  exit 1\n'
)
replacement = (
    '  echo "FAIL git commit failed after guard passed" >&2\n'
    '  exit 1\n'
)
assert needle in text, "restore call not found -- fixture is stale against the real script"
text = text.replace(needle, replacement, 1)
# Also disarm the EXIT trap so the abnormal-termination mechanism (D2's
# second arming path) does not mask this mutation and produce a false pass.
text = text.replace("trap 'restore_pre_squash_head' EXIT\n", "", 1)
with open(path, "w") as f:
    f.write(text)
PYEOF
chmod +x "$SCRIPT"

OUT8M="$("$SCRIPT" "$BRANCH8M" origin main "CON-170 commit should fail (mutated)" "$CHANGE_DIR8" 2>&1)"
RC8M=$?
HEAD_AFTER8M="$(git -C "$BRANCH8M" rev-parse HEAD)"

mv "$SCRIPT.bak.$$" "$SCRIPT"
chmod +x "$SCRIPT"

if [ "$RC8M" -ne 0 ] && [ "$HEAD_AFTER8M" = "$MERGE_BASE8M" ]; then
  ok "3.3 restore is mutation-failable: deleting it reproduces the exact stranding at merge-base ($MERGE_BASE8M)"
else
  bad "3.3 restore is mutation-failable" "expected HEAD == merge-base ($MERGE_BASE8M) with non-zero exit; got exit=$RC8M head=$HEAD_AFTER8M output=$OUT8M"
fi

# ---------------------------------------------------------------------
# Scenario 9 (CON-170 D4 / CON-164 D6, task 3.4): empty prospective staged
# set -- guard passes, nothing staged, commit fails ("nothing to commit"),
# branch restored, no empty commit created.
#
# evaluation-4.md / skeptic-final-1.md CR1: an earlier version of this
# fixture had NO commits beyond origin/main, so merge-base == HEAD and the
# forward reset was a no-op -- HEAD could never move, so "branch restored
# (HEAD unchanged)" passed whether or not any restore existed (confirmed by
# the skeptic's full-revert probe: 8 assertions went red, Scenario 9's three
# stayed green). The fixture now genuinely diverges from the merge-base --
# two commits, the second of which `git rm`s everything the first added --
# so the tree is back to matching the merge-base (prospective staged set is
# still empty) while HEAD itself is two commits ahead. The forward reset is
# therefore a REAL, non-trivial ref movement, and the restore is load-bearing.
# ---------------------------------------------------------------------
echo "Scenario 9: empty staged set after guard passes restores the branch"

BASE9="$(mktemp -d)"
REMOTE9="$BASE9/remote.git"
git init -q --bare "$REMOTE9"
git clone -q "$REMOTE9" "$BASE9/primary" 2>/dev/null
echo "root" > "$BASE9/primary/root.txt"
commit_all "$BASE9/primary" "init"
git -C "$BASE9/primary" branch -M main
git -C "$BASE9/primary" push -q origin main

CHANGE_DIR9="openspec/changes/con-170-empty-demo"
BRANCH9="$BASE9/branch-a"
git clone -q "$REMOTE9" "$BRANCH9" 2>/dev/null
git -C "$BRANCH9" checkout -q -b feature/con-170/CON-170-empty origin/main
mkdir -p "$BRANCH9/$CHANGE_DIR9"
cat > "$BRANCH9/$CHANGE_DIR9/files-modified.md" <<'EOF'
- `own-file.txt` — feature work
EOF
echo "own work" > "$BRANCH9/own-file.txt"
commit_all "$BRANCH9" "executor commit (declared file added)"
git -C "$BRANCH9" rm -q "own-file.txt" "$CHANGE_DIR9/files-modified.md"
commit_all "$BRANCH9" "executor commit (same files removed -- tree back to merge-base, HEAD is not)"

MERGE_BASE9="$(git -C "$BRANCH9" merge-base HEAD origin/main)"
HEAD_BEFORE9="$(git -C "$BRANCH9" rev-parse HEAD)"
COUNT_BEFORE9="$(git -C "$BRANCH9" rev-list --count HEAD)"

# Sanity-check the fixture's own premise before trusting any assertion built
# on it: HEAD must genuinely differ from the merge-base, or the forward
# reset is a no-op and every "HEAD unchanged" assertion below is vacuous
# (exactly the defect this fixture is being rewritten to fix).
if [ "$HEAD_BEFORE9" != "$MERGE_BASE9" ]; then
  ok "3.4 fixture premise: HEAD genuinely differs from the merge-base (head=$HEAD_BEFORE9 merge-base=$MERGE_BASE9)"
else
  bad "3.4 fixture premise: HEAD genuinely differs from the merge-base" "head and merge-base are identical ($HEAD_BEFORE9) -- the forward reset would be a no-op and the assertions below would be vacuous"
fi

OUT9="$("$SCRIPT" "$BRANCH9" origin main "CON-170 empty staged set" "$CHANGE_DIR9" 2>&1)"
RC9=$?

HEAD_AFTER9="$(git -C "$BRANCH9" rev-parse HEAD)"
COUNT_AFTER9="$(git -C "$BRANCH9" rev-list --count HEAD)"

if [ "$RC9" -ne 0 ]; then ok "3.4 empty staged set commit failure exits non-zero"; else bad "3.4 empty staged set commit failure exits non-zero" "exit=$RC9 output=$OUT9"; fi
if [ "$HEAD_BEFORE9" = "$HEAD_AFTER9" ]; then
  ok "3.4 empty staged set: branch restored (HEAD unchanged, and genuinely could have moved: merge-base=$MERGE_BASE9)"
else
  bad "3.4 empty staged set: branch restored (HEAD unchanged)" "before=$HEAD_BEFORE9 after=$HEAD_AFTER9"
fi
if [ "$COUNT_BEFORE9" = "$COUNT_AFTER9" ]; then
  ok "3.4 empty staged set: no empty commit created"
else
  bad "3.4 empty staged set: no empty commit created" "before=$COUNT_BEFORE9 after=$COUNT_AFTER9"
fi

# --- Failability arm (skeptic-final-1.md CR1: "add a mutation arm ... or
# state which existing arm covers it" -- add one, matching 3.3/3.8's shape,
# since the empty-staged-set path is otherwise the only D2/D2a-covered
# no-strand assertion with no dedicated red). Reuse the same restore-deletion
# mutation as Scenario 8's 3.3 arm (same code path is exercised), against
# THIS fixture's genuinely-divergent branch. ---
BRANCH9M="$BASE9/branch-mutation"
git clone -q "$REMOTE9" "$BRANCH9M" 2>/dev/null
git -C "$BRANCH9M" checkout -q -b feature/con-170/CON-170-empty-mutation origin/main
mkdir -p "$BRANCH9M/$CHANGE_DIR9"
cat > "$BRANCH9M/$CHANGE_DIR9/files-modified.md" <<'EOF'
- `own-file.txt` — feature work
EOF
echo "own work" > "$BRANCH9M/own-file.txt"
commit_all "$BRANCH9M" "executor commit (declared file added)"
git -C "$BRANCH9M" rm -q "own-file.txt" "$CHANGE_DIR9/files-modified.md"
commit_all "$BRANCH9M" "executor commit (same files removed -- tree back to merge-base, HEAD is not)"
MERGE_BASE9M="$(git -C "$BRANCH9M" merge-base HEAD origin/main)"

cp "$SCRIPT" "$SCRIPT.bak.$$"
python3 - "$SCRIPT" <<'PYEOF'
import sys
path = sys.argv[1]
with open(path) as f:
    text = f.read()
needle = (
    '  echo "FAIL git commit failed after guard passed" >&2\n'
    '  if restore_pre_squash_head; then\n'
    '    echo "Branch restored to pre-squash HEAD ${PRE_SQUASH_HEAD}." >&2\n'
    '  fi\n'
    '  exit 1\n'
)
replacement = (
    '  echo "FAIL git commit failed after guard passed" >&2\n'
    '  exit 1\n'
)
assert needle in text, "restore call not found -- fixture is stale against the real script"
text = text.replace(needle, replacement, 1)
text = text.replace("trap 'restore_pre_squash_head' EXIT\n", "", 1)
with open(path, "w") as f:
    f.write(text)
PYEOF
MUTATED_HASH9="$(shasum -a 256 "$SCRIPT" 2>/dev/null | cut -d' ' -f1)"
PRISTINE_HASH9="$(shasum -a 256 "$SCRIPT.bak.$$" 2>/dev/null | cut -d' ' -f1)"
if [ -n "$MUTATED_HASH9" ] && [ "$MUTATED_HASH9" != "$PRISTINE_HASH9" ]; then
  ok "3.4 mutation actually changed the script file (hash before != after)"
else
  bad "3.4 mutation actually changed the script file (hash before != after)" "mutation did not take effect -- needle likely stale (skeptic-final-1.md non-blocking note)"
fi
chmod +x "$SCRIPT"

OUT9M="$("$SCRIPT" "$BRANCH9M" origin main "CON-170 empty staged set (mutated)" "$CHANGE_DIR9" 2>&1)"
RC9M=$?
HEAD_AFTER9M="$(git -C "$BRANCH9M" rev-parse HEAD)"

mv "$SCRIPT.bak.$$" "$SCRIPT"
chmod +x "$SCRIPT"

if [ "$RC9M" -ne 0 ] && [ "$HEAD_AFTER9M" = "$MERGE_BASE9M" ]; then
  ok "3.4 restore is mutation-failable on the empty-staged-set input: deleting it reproduces the exact stranding at merge-base ($MERGE_BASE9M)"
else
  bad "3.4 restore is mutation-failable on the empty-staged-set input" "expected HEAD == merge-base ($MERGE_BASE9M) with non-zero exit; got exit=$RC9M head=$HEAD_AFTER9M output=$OUT9M"
fi

# ---------------------------------------------------------------------
# Scenario 10 (task 3.5): success path is unaffected -- the squash commit is
# created and no restore/trap fires, guarding against a spurious misfire.
# ---------------------------------------------------------------------
echo "Scenario 10: successful squash is unaffected by the new restore machinery"

BASE10="$(mktemp -d)"
REMOTE10="$BASE10/remote.git"
git init -q --bare "$REMOTE10"
git clone -q "$REMOTE10" "$BASE10/primary" 2>/dev/null
echo "root" > "$BASE10/primary/root.txt"
commit_all "$BASE10/primary" "init"
git -C "$BASE10/primary" branch -M main
git -C "$BASE10/primary" push -q origin main

CHANGE_DIR10="openspec/changes/con-170-success-demo"
BRANCH10="$BASE10/branch-a"
git clone -q "$REMOTE10" "$BRANCH10" 2>/dev/null
git -C "$BRANCH10" checkout -q -b feature/con-170/CON-170-success origin/main
mkdir -p "$BRANCH10/$CHANGE_DIR10"
cat > "$BRANCH10/$CHANGE_DIR10/files-modified.md" <<'EOF'
- `own-file.txt` — feature work
EOF
echo "own work" > "$BRANCH10/own-file.txt"
commit_all "$BRANCH10" "executor commit (clean, no hook)"

HEAD_BEFORE10="$(git -C "$BRANCH10" rev-parse HEAD)"
OUT10="$("$SCRIPT" "$BRANCH10" origin main "CON-170 clean squash" "$CHANGE_DIR10" 2>&1)"
RC10=$?
HEAD_AFTER10="$(git -C "$BRANCH10" rev-parse HEAD)"

if [ "$RC10" -eq 0 ]; then ok "3.5 successful squash exits 0"; else bad "3.5 successful squash exits 0" "exit=$RC10 output=$OUT10"; fi
if [ "$HEAD_BEFORE10" != "$HEAD_AFTER10" ]; then
  ok "3.5 successful squash moves HEAD to the new squash commit"
else
  bad "3.5 successful squash moves HEAD to the new squash commit" "head unchanged: $HEAD_AFTER10"
fi
if grep -qF "squash commit created" <<<"$OUT10"; then
  ok "3.5 successful squash prints the READY confirmation"
else
  bad "3.5 successful squash prints the READY confirmation" "output: $OUT10"
fi
if grep -qF "Branch restored" <<<"$OUT10"; then
  bad "3.5 successful squash does not print a restore message (trap/explicit restore misfired)" "output: $OUT10"
else
  ok "3.5 successful squash does not print a restore message (no misfire)"
fi

# ---------------------------------------------------------------------
# Scenario 11 (task 3.6): DRY_RUN=1 still mutates nothing on a fixture whose
# wet run would fail at the commit (hook rejection).
# ---------------------------------------------------------------------
echo "Scenario 11: DRY_RUN=1 still mutates nothing on a fixture that would fail wet"

BASE11="$(mktemp -d)"
REMOTE11="$BASE11/remote.git"
git init -q --bare "$REMOTE11"
git clone -q "$REMOTE11" "$BASE11/primary" 2>/dev/null
echo "root" > "$BASE11/primary/root.txt"
commit_all "$BASE11/primary" "init"
git -C "$BASE11/primary" branch -M main
git -C "$BASE11/primary" push -q origin main

CHANGE_DIR11="openspec/changes/con-170-dry-run-fail-demo"
BRANCH11="$BASE11/branch-a"
git clone -q "$REMOTE11" "$BRANCH11" 2>/dev/null
git -C "$BRANCH11" checkout -q -b feature/con-170/CON-170-dry origin/main
make_hook_rejecting_fixture "$BRANCH11" "$CHANGE_DIR11" "$BASE11/.hook-ran-marker"

HEAD_BEFORE11="$(git -C "$BRANCH11" rev-parse HEAD)"
STATUS_BEFORE11="$(git -C "$BRANCH11" status --porcelain)"
OUT11="$(DRY_RUN=1 "$SCRIPT" "$BRANCH11" origin main "CON-170 dry run over a would-fail commit" "$CHANGE_DIR11" 2>&1)"
RC11=$?
HEAD_AFTER11="$(git -C "$BRANCH11" rev-parse HEAD)"
STATUS_AFTER11="$(git -C "$BRANCH11" status --porcelain)"

if [ "$RC11" -eq 0 ]; then ok "3.6 DRY_RUN=1 exits 0 even though the wet commit would fail"; else bad "3.6 DRY_RUN=1 exits 0 even though the wet commit would fail" "exit=$RC11 output=$OUT11"; fi
if [ "$HEAD_BEFORE11" = "$HEAD_AFTER11" ]; then
  ok "3.6 DRY_RUN=1 leaves HEAD unchanged"
else
  bad "3.6 DRY_RUN=1 leaves HEAD unchanged" "before=$HEAD_BEFORE11 after=$HEAD_AFTER11"
fi
if [ "$STATUS_BEFORE11" = "$STATUS_AFTER11" ]; then
  ok "3.6 DRY_RUN=1 leaves the index/worktree unchanged"
else
  bad "3.6 DRY_RUN=1 leaves the index/worktree unchanged" "before=[$STATUS_BEFORE11] after=[$STATUS_AFTER11]"
fi
if grep -qF "READY dry run: guard passed, nothing committed (DRY_RUN=1)" <<<"$OUT11"; then
  ok "3.6 DRY_RUN=1 output contains the dry-run marker"
else
  bad "3.6 DRY_RUN=1 output contains the dry-run marker" "output: $OUT11"
fi

# ---------------------------------------------------------------------
# Scenario 12 (task 3.7): the EXIT trap must be exercised actually firing --
# kill the script with SIGTERM while it is parked inside a slow pre-commit
# hook (after the forward reset, before the commit returns), and assert HEAD
# is restored to the pre-run commit rather than left at the merge-base.
# ---------------------------------------------------------------------
echo "Scenario 12: EXIT trap restores HEAD when the step is killed mid-commit"

make_slow_hook_fixture() {
  # $1 = dest dir, $2 = change dir, $3 = sleep seconds, $4 = marker file path
  # (OUTSIDE the repo working tree, same shape as Scenario 8's
  # make_hook_rejecting_fixture). The hook writes its own PID and the
  # sleep child's PID to sibling files, then touches the marker as its
  # last setup action before sleeping -- so once the marker exists, both
  # PID files are already populated and safe to read. The hook exits
  # non-zero after sleeping, so an orphaned late completion (round-2
  # skeptic note) can never accidentally commit and move HEAD on its own.
  #
  # evaluation-2.md CR1: an earlier version of this fixture embedded a
  # sentinel as a trailing shell `#` comment on the `sleep` line
  # (`sleep 20 # sentinel:...`). That comment is consumed by the hook's OWN
  # shell before `exec`-ing anything; neither the hook shell's argv
  # (`/bin/sh .git/hooks/pre-commit`, a RELATIVE path -- confirmed by direct
  # measurement, so a later attempt to match on the fixture's absolute path
  # would ALSO never match) nor the sleep child's argv (`sleep 20`) ever
  # carries a sentinel or the branch's path, so neither `pgrep -f` approach
  # can work here. Reaping is therefore done by exact PID, read from files
  # the hook itself writes, not by any command-line pattern match.
  local branch_dir="$1" change_dir="$2" sleep_secs="$3" marker_path="$4"
  mkdir -p "$branch_dir/$change_dir"
  cat > "$branch_dir/$change_dir/files-modified.md" <<EOF
- \`own-file.txt\` — feature work
EOF
  echo "own work" > "$branch_dir/own-file.txt"
  commit_all "$branch_dir" "executor commit (declaration + own file, consistent)"
  mkdir -p "$branch_dir/.git/hooks"
  cat > "$branch_dir/.git/hooks/pre-commit" <<EOF
#!/bin/sh
echo \$\$ > "${marker_path}.hookpid"
sleep ${sleep_secs} &
echo \$! > "${marker_path}.sleeppid"
touch "${marker_path}"
wait
exit 1
EOF
  chmod +x "$branch_dir/.git/hooks/pre-commit"
}

pid_still_owned_by() {
  # $1 = pid, $2 = substring expected in that pid's command line. Closes the
  # theoretical PID-reuse window flagged in evaluation-3.md's non-blocking
  # notes: the gap between a PID being recorded and this reap running is
  # well under a second in practice, but a bare `kill -TERM $pid` has no way
  # to tell "the process I recorded" from "an unrelated process the OS
  # reassigned that PID to in the meantime". Reads /proc/<pid>/cmdline where
  # available (Linux); falls back to `ps -o args=` elsewhere. A pid that is
  # no longer alive at all is treated as "not owned" (nothing to kill), not
  # an error.
  local pid="$1" expect="$2" cmdline=""
  if [ -r "/proc/$pid/cmdline" ]; then
    cmdline="$(tr '\0' ' ' < "/proc/$pid/cmdline" 2>/dev/null || true)"
  else
    cmdline="$(ps -p "$pid" -o args= 2>/dev/null || true)"
  fi
  case "$cmdline" in
    *"$expect"*) return 0 ;;
    *) return 1 ;;
  esac
}

reap_slow_hook_fixture() {
  # $1 = marker path used for make_slow_hook_fixture. Kills the hook shell
  # and its backgrounded sleep child by the exact PIDs the hook itself
  # recorded, not by any command-line pattern -- see make_slow_hook_fixture
  # for why a broad pattern match cannot work here. Each kill is additionally
  # gated on pid_still_owned_by, so a reused PID is never signalled.
  local marker_path="$1" hookpid sleeppid
  hookpid="$(cat "${marker_path}.hookpid" 2>/dev/null || true)"
  sleeppid="$(cat "${marker_path}.sleeppid" 2>/dev/null || true)"
  if [ -n "$sleeppid" ] && pid_still_owned_by "$sleeppid" "sleep"; then
    kill -TERM "$sleeppid" 2>/dev/null || true
  fi
  if [ -n "$hookpid" ] && pid_still_owned_by "$hookpid" "pre-commit"; then
    kill -TERM "$hookpid" 2>/dev/null || true
  fi
}

BASE12="$(mktemp -d)"
REMOTE12="$BASE12/remote.git"
git init -q --bare "$REMOTE12"
git clone -q "$REMOTE12" "$BASE12/primary" 2>/dev/null
echo "root" > "$BASE12/primary/root.txt"
commit_all "$BASE12/primary" "init"
git -C "$BASE12/primary" branch -M main
git -C "$BASE12/primary" push -q origin main

CHANGE_DIR12="openspec/changes/con-170-trap-demo"
BRANCH12="$BASE12/branch-a"
git clone -q "$REMOTE12" "$BRANCH12" 2>/dev/null
git -C "$BRANCH12" checkout -q -b feature/con-170/CON-170-trap origin/main
HOOK_MARKER12="$BASE12/.hook-started-marker"
make_slow_hook_fixture "$BRANCH12" "$CHANGE_DIR12" 20 "$HOOK_MARKER12"

HEAD_BEFORE12="$(git -C "$BRANCH12" rev-parse HEAD)"

"$SCRIPT" "$BRANCH12" origin main "CON-170 kill mid-commit" "$CHANGE_DIR12" >/tmp/con170-scenario12-out.$$ 2>&1 &
SCRIPT_PID12=$!

# Poll for the hook to actually be running (the script is parked inside
# `git commit`, blocked on the sleeping hook) rather than a fixed sleep, to
# avoid a flake if hook startup is slow on a loaded machine. Polls on a
# marker file the hook touches as its LAST setup action (after writing both
# PID files -- see make_slow_hook_fixture), not a process-table match -- see
# evaluation-2.md CR1 for why a command-line-embedded sentinel does not work
# here. evaluation-3.md non-blocking note: this comment previously said
# "first action", contradicting make_slow_hook_fixture's own comment; fixed
# to match the actual order, which is also the order that matters (marker
# present implies both PID files are already populated and safe to read).
WAITED12=0
while [ "$WAITED12" -lt 100 ]; do
  if [ -f "$HOOK_MARKER12" ]; then
    break
  fi
  sleep 0.1
  WAITED12=$((WAITED12 + 1))
done

# The predicate must actually have matched (evaluation-2.md: "assert the
# poll broke out early ... so that a future unmatchable predicate fails
# loudly instead of silently costing ten seconds and testing nothing").
# WAITED12 is in units of 0.1s; well under the 10s (100-iteration) timeout
# bound confirms the poll broke out on the marker rather than exhausting.
if [ -f "$HOOK_MARKER12" ] && [ "$WAITED12" -lt 90 ]; then
  ok "3.7 poll observed the hook starting and broke out early (waited ${WAITED12}00ms, well under the 10s bound)"
else
  bad "3.7 poll observed the hook starting and broke out early" "marker present=$([ -f "$HOOK_MARKER12" ] && echo yes || echo no) waited=${WAITED12}00ms"
fi

kill -TERM "$SCRIPT_PID12" 2>/dev/null || true
wait "$SCRIPT_PID12" 2>/dev/null
RC12=$?

# Round-2 skeptic note: killing the parent orphans the sleeping hook's `git
# commit` child. Reap it by the exact PIDs it recorded (see
# reap_slow_hook_fixture) so a late completion cannot commit after the
# assertion and produce an intermittent flake.
reap_slow_hook_fixture "$HOOK_MARKER12"

HEAD_AFTER12="$(git -C "$BRANCH12" rev-parse HEAD)"
rm -f "/tmp/con170-scenario12-out.$$"

if [ "$HEAD_BEFORE12" = "$HEAD_AFTER12" ]; then
  ok "3.7 EXIT trap restores HEAD when killed mid-commit (before=$HEAD_BEFORE12)"
else
  bad "3.7 EXIT trap restores HEAD when killed mid-commit" "before=$HEAD_BEFORE12 after=$HEAD_AFTER12 rc=$RC12"
fi

# --- 3.8: failability arm for the trap -- delete the trap installation
# line via the PRISTINE_SCRIPT snapshot machinery, re-run, assert HEAD IS at
# the merge-base, then restore. ---
BRANCH12M="$BASE12/branch-mutation"
git clone -q "$REMOTE12" "$BRANCH12M" 2>/dev/null
git -C "$BRANCH12M" checkout -q -b feature/con-170/CON-170-trap-mutation origin/main
HOOK_MARKER12M="$BASE12/.hook-started-marker-mutation"
make_slow_hook_fixture "$BRANCH12M" "$CHANGE_DIR12" 20 "$HOOK_MARKER12M"
MERGE_BASE12M="$(git -C "$BRANCH12M" merge-base HEAD origin/main)"

cp "$SCRIPT" "$SCRIPT.bak.$$"
python3 - "$SCRIPT" <<'PYEOF'
import sys
path = sys.argv[1]
with open(path) as f:
    text = f.read()
needle = "trap 'restore_pre_squash_head' EXIT\n"
assert needle in text, "trap installation line not found -- fixture is stale against the real script"
text = text.replace(needle, "", 1)
with open(path, "w") as f:
    f.write(text)
PYEOF
chmod +x "$SCRIPT"

"$SCRIPT" "$BRANCH12M" origin main "CON-170 kill mid-commit (mutated, no trap)" "$CHANGE_DIR12" >/tmp/con170-scenario12m-out.$$ 2>&1 &
SCRIPT_PID12M=$!

WAITED12M=0
while [ "$WAITED12M" -lt 100 ]; do
  if [ -f "$HOOK_MARKER12M" ]; then
    break
  fi
  sleep 0.1
  WAITED12M=$((WAITED12M + 1))
done

if [ -f "$HOOK_MARKER12M" ] && [ "$WAITED12M" -lt 90 ]; then
  ok "3.8 poll observed the hook starting and broke out early (waited ${WAITED12M}00ms, well under the 10s bound)"
else
  bad "3.8 poll observed the hook starting and broke out early" "marker present=$([ -f "$HOOK_MARKER12M" ] && echo yes || echo no) waited=${WAITED12M}00ms"
fi

kill -TERM "$SCRIPT_PID12M" 2>/dev/null || true
wait "$SCRIPT_PID12M" 2>/dev/null

reap_slow_hook_fixture "$HOOK_MARKER12M"

HEAD_AFTER12M="$(git -C "$BRANCH12M" rev-parse HEAD)"
rm -f "/tmp/con170-scenario12m-out.$$"

mv "$SCRIPT.bak.$$" "$SCRIPT"
chmod +x "$SCRIPT"

if [ "$HEAD_AFTER12M" = "$MERGE_BASE12M" ]; then
  ok "3.8 trap is mutation-failable: deleting the trap install reproduces the exact stranding at merge-base ($MERGE_BASE12M)"
else
  bad "3.8 trap is mutation-failable: deleting the trap install reproduces the exact stranding at merge-base" "expected HEAD == merge-base ($MERGE_BASE12M); got $HEAD_AFTER12M"
fi

# ---------------------------------------------------------------------
# Task 3.9 (CON-170 evaluation-1.md CR2): "the restore itself fails" DOES
# have a practical fixture -- the original claim that inducing a `git reset
# --soft` failure is "genuinely awkward" was false, and settling for
# grep-only verification is exactly what let CR1's false "Branch restored"
# claim through undetected. A `pre-commit` hook that creates the branch's
# own ref lock file before exiting 1 makes the forward `git commit` fail
# AND makes the restoring `git reset --soft` unable to lock that same ref,
# so the restore itself fails deterministically.
# ---------------------------------------------------------------------
echo "Scenario 13 / Task 3.9: restore-itself-fails is reported honestly, not as a false restoration"

BASE13="$(mktemp -d)"
REMOTE13="$BASE13/remote.git"
git init -q --bare "$REMOTE13"
git clone -q "$REMOTE13" "$BASE13/primary" 2>/dev/null
echo "root" > "$BASE13/primary/root.txt"
commit_all "$BASE13/primary" "init"
git -C "$BASE13/primary" branch -M main
git -C "$BASE13/primary" push -q origin main

CHANGE_DIR13="openspec/changes/con-170-restore-fails-demo"

make_restore_failure_fixture() {
  # $1 = dest dir, $2 = change dir, $3 = branch name. The hook locks the
  # branch's own ref (`refs/heads/<branch>.lock`) and then exits 1: the
  # forward reset already succeeded (moving the ref away), so `git commit`
  # fails on the lock, and the restoring `git reset --soft` back to
  # PRE_SQUASH_HEAD then ALSO fails because it cannot acquire the same lock.
  local branch_dir="$1" change_dir="$2" branch_name="$3"
  mkdir -p "$branch_dir/$change_dir"
  cat > "$branch_dir/$change_dir/files-modified.md" <<EOF
- \`own-file.txt\` — feature work
EOF
  echo "own work" > "$branch_dir/own-file.txt"
  commit_all "$branch_dir" "executor commit (declaration + own file, consistent)"
  mkdir -p "$branch_dir/.git/hooks"
  cat > "$branch_dir/.git/hooks/pre-commit" <<HOOK
#!/bin/sh
touch "\$(git rev-parse --git-dir)/refs/heads/${branch_name}.lock"
exit 1
HOOK
  chmod +x "$branch_dir/.git/hooks/pre-commit"
}

BRANCH13_NAME="feature/con-170/CON-170-restore-fails"
BRANCH13="$BASE13/branch-a"
git clone -q "$REMOTE13" "$BRANCH13" 2>/dev/null
git -C "$BRANCH13" checkout -q -b "$BRANCH13_NAME" origin/main
make_restore_failure_fixture "$BRANCH13" "$CHANGE_DIR13" "$BRANCH13_NAME"

HEAD_BEFORE13="$(git -C "$BRANCH13" rev-parse HEAD)"
MERGE_BASE13="$(git -C "$BRANCH13" merge-base HEAD origin/main)"

OUT13="$("$SCRIPT" "$BRANCH13" origin main "CON-170 restore itself fails" "$CHANGE_DIR13" 2>&1)"
RC13=$?
HEAD_AFTER13="$(git -C "$BRANCH13" rev-parse HEAD)"
rm -f "$BRANCH13/.git/refs/heads/${BRANCH13_NAME}.lock" 2>/dev/null || true

if [ "$RC13" -ne 0 ]; then ok "3.9 restore-itself-fails case exits non-zero"; else bad "3.9 restore-itself-fails case exits non-zero" "exit=$RC13 output=$OUT13"; fi
if grep -qF "could not restore HEAD to" <<<"$OUT13"; then
  ok "3.9 restore-itself-fails diagnostic reports the restore failure explicitly"
else
  bad "3.9 restore-itself-fails diagnostic reports the restore failure explicitly" "output: $OUT13"
fi
if grep -qF "Recover manually via the reflog" <<<"$OUT13"; then
  ok "3.9 restore-itself-fails diagnostic points at the reflog"
else
  bad "3.9 restore-itself-fails diagnostic points at the reflog" "output: $OUT13"
fi
# This is CR1's exact bug: the step must NOT claim a restoration that did
# not happen. HEAD is genuinely left at the merge-base here (the forward
# reset succeeded and the restore could not undo it), so this is the
# scenario the false-positive line was printing on.
if grep -qF "Branch restored to pre-squash HEAD" <<<"$OUT13"; then
  bad "3.9 restore-itself-fails does NOT claim a restoration that did not happen" "output: $OUT13"
else
  ok "3.9 restore-itself-fails does NOT claim a restoration that did not happen"
fi
if [ "$HEAD_AFTER13" = "$MERGE_BASE13" ]; then
  ok "3.9 restore-itself-fails: HEAD is genuinely at the merge-base (confirms the fixture actually induces the failure it claims to)"
else
  bad "3.9 restore-itself-fails: HEAD is genuinely at the merge-base" "expected merge-base=$MERGE_BASE13, got $HEAD_AFTER13"
fi

# --- Failability arm: with CR1's fix reverted (unconditional confirmation
# line restored), the "does NOT claim a restoration" assertion above must go
# red on this same fixture. ---
BRANCH13M="$BASE13/branch-mutation"
git clone -q "$REMOTE13" "$BRANCH13M" 2>/dev/null
git -C "$BRANCH13M" checkout -q -b "${BRANCH13_NAME}-mutation" origin/main
make_restore_failure_fixture "$BRANCH13M" "$CHANGE_DIR13" "${BRANCH13_NAME}-mutation"

cp "$SCRIPT" "$SCRIPT.bak.$$"
python3 - "$SCRIPT" <<'PYEOF'
import sys
path = sys.argv[1]
with open(path) as f:
    text = f.read()
fixed = (
    '  if restore_pre_squash_head; then\n'
    '    echo "Branch restored to pre-squash HEAD ${PRE_SQUASH_HEAD}." >&2\n'
    '  fi\n'
)
reverted = (
    '  restore_pre_squash_head\n'
    '  echo "Branch restored to pre-squash HEAD ${PRE_SQUASH_HEAD}." >&2\n'
)
assert fixed in text, "CR1's gated confirmation not found -- fixture is stale against the real script"
text = text.replace(fixed, reverted, 1)
with open(path, "w") as f:
    f.write(text)
PYEOF
chmod +x "$SCRIPT"

OUT13M="$("$SCRIPT" "$BRANCH13M" origin main "CON-170 restore itself fails (mutated, unconditional)" "$CHANGE_DIR13" 2>&1)"
rm -f "$BRANCH13M/.git/refs/heads/${BRANCH13_NAME}-mutation.lock" 2>/dev/null || true

mv "$SCRIPT.bak.$$" "$SCRIPT"
chmod +x "$SCRIPT"

if grep -qF "Branch restored to pre-squash HEAD" <<<"$OUT13M"; then
  ok "3.9 CR1 regression is mutation-failable: reverting the gate reproduces the false restoration claim"
else
  bad "3.9 CR1 regression is mutation-failable: reverting the gate reproduces the false restoration claim" "expected the false claim to reappear; output: $OUT13M"
fi

# ---------------------------------------------------------------------
# Scenario 14 (CON-158): a `path:line` / `path:line,line,line` annotation on
# an otherwise well-formed bullet must be read as a declaration of the bare
# path, not rejected as "not path-shaped". A genuinely undeclared file must
# still trip the guard, and its refusal must name the actual reason rather
# than a single fixed hypothesis.
# ---------------------------------------------------------------------
echo "Scenario 14: CON-158 -- path:line / path:line,line annotations are accepted"

BASE14="$(mktemp -d)"
REMOTE14="$BASE14/remote.git"
git init -q --bare "$REMOTE14"
git clone -q "$REMOTE14" "$BASE14/primary" 2>/dev/null
echo "root" > "$BASE14/primary/root.txt"
commit_all "$BASE14/primary" "init"
git -C "$BASE14/primary" branch -M main
git -C "$BASE14/primary" push -q origin main
CHANGE_DIR14="spec/changes/con-158-demo"

# 14a: single :<line> and comma-joined :<line>,<line>,<line> annotations.
BRANCH14A="$BASE14/branch-a"
git clone -q "$REMOTE14" "$BRANCH14A" 2>/dev/null
git -C "$BRANCH14A" checkout -q -b feature/con-158/CON-158-a origin/main
mkdir -p "$BRANCH14A/$CHANGE_DIR14" "$BRANCH14A/e2e"
cat > "$BRANCH14A/$CHANGE_DIR14/files-modified.md" <<'EOF'
- `e2e/hel910-pipeline-to-dashboard-flow.spec.ts:187` — disambiguated
- `e2e/hel909-output-picker-panel-sheet.spec.ts:111,184,220` — same
EOF
echo "a" > "$BRANCH14A/e2e/hel910-pipeline-to-dashboard-flow.spec.ts"
echo "b" > "$BRANCH14A/e2e/hel909-output-picker-panel-sheet.spec.ts"
commit_all "$BRANCH14A" "executor commit (line-annotated declarations)"
OUT14A="$("$SCRIPT" "$BRANCH14A" origin main "CON-158 line-annotated declarations" "$CHANGE_DIR14" 2>&1)"
RC14A=$?
if [ "$RC14A" -eq 0 ]; then
  ok "CON-158 a :<line> and a :<line>,<line>,<line> annotation both declare the bare path"
else
  bad "CON-158 a :<line> and a :<line>,<line>,<line> annotation both declare the bare path" "exit=$RC14A output=$OUT14A"
fi

# 14b: guards the guard -- a genuinely undeclared file must still trip, and
# the refusal must name the SPECIFIC reason (basename absent entirely),
# never the fixed "check the bullet" hypothesis alone.
BRANCH14B="$BASE14/branch-b"
git clone -q "$REMOTE14" "$BRANCH14B" 2>/dev/null
git -C "$BRANCH14B" checkout -q -b feature/con-158/CON-158-b origin/main
mkdir -p "$BRANCH14B/$CHANGE_DIR14" "$BRANCH14B/e2e"
cat > "$BRANCH14B/$CHANGE_DIR14/files-modified.md" <<'EOF'
- `e2e/hel910-pipeline-to-dashboard-flow.spec.ts:187` — disambiguated
EOF
echo "a" > "$BRANCH14B/e2e/hel910-pipeline-to-dashboard-flow.spec.ts"
echo "stray" > "$BRANCH14B/e2e/undeclared-stray.spec.ts"
commit_all "$BRANCH14B" "executor commit (one declared, one stray)"
OUT14B="$("$SCRIPT" "$BRANCH14B" origin main "CON-158 stray file still trips" "$CHANGE_DIR14" 2>&1)"
RC14B=$?
if [ "$RC14B" -ne 0 ] && grep -qF "e2e/undeclared-stray.spec.ts" <<<"$OUT14B"; then
  ok "CON-158 a genuinely undeclared file still trips the guard"
else
  bad "CON-158 a genuinely undeclared file still trips the guard" "exit=$RC14B output=$OUT14B"
fi
if grep -qF "no span matching basename 'undeclared-stray.spec.ts'" <<<"$OUT14B"; then
  ok "CON-158 refusal names the specific reason (basename absent) rather than a fixed hypothesis"
else
  bad "CON-158 refusal names the specific reason (basename absent) rather than a fixed hypothesis" "output: $OUT14B"
fi
if grep -qF -- "--allow-empty-declaration" <<<"$OUT14B"; then
  bad "CON-158 the bypass flag is not suggested on this path" "output: $OUT14B"
else
  ok "CON-158 the bypass flag is not suggested on this path"
fi

# ---------------------------------------------------------------------
# Scenario 15 (CON-149): a single bullet's comma-joined path list, wrapped
# across several continuation lines with a trailing comma chaining each
# line to the next, must declare every path on it -- not merely the first
# full path on the bullet's own first line. This must NOT reopen CON-151's
# overshoot: a continuation line that is not chained by a trailing comma
# still declares nothing (Scenario 5b, re-asserted here against the new
# parser).
# ---------------------------------------------------------------------
echo "Scenario 15: CON-149 -- comma-joined bullet wrapped across continuation lines"

BASE15="$(mktemp -d)"
REMOTE15="$BASE15/remote.git"
git init -q --bare "$REMOTE15"
git clone -q "$REMOTE15" "$BASE15/primary" 2>/dev/null
echo "root" > "$BASE15/primary/root.txt"
commit_all "$BASE15/primary" "init"
git -C "$BASE15/primary" branch -M main
git -C "$BASE15/primary" push -q origin main
CHANGE_DIR15="spec/changes/con-149-demo"

# 15a: the real HEL-812 shape -- one full path, fourteen-ish bare basenames,
# comma-chained across wrapped lines.
BRANCH15A="$BASE15/branch-a"
git clone -q "$REMOTE15" "$BRANCH15A" 2>/dev/null
git -C "$BRANCH15A" checkout -q -b feature/con-149/CON-149-a origin/main
mkdir -p "$BRANCH15A/$CHANGE_DIR15" "$BRANCH15A/scripts/concertino"
cat > "$BRANCH15A/$CHANGE_DIR15/files-modified.md" <<'EOF'
- `scripts/concertino/check-agent-merge-permission.sh`, `check-gate-chain-change.sh`,
  `check-merge-readiness.sh`, `emit-event.sh`, `gather-escalation-context.sh`,
  `next-report-number.sh`
  — newly tracked delivery scripts.
EOF
for f in check-agent-merge-permission check-gate-chain-change check-merge-readiness emit-event gather-escalation-context next-report-number; do
  echo "$f" > "$BRANCH15A/scripts/concertino/$f.sh"
done
commit_all "$BRANCH15A" "executor commit (wrapped comma list)"
OUT15A="$("$SCRIPT" "$BRANCH15A" origin main "CON-149 wrapped comma list" "$CHANGE_DIR15" 2>&1)"
RC15A=$?
if [ "$RC15A" -eq 0 ]; then
  ok "CON-149 a comma-joined bullet wrapped onto continuation lines declares every path"
else
  bad "CON-149 a comma-joined bullet wrapped onto continuation lines declares every path" "exit=$RC15A output=$OUT15A"
fi

# 15b: re-assert CON-151 -- a continuation line NOT chained by a trailing
# comma still declares nothing, even under the new comma-chain parser.
BRANCH15B="$BASE15/branch-b"
git clone -q "$REMOTE15" "$BRANCH15B" 2>/dev/null
git -C "$BRANCH15B" checkout -q -b feature/con-149/CON-149-b origin/main
mkdir -p "$BRANCH15B/$CHANGE_DIR15"
cat > "$BRANCH15B/$CHANGE_DIR15/files-modified.md" <<'EOF'
- `alpha.txt`, `beta.txt` — declared pair; pass `--allow-empty-declaration` to skip
  `sneaky.txt` — continuation line, carries no bullet, declares nothing
EOF
for f in alpha beta sneaky; do echo "$f" > "$BRANCH15B/$f.txt"; done
commit_all "$BRANCH15B" "executor commit (unchained continuation line)"
OUT15B="$("$SCRIPT" "$BRANCH15B" origin main "CON-149 unchained continuation still undeclared" "$CHANGE_DIR15" 2>&1)"
RC15B=$?
if [ "$RC15B" -ne 0 ] && grep -qF "sneaky.txt" <<<"$OUT15B"; then
  ok "CON-149 an un-chained continuation line still declares nothing (CON-151 not reopened)"
else
  bad "CON-149 an un-chained continuation line still declares nothing (CON-151 not reopened)" "exit=$RC15B output=$OUT15B"
fi

# ---------------------------------------------------------------------
# Scenario 16 (cold-review cycle 2 findings against 0601a331): four
# concrete false-accept fixtures that an earlier draft of the CON-158/149
# parser wrongly let through, plus the diagnostic-accuracy and line-range
# fixtures from the same review. Every one of these mutation-checks
# against the CURRENT (fixed) script by re-applying the exact regression
# the review found and confirming it goes red again.
# ---------------------------------------------------------------------
echo "Scenario 16: cold-review false-accept and diagnostic-accuracy regressions"

BASE16="$(mktemp -d)"
REMOTE16="$BASE16/remote.git"
git init -q --bare "$REMOTE16"
git clone -q "$REMOTE16" "$BASE16/primary" 2>/dev/null
echo "root" > "$BASE16/primary/root.txt"
commit_all "$BASE16/primary" "init"
git -C "$BASE16/primary" branch -M main
git -C "$BASE16/primary" push -q origin main
CHANGE_DIR16="spec/changes/con-review-demo"

# 16a (finding 1): a bullet with PROSE between the bullet marker and the
# backtick ("* Did not modify `lib/b.ts`") must NOT declare lib/b.ts --
# the backtick must be the bullet's own first content.
BRANCH16A="$BASE16/branch-a"
git clone -q "$REMOTE16" "$BRANCH16A" 2>/dev/null
git -C "$BRANCH16A" checkout -q -b feature/review/16a origin/main
mkdir -p "$BRANCH16A/$CHANGE_DIR16/" "$BRANCH16A/lib"
cat > "$BRANCH16A/$CHANGE_DIR16/files-modified.md" <<'EOF'
* Did not modify `lib/b.ts`
EOF
echo "b" > "$BRANCH16A/lib/b.ts"
commit_all "$BRANCH16A" "executor commit (prose-prefixed bullet)"
OUT16A="$("$SCRIPT" "$BRANCH16A" origin main "review finding 1" "$CHANGE_DIR16" 2>&1)"
RC16A=$?
if [ "$RC16A" -ne 0 ] && grep -qF "lib/b.ts" <<<"$OUT16A"; then
  ok "16a a prose-prefixed bullet ('* Did not modify \`lib/b.ts\`') does NOT declare lib/b.ts"
else
  bad "16a a prose-prefixed bullet ('* Did not modify \`lib/b.ts\`') does NOT declare lib/b.ts" "exit=$RC16A output=$OUT16A"
fi

# 16b (finding 2): a bullet mentioning an untouched file in backticks
# ("- Deliberately did NOT touch `secret.ts`") must not declare it via any
# staged-file fallback resolution.
BRANCH16B="$BASE16/branch-b"
git clone -q "$REMOTE16" "$BRANCH16B" 2>/dev/null
git -C "$BRANCH16B" checkout -q -b feature/review/16b origin/main
mkdir -p "$BRANCH16B/$CHANGE_DIR16/" "$BRANCH16B/src/deep"
cat > "$BRANCH16B/$CHANGE_DIR16/files-modified.md" <<'EOF'
- Deliberately did NOT touch `secret.ts`
EOF
echo "s" > "$BRANCH16B/src/deep/secret.ts"
commit_all "$BRANCH16B" "executor commit (untouched-file mention)"
OUT16B="$("$SCRIPT" "$BRANCH16B" origin main "review finding 2" "$CHANGE_DIR16" 2>&1)"
RC16B=$?
if [ "$RC16B" -ne 0 ] && grep -qF "src/deep/secret.ts" <<<"$OUT16B"; then
  ok "16b a bullet mentioning an untouched file in backticks does not declare it via the staged set"
else
  bad "16b a bullet mentioning an untouched file in backticks does not declare it via the staged set" "exit=$RC16B output=$OUT16B"
fi

# 16c (finding 3): a comma-chain must not extend onto a PROSE continuation
# line even though the previous line ended in a trailing comma -- only a
# continuation line that itself starts with a backtick extends the chain.
BRANCH16C="$BASE16/branch-c"
git clone -q "$REMOTE16" "$BRANCH16C" 2>/dev/null
git -C "$BRANCH16C" checkout -q -b feature/review/16c origin/main
mkdir -p "$BRANCH16C/$CHANGE_DIR16/" "$BRANCH16C/src" "$BRANCH16C/lib"
cat > "$BRANCH16C/$CHANGE_DIR16/files-modified.md" <<'EOF'
- `src/a.ts` — see also,
  the unrelated `lib/b.ts` file (not touched).
EOF
echo "a" > "$BRANCH16C/src/a.ts"
echo "b" > "$BRANCH16C/lib/b.ts"
commit_all "$BRANCH16C" "executor commit (prose continuation after trailing comma)"
OUT16C="$("$SCRIPT" "$BRANCH16C" origin main "review finding 3" "$CHANGE_DIR16" 2>&1)"
RC16C=$?
if [ "$RC16C" -ne 0 ] && grep -qF "lib/b.ts" <<<"$OUT16C"; then
  ok "16c a prose continuation line does not extend the comma-chain even after a trailing comma"
else
  bad "16c a prose continuation line does not extend the comma-chain even after a trailing comma" "exit=$RC16C output=$OUT16C"
fi

# 16d (finding 4, line-range acceptance): `:12-40` (a line RANGE, not a
# single line or comma-list) must be accepted, matching the same
# convention as `:187` and `:111,184,220`.
BRANCH16D="$BASE16/branch-d"
git clone -q "$REMOTE16" "$BRANCH16D" 2>/dev/null
git -C "$BRANCH16D" checkout -q -b feature/review/16d origin/main
mkdir -p "$BRANCH16D/$CHANGE_DIR16/" "$BRANCH16D/src"
cat > "$BRANCH16D/$CHANGE_DIR16/files-modified.md" <<'EOF'
- `src/a.ts:12-40` — refactored this range
EOF
echo "a" > "$BRANCH16D/src/a.ts"
commit_all "$BRANCH16D" "executor commit (line-range annotation)"
OUT16D="$("$SCRIPT" "$BRANCH16D" origin main "review finding 4 (range accepted)" "$CHANGE_DIR16" 2>&1)"
RC16D=$?
if [ "$RC16D" -eq 0 ]; then
  ok "16d a ':<line>-<line>' range annotation is accepted, same as ':<line>'"
else
  bad "16d a ':<line>-<line>' range annotation is accepted, same as ':<line>'" "exit=$RC16D output=$OUT16D"
fi

# 16e (finding 4/7, diagnostic accuracy): `src/a.ts:` (bare trailing colon,
# no digits) is NOT accepted -- but the refusal must name that specific
# reason, not a generic "ambiguous match" or "not found anywhere".
BRANCH16E="$BASE16/branch-e"
git clone -q "$REMOTE16" "$BRANCH16E" 2>/dev/null
git -C "$BRANCH16E" checkout -q -b feature/review/16e origin/main
mkdir -p "$BRANCH16E/$CHANGE_DIR16/" "$BRANCH16E/src"
cat > "$BRANCH16E/$CHANGE_DIR16/files-modified.md" <<'EOF'
- `src/a.ts:` — trailing colon, no line number
EOF
echo "a" > "$BRANCH16E/src/a.ts"
commit_all "$BRANCH16E" "executor commit (bare trailing colon)"
OUT16E="$("$SCRIPT" "$BRANCH16E" origin main "review finding 4/7 (bare colon diagnostic)" "$CHANGE_DIR16" 2>&1)"
RC16E=$?
if [ "$RC16E" -ne 0 ] && grep -qF "bare trailing ':' with no line number is not stripped" <<<"$OUT16E"; then
  ok "16e a bare trailing ':' with no digits is refused with the SPECIFIC reason, not a generic hypothesis"
else
  bad "16e a bare trailing ':' with no digits is refused with the SPECIFIC reason, not a generic hypothesis" "exit=$RC16E output=$OUT16E"
fi

# 16f (finding 4/7, diagnostic accuracy): `src/a.ts#L12` (GitHub-style
# anchor) is NOT accepted -- the refusal must name it specifically as an
# unrecognized anchor, not lump it into "no match" or "ambiguous".
BRANCH16F="$BASE16/branch-f"
git clone -q "$REMOTE16" "$BRANCH16F" 2>/dev/null
git -C "$BRANCH16F" checkout -q -b feature/review/16f origin/main
mkdir -p "$BRANCH16F/$CHANGE_DIR16/" "$BRANCH16F/src"
cat > "$BRANCH16F/$CHANGE_DIR16/files-modified.md" <<'EOF'
- `src/a.ts#L12` — GitHub-style anchor, not this repo's convention
EOF
echo "a" > "$BRANCH16F/src/a.ts"
commit_all "$BRANCH16F" "executor commit (GitHub-style anchor)"
OUT16F="$("$SCRIPT" "$BRANCH16F" origin main "review finding 4/7 (github anchor diagnostic)" "$CHANGE_DIR16" 2>&1)"
RC16F=$?
if [ "$RC16F" -ne 0 ] && grep -qF "is not a recognized line annotation here" <<<"$OUT16F"; then
  ok "16f a '#L12' GitHub-style anchor is refused with the SPECIFIC reason, not a generic hypothesis"
else
  bad "16f a '#L12' GitHub-style anchor is refused with the SPECIFIC reason, not a generic hypothesis" "exit=$RC16F output=$OUT16F"
fi

# 16g (finding 4, diagnostic accuracy -- "different file, not ambiguous"):
# when `dup/foo.ts` is declared but the staged file is `a/foo.ts`, the
# refusal must say these are two different files sharing a basename, not
# claim a generic "ambiguous match".
BRANCH16G="$BASE16/branch-g"
git clone -q "$REMOTE16" "$BRANCH16G" 2>/dev/null
git -C "$BRANCH16G" checkout -q -b feature/review/16g origin/main
mkdir -p "$BRANCH16G/$CHANGE_DIR16/" "$BRANCH16G/dup" "$BRANCH16G/a"
cat > "$BRANCH16G/$CHANGE_DIR16/files-modified.md" <<'EOF'
- `dup/foo.ts` — the one actually touched
EOF
echo "dup" > "$BRANCH16G/dup/foo.ts"
echo "a" > "$BRANCH16G/a/foo.ts"
commit_all "$BRANCH16G" "executor commit (same-basename different-dir undeclared file)"
OUT16G="$("$SCRIPT" "$BRANCH16G" origin main "review finding 4 (different file not ambiguous)" "$CHANGE_DIR16" 2>&1)"
RC16G=$?
if [ "$RC16G" -ne 0 ] && grep -qF "a different file with the same basename" <<<"$OUT16G" && ! grep -qiF "ambiguous match" <<<"$OUT16G"; then
  ok "16g a same-basename different-directory file is named as 'a different file', never as a generic 'ambiguous match'"
else
  bad "16g a same-basename different-directory file is named as 'a different file', never as a generic 'ambiguous match'" "exit=$RC16G output=$OUT16G"
fi

# 16h (finding 7): a staged file whose name literally CONTAINS a colon
# suffix ("x/a:12", not a line annotation) is accepted when declared
# verbatim -- the raw span is matched directly, before any line-suffix
# stripping is even attempted.
BRANCH16H="$BASE16/branch-h"
git clone -q "$REMOTE16" "$BRANCH16H" 2>/dev/null
git -C "$BRANCH16H" checkout -q -b feature/review/16h origin/main
mkdir -p "$BRANCH16H/$CHANGE_DIR16/" "$BRANCH16H/x"
cat > "$BRANCH16H/$CHANGE_DIR16/files-modified.md" <<'EOF'
- `x/a:12` — this really is the filename, not a line annotation
EOF
echo "a" > "$BRANCH16H/x/a:12"
commit_all "$BRANCH16H" "executor commit (literal colon in filename)"
OUT16H="$("$SCRIPT" "$BRANCH16H" origin main "review finding 7 (literal colon filename)" "$CHANGE_DIR16" 2>&1)"
RC16H=$?
if [ "$RC16H" -eq 0 ]; then
  ok "16h a staged file whose name literally contains a colon suffix is accepted via its raw declared span"
else
  bad "16h a staged file whose name literally contains a colon suffix is accepted via its raw declared span" "exit=$RC16H output=$OUT16H"
fi

# 16i (finding 2, isolated from finding 1's fix): a LEGITIMATELY-opened
# bullet ("- `src/a.ts` — not touching `secret.ts`") whose SAME line also
# mentions a second, untouched file in backticks must not let that second
# span leak in via a staged-file-set fallback. Unlike 16b, the bullet here
# opens correctly (backtick immediately after the marker), so this
# specifically isolates the staged-set-matching vector from finding 1's
# "prose before the backtick" vector -- a mutation that reintroduces ONLY
# the staged-fallback (leaving finding 1's fix intact) still passes 16b
# but must still trip 16i.
BRANCH16I="$BASE16/branch-i"
git clone -q "$REMOTE16" "$BRANCH16I" 2>/dev/null
git -C "$BRANCH16I" checkout -q -b feature/review/16i origin/main
mkdir -p "$BRANCH16I/$CHANGE_DIR16/" "$BRANCH16I/src/deep"
cat > "$BRANCH16I/$CHANGE_DIR16/files-modified.md" <<'EOF'
- `src/a.ts` — not touching `secret.ts`
EOF
echo "a" > "$BRANCH16I/src/a.ts"
echo "s" > "$BRANCH16I/src/deep/secret.ts"
commit_all "$BRANCH16I" "executor commit (legit bullet, second file mentioned same line)"
OUT16I="$("$SCRIPT" "$BRANCH16I" origin main "review finding 2 isolated (same-line mention)" "$CHANGE_DIR16" 2>&1)"
RC16I=$?
if [ "$RC16I" -ne 0 ] && grep -qF "src/deep/secret.ts" <<<"$OUT16I"; then
  ok "16i a second file mentioned on an otherwise-legitimate bullet's own line does not leak via staged-set matching"
else
  bad "16i a second file mentioned on an otherwise-legitimate bullet's own line does not leak via staged-set matching" "exit=$RC16I output=$OUT16I"
fi

# ---------------------------------------------------------------------
# Scenario 17 (cold-review cycle 3, finding 1): the SAME-DIRECTORY variant
# of 16i's vector -- 16i used a nested subdirectory (src/deep/secret.ts)
# so a wrongly-inherited "src/secret.ts" candidate never happened to equal
# the real staged path by coincidence. These fixtures put the mentioned
# file in the SAME directory as the anchor, so directory-inheritance alone
# (without the connector-cleanliness gate) would construct an EXACT match
# and falsely accept it.
# ---------------------------------------------------------------------
echo "Scenario 17: cold-review cycle 3 -- same-directory false-accept via directory inheritance"

BASE17="$(mktemp -d)"
REMOTE17="$BASE17/remote.git"
git init -q --bare "$REMOTE17"
git clone -q "$REMOTE17" "$BASE17/primary" 2>/dev/null
echo "root" > "$BASE17/primary/root.txt"
commit_all "$BASE17/primary" "init"
git -C "$BASE17/primary" branch -M main
git -C "$BASE17/primary" push -q origin main
CHANGE_DIR17="spec/changes/con-review-cycle3-demo"

# 17a (repro 1): same-line mention, same directory as the anchor.
BRANCH17A="$BASE17/branch-a"
git clone -q "$REMOTE17" "$BRANCH17A" 2>/dev/null
git -C "$BRANCH17A" checkout -q -b feature/review3/17a origin/main
mkdir -p "$BRANCH17A/$CHANGE_DIR17/" "$BRANCH17A/src"
cat > "$BRANCH17A/$CHANGE_DIR17/files-modified.md" <<'EOF'
- `src/a.ts` — did NOT touch `helper.ts`
EOF
echo "a" > "$BRANCH17A/src/a.ts"
echo "h" > "$BRANCH17A/src/helper.ts"
commit_all "$BRANCH17A" "executor commit (same-dir same-line mention)"
OUT17A="$("$SCRIPT" "$BRANCH17A" origin main "review3 finding 1 repro 1" "$CHANGE_DIR17" 2>&1)"
RC17A=$?
if [ "$RC17A" -ne 0 ] && grep -qF "src/helper.ts" <<<"$OUT17A"; then
  ok "17a same-directory same-line mention ('did NOT touch \`helper.ts\`') does not inherit and declare src/helper.ts"
else
  bad "17a same-directory same-line mention ('did NOT touch \`helper.ts\`') does not inherit and declare src/helper.ts" "exit=$RC17A output=$OUT17A"
fi

# 17b (repro 2): trailing-comma-then-prose continuation line, same directory.
BRANCH17B="$BASE17/branch-b"
git clone -q "$REMOTE17" "$BRANCH17B" 2>/dev/null
git -C "$BRANCH17B" checkout -q -b feature/review3/17b origin/main
mkdir -p "$BRANCH17B/$CHANGE_DIR17/" "$BRANCH17B/src"
cat > "$BRANCH17B/$CHANGE_DIR17/files-modified.md" <<'EOF'
- `src/a.ts`,
  `helper.ts` untouched (reverted)
EOF
echo "a" > "$BRANCH17B/src/a.ts"
echo "h" > "$BRANCH17B/src/helper.ts"
commit_all "$BRANCH17B" "executor commit (same-dir trailing-comma-then-prose continuation)"
OUT17B="$("$SCRIPT" "$BRANCH17B" origin main "review3 finding 1 repro 2" "$CHANGE_DIR17" 2>&1)"
RC17B=$?
if [ "$RC17B" -ne 0 ] && grep -qF "src/helper.ts" <<<"$OUT17B"; then
  ok "17b same-directory trailing-comma continuation with prose ('helper.ts untouched (reverted)') does not inherit and declare src/helper.ts"
else
  bad "17b same-directory trailing-comma continuation with prose ('helper.ts untouched (reverted)') does not inherit and declare src/helper.ts" "exit=$RC17B output=$OUT17B"
fi

# 17c (repro 3, realistic): a same-directory sibling test file mentioned
# in descriptive prose on the anchor's own line.
BRANCH17C="$BASE17/branch-c"
git clone -q "$REMOTE17" "$BRANCH17C" 2>/dev/null
git -C "$BRANCH17C" checkout -q -b feature/review3/17c origin/main
mkdir -p "$BRANCH17C/$CHANGE_DIR17/" "$BRANCH17C/frontend/src"
cat > "$BRANCH17C/$CHANGE_DIR17/files-modified.md" <<'EOF'
- `frontend/src/Panel.tsx` — mirrors the approach in `Panel.test.tsx` (unchanged)
EOF
echo "p" > "$BRANCH17C/frontend/src/Panel.tsx"
echo "t" > "$BRANCH17C/frontend/src/Panel.test.tsx"
commit_all "$BRANCH17C" "executor commit (realistic same-dir sibling mention)"
OUT17C="$("$SCRIPT" "$BRANCH17C" origin main "review3 finding 1 repro 3 (realistic)" "$CHANGE_DIR17" 2>&1)"
RC17C=$?
if [ "$RC17C" -ne 0 ] && grep -qF "frontend/src/Panel.test.tsx" <<<"$OUT17C"; then
  ok "17c realistic same-dir sibling mention ('mirrors the approach in \`Panel.test.tsx\` (unchanged)') does not declare it"
else
  bad "17c realistic same-dir sibling mention ('mirrors the approach in \`Panel.test.tsx\` (unchanged)') does not declare it" "exit=$RC17C output=$OUT17C"
fi

# 17d: positive control -- Scenario 5a's grouped "and"-joined bullet, and
# CON-149's real wrapped comma-chain (Scenario 15a), must still pass under
# the new connector-cleanliness gate. Re-run both here as an explicit,
# named regression guard co-located with the fix that could have broken
# them (both already run above as Scenarios 5 and 15; re-asserting here
# documents the intent to keep them green together).
if [ "$RC5A" -eq 0 ] && [ "$RC15A" -eq 0 ]; then
  ok "17d positive controls: the 'and'-joined bullet (5a) and the real wrapped comma-chain (15a) are unaffected by the connector-cleanliness gate"
else
  bad "17d positive controls: the 'and'-joined bullet (5a) and the real wrapped comma-chain (15a) are unaffected by the connector-cleanliness gate" "RC5A=$RC5A RC15A=$RC15A"
fi

# ---------------------------------------------------------------------
# Scenario 18 (cold-review cycle 3, finding 2): dedicated diagnostic-
# message assertions for the five scenarios the review named, each
# checking the EXACT, ACCURATE message rather than just "refused". The
# defect being tested: describe_unexpected_span_issue's first branch used
# to fire whenever ANY span in the file shared a basename with the
# unexpected file, without checking whether that span was the identical
# path (just mentioned in prose) or a genuinely different file -- so a
# prose mention of the exact staged path was reported as "declared as X
# ... a different file", which is false twice over.
# ---------------------------------------------------------------------
echo "Scenario 18: cold-review cycle 3, finding 2 -- exact diagnostic message per scenario"

BASE18="$(mktemp -d)"
REMOTE18="$BASE18/remote.git"
git init -q --bare "$REMOTE18"
git clone -q "$REMOTE18" "$BASE18/primary" 2>/dev/null
echo "root" > "$BASE18/primary/root.txt"
commit_all "$BASE18/primary" "init"
git -C "$BASE18/primary" branch -M main
git -C "$BASE18/primary" push -q origin main
CHANGE_DIR18="spec/changes/con-review-cycle3-diag-demo"

# 18-1 (revised, cold-review cycle 4): a FULL path (has a slash) mentioned
# anywhere in a qualifying bullet's own text is ACCEPTED, matching main's
# original, always-true CON-151 design ("every backtick-quoted, path-
# shaped span on a qualifying bullet counts") -- verified directly against
# origin/main's own pristine squash-branch.sh on this exact fixture before
# writing this assertion (main: RC=0, accepts). Cycle 3's version of this
# test wrongly expected a REFUSAL here; that was an over-narrowing beyond
# CON-158/149's actual scope, and is exactly what cycle 4's KeyCap.tsx /
# KeyCap.css finding (Scenario 19 below) forced reverting for full paths.
# Only BARE spans (no slash -- 18-2/18-3/18-4 below) keep the
# connector-cleanliness protection, since only they carry a real
# directory-inheritance risk.
BRANCH18_1="$BASE18/branch-1"
git clone -q "$REMOTE18" "$BRANCH18_1" 2>/dev/null
git -C "$BRANCH18_1" checkout -q -b feature/review3/18-1 origin/main
mkdir -p "$BRANCH18_1/$CHANGE_DIR18/" "$BRANCH18_1/lib" "$BRANCH18_1/src"
cat > "$BRANCH18_1/$CHANGE_DIR18/files-modified.md" <<'EOF'
- `src/a.ts` — did not touch `lib/helper.ts` in this change
EOF
echo "a" > "$BRANCH18_1/src/a.ts"
echo "h" > "$BRANCH18_1/lib/helper.ts"
commit_all "$BRANCH18_1" "executor commit (prose mention of exact full path)"
OUT18_1="$("$SCRIPT" "$BRANCH18_1" origin main "review3 diag scenario 1" "$CHANGE_DIR18" 2>&1)"
RC18_1=$?
if [ "$RC18_1" -eq 0 ]; then
  ok "18-1 (revised) a full path mentioned anywhere in a qualifying bullet is accepted, matching main's original design"
else
  bad "18-1 (revised) a full path mentioned anywhere in a qualifying bullet is accepted, matching main's original design" "exit=$RC18_1 output=$OUT18_1"
fi

# 18-2: negation bullet, same directory (repro 1's shape) -- message must
# reference the exact same path, not claim a different file.
BRANCH18_2="$BASE18/branch-2"
git clone -q "$REMOTE18" "$BRANCH18_2" 2>/dev/null
git -C "$BRANCH18_2" checkout -q -b feature/review3/18-2 origin/main
mkdir -p "$BRANCH18_2/$CHANGE_DIR18/" "$BRANCH18_2/src"
cat > "$BRANCH18_2/$CHANGE_DIR18/files-modified.md" <<'EOF'
- `src/a.ts` — did NOT touch `helper.ts`
EOF
echo "a" > "$BRANCH18_2/src/a.ts"
echo "h" > "$BRANCH18_2/src/helper.ts"
commit_all "$BRANCH18_2" "executor commit (negation bullet, same dir)"
OUT18_2="$("$SCRIPT" "$BRANCH18_2" origin main "review3 diag scenario 2" "$CHANGE_DIR18" 2>&1)"
if grep -qF "found \`helper.ts\` (the exact same path)" <<<"$OUT18_2" && ! grep -qF "a different file" <<<"$OUT18_2"; then
  ok "18-2 negation bullet ('did NOT touch') is reported as found-but-dirty-connector, never as 'a different file'"
else
  bad "18-2 negation bullet ('did NOT touch') is reported as found-but-dirty-connector, never as 'a different file'" "output=$OUT18_2"
fi

# 18-3: trailing-comma-then-prose continuation (repro 2's shape).
BRANCH18_3="$BASE18/branch-3"
git clone -q "$REMOTE18" "$BRANCH18_3" 2>/dev/null
git -C "$BRANCH18_3" checkout -q -b feature/review3/18-3 origin/main
mkdir -p "$BRANCH18_3/$CHANGE_DIR18/" "$BRANCH18_3/src"
cat > "$BRANCH18_3/$CHANGE_DIR18/files-modified.md" <<'EOF'
- `src/a.ts`,
  `helper.ts` untouched (reverted)
EOF
echo "a" > "$BRANCH18_3/src/a.ts"
echo "h" > "$BRANCH18_3/src/helper.ts"
commit_all "$BRANCH18_3" "executor commit (trailing-comma-then-prose)"
OUT18_3="$("$SCRIPT" "$BRANCH18_3" origin main "review3 diag scenario 3" "$CHANGE_DIR18" 2>&1)"
if grep -qF "found \`helper.ts\` (the exact same path)" <<<"$OUT18_3" && ! grep -qF "a different file" <<<"$OUT18_3"; then
  ok "18-3 trailing-comma-then-prose continuation is reported as found-but-dirty-connector, never as 'a different file'"
else
  bad "18-3 trailing-comma-then-prose continuation is reported as found-but-dirty-connector, never as 'a different file'" "output=$OUT18_3"
fi

# 18-4: a prose-only bare basename mention with NO preceding full path at
# all in the bullet (so it's never scan-position-eligible in the first
# place -- the "not in a position" branch, not the dirty-connector one).
# A second, legitimately declared file is included so DECLARED_COUNT > 0
# and this routes through the per-file describe_unexpected_span_issue
# diagnostic rather than the separate "no usable declaration at all"
# branch (which has its own, already-tested wording).
BRANCH18_4="$BASE18/branch-4"
git clone -q "$REMOTE18" "$BRANCH18_4" 2>/dev/null
git -C "$BRANCH18_4" checkout -q -b feature/review3/18-4 origin/main
mkdir -p "$BRANCH18_4/$CHANGE_DIR18/"
cat > "$BRANCH18_4/$CHANGE_DIR18/files-modified.md" <<'EOF'
- `real.txt` — the actual change
Note: `orphan.txt` is mentioned here only in prose, never declared.
EOF
echo "r" > "$BRANCH18_4/real.txt"
echo "o" > "$BRANCH18_4/orphan.txt"
commit_all "$BRANCH18_4" "executor commit (prose-only bare mention, no bullet at all)"
OUT18_4="$("$SCRIPT" "$BRANCH18_4" origin main "review3 diag scenario 4" "$CHANGE_DIR18" 2>&1)"
if grep -qF "found \`orphan.txt\` (the exact same path)" <<<"$OUT18_4" && grep -qF "not treat as a declaration position" <<<"$OUT18_4" && ! grep -qF "a different file" <<<"$OUT18_4"; then
  ok "18-4 a prose-only bare mention with no bullet at all is reported as a position issue, never as 'a different file'"
else
  bad "18-4 a prose-only bare mention with no bullet at all is reported as a position issue, never as 'a different file'" "output=$OUT18_4"
fi

# 18-5 (re-assertion of 16g, named per the review's own five-scenario
# list): bare `foo.ts` vs. actually-staged `a/foo.ts` -- genuinely a
# different file, correctly still reported that way.
if grep -qF "a different file with the same basename" <<<"$OUT16G" && ! grep -qiF "ambiguous match" <<<"$OUT16G"; then
  ok "18-5 (= 16g) bare foo.ts vs. actually-staged a/foo.ts is correctly reported as 'a different file'"
else
  bad "18-5 (= 16g) bare foo.ts vs. actually-staged a/foo.ts is correctly reported as 'a different file'" "output=$OUT16G"
fi

# ---------------------------------------------------------------------
# Scenario 19 (cold-review cycle 4): the real helio commit d847fd31
# (openspec/changes/keyboard-shortcut-help-overlay/files-modified.md,
# line 57) declared two full paths on one bullet separated by " / ", not
# a comma or "and":
#   `frontend/src/shared/ui/KeyCap.tsx` / `frontend/src/shared/ui/KeyCap.css`
# Verified directly against origin/main's own pristine squash-branch.sh
# (RC=0, both files declared) before writing this test -- main has always
# accepted every full path on a qualifying bullet regardless of
# separator. Cycle 3's connector-cleanliness gate, applied uniformly to
# ALL spans rather than bare ones only, wrongly narrowed that to
# comma/"and" and started refusing this real commit.
# ---------------------------------------------------------------------
echo "Scenario 19: cold-review cycle 4 -- real commit d847fd31's '/'-separated full-path pair"

BASE19="$(mktemp -d)"
REMOTE19="$BASE19/remote.git"
git init -q --bare "$REMOTE19"
git clone -q "$REMOTE19" "$BASE19/primary" 2>/dev/null
echo "root" > "$BASE19/primary/root.txt"
commit_all "$BASE19/primary" "init"
git -C "$BASE19/primary" branch -M main
git -C "$BASE19/primary" push -q origin main
CHANGE_DIR19="spec/changes/con-review-cycle4-keycap-demo"

BRANCH19="$BASE19/branch-a"
git clone -q "$REMOTE19" "$BRANCH19" 2>/dev/null
git -C "$BRANCH19" checkout -q -b feature/review4/19 origin/main
mkdir -p "$BRANCH19/$CHANGE_DIR19/" "$BRANCH19/frontend/src/shared/ui"
cat > "$BRANCH19/$CHANGE_DIR19/files-modified.md" <<'EOF'
- `frontend/src/shared/ui/KeyCap.tsx` / `frontend/src/shared/ui/KeyCap.css` — NEW shared primitive (design.md Decision 5)
EOF
echo "t" > "$BRANCH19/frontend/src/shared/ui/KeyCap.tsx"
echo "c" > "$BRANCH19/frontend/src/shared/ui/KeyCap.css"
commit_all "$BRANCH19" "executor commit (real d847fd31 shape)"
OUT19="$("$SCRIPT" "$BRANCH19" origin main "review4 KeyCap.tsx / KeyCap.css" "$CHANGE_DIR19" 2>&1)"
RC19=$?
if [ "$RC19" -eq 0 ]; then
  ok "19 a '/'-separated pair of full paths (real commit d847fd31) is accepted, both declared"
else
  bad "19 a '/'-separated pair of full paths (real commit d847fd31) is accepted, both declared" "exit=$RC19 output=$OUT19"
fi

# 19b: re-assert Scenario 17's same-directory BARE repros still refuse --
# this is the critical regression check the review demanded: the fix for
# 19 (full paths always eligible) must not reopen 17a/17b/17c (all BARE
# spans, which still require a clean connector).
if [ "$RC17A" -ne 0 ] && [ "$RC17B" -ne 0 ] && [ "$RC17C" -ne 0 ]; then
  ok "19b re-assert: 17a/17b/17c (bare-span same-directory false-accepts) still correctly refuse after the full-path eligibility fix"
else
  bad "19b re-assert: 17a/17b/17c (bare-span same-directory false-accepts) still correctly refuse after the full-path eligibility fix" "RC17A=$RC17A RC17B=$RC17B RC17C=$RC17C"
fi

# 19c (clerical fix): a bare span that was ineligible, AND whose
# constructed (prospective) directory genuinely differs from the real
# staged file's directory -- landing it in the PASS-2 "different file"
# branch rather than PASS-1's exact-path branch -- must never be reported
# as "declared as X". It was never actually accepted as a declaration of
# anything, so the message must say "would resolve to X" instead.
BRANCH19C="$BASE19/branch-c"
git clone -q "$REMOTE19" "$BRANCH19C" 2>/dev/null
git -C "$BRANCH19C" checkout -q -b feature/review4/19c origin/main
mkdir -p "$BRANCH19C/$CHANGE_DIR19/" "$BRANCH19C/other" "$BRANCH19C/lib"
cat > "$BRANCH19C/$CHANGE_DIR19/files-modified.md" <<'EOF'
- `other/a.ts` — mentions `helper.ts` in passing
EOF
echo "a" > "$BRANCH19C/other/a.ts"
echo "h" > "$BRANCH19C/lib/helper.ts"
commit_all "$BRANCH19C" "executor commit (ineligible bare span, wrong-directory prospective)"
OUT19C="$("$SCRIPT" "$BRANCH19C" origin main "review4 clerical wording" "$CHANGE_DIR19" 2>&1)"
if grep -qF "would resolve to \`other/helper.ts\`" <<<"$OUT19C" && ! grep -qF "declared as \`other/helper.ts\`" <<<"$OUT19C"; then
  ok "19c clerical: an ineligible bare span's message says 'would resolve to', never 'declared as'"
else
  bad "19c clerical: an ineligible bare span's message says 'would resolve to', never 'declared as'" "output=$OUT19C"
fi

# 19d: a SECOND full-path pair test using a separator that is NEITHER a
# comma, "and", NOR "/" (an em-dash) -- isolates the "full paths are
# ALWAYS eligible, unconditionally" rule from the separate "/ is also an
# accepted connector" change (19 alone could pass on the "/" acceptance
# by coincidence without the unconditional-full-path rule actually being
# in effect; this cannot).
BRANCH19D="$BASE19/branch-d"
git clone -q "$REMOTE19" "$BRANCH19D" 2>/dev/null
git -C "$BRANCH19D" checkout -q -b feature/review4/19d origin/main
mkdir -p "$BRANCH19D/$CHANGE_DIR19/" "$BRANCH19D/pkg"
cat > "$BRANCH19D/$CHANGE_DIR19/files-modified.md" <<'EOF'
- `pkg/one.ts` — paired with `pkg/two.ts` as a matched set
EOF
echo "1" > "$BRANCH19D/pkg/one.ts"
echo "2" > "$BRANCH19D/pkg/two.ts"
commit_all "$BRANCH19D" "executor commit (two full paths, em-dash-prose separator)"
OUT19D="$("$SCRIPT" "$BRANCH19D" origin main "review4 two full paths, non-slash separator" "$CHANGE_DIR19" 2>&1)"
RC19D=$?
if [ "$RC19D" -eq 0 ]; then
  ok "19d two full paths separated by prose (not comma/and/slash) are BOTH accepted -- the unconditional-full-path rule, isolated from the '/' acceptance"
else
  bad "19d two full paths separated by prose (not comma/and/slash) are BOTH accepted -- the unconditional-full-path rule, isolated from the '/' acceptance" "exit=$RC19D output=$OUT19D"
fi

# ---------------------------------------------------------------------
# Scenario 20 (CON-226): the declaration is changed-files.md, with
# files-modified.md read only when changed-files.md exists neither on disk
# nor in the index. Every fixture above uses the legacy name.
echo "Scenario 20: changed-files.md declaration and the legacy fallback"

BASE20="$(mktemp -d)"
REMOTE20="$BASE20/remote.git"
PRIMARY20="$BASE20/primary"
CHANGE_DIR20="openspec/changes/con-226-demo"
git init -q --bare "$REMOTE20"
git clone -q "$REMOTE20" "$PRIMARY20" 2>/dev/null
echo "root" > "$PRIMARY20/root.txt"
commit_all "$PRIMARY20" "init"
git -C "$PRIMARY20" branch -M main
git -C "$PRIMARY20" push -q origin main

# new_branch20 <name> — a feature checkout with own-file.txt and an empty
# change dir; sets B20 to its path.
new_branch20() {
  B20="$BASE20/$1"
  git clone -q "$REMOTE20" "$B20" 2>/dev/null
  git -C "$B20" checkout -q -b "feature/con-226/$1" origin/main
  echo "own work" > "$B20/own-file.txt"
  mkdir -p "$B20/$CHANGE_DIR20"
}
declare20() { printf -- '- `%s` — work\n' "$2" > "$B20/$CHANGE_DIR20/$1"; }
run20() {
  OUT20="$("$SCRIPT" "$B20" origin main "CON-226 squash" "$CHANGE_DIR20" "$@" 2>&1)"
  RC20=$?
}
# expect_refusal20 <label> <required output text> — non-zero, the stated
# cause, and HEAD unmoved relative to HEAD_BEFORE20.
expect_refusal20() {
  if [ "$RC20" -ne 0 ] && grep -qF "$2" <<<"$OUT20" \
    && [ "$(git -C "$B20" rev-parse HEAD)" = "$HEAD_BEFORE20" ]; then
    ok "$1"
  else
    bad "$1" "exit=$RC20 expected=[$2] output=$OUT20"
  fi
}
expect_pass20() {
  if [ "$RC20" -eq 0 ]; then ok "$1"; else bad "$1" "exit=$RC20 output=$OUT20"; fi
}

new_branch20 new-name
declare20 changed-files.md own-file.txt
commit_all "$B20" "work"
run20
expect_pass20 "20a changed-files.md declaration commits"

new_branch20 legacy-only
declare20 files-modified.md own-file.txt
commit_all "$B20" "work"
run20
expect_pass20 "20b legacy files-modified.md alone still commits"

new_branch20 legacy-only-stray
declare20 files-modified.md own-file.txt
echo "stray" > "$B20/stray.txt"
commit_all "$B20" "work"
HEAD_BEFORE20="$(git -C "$B20" rev-parse HEAD)"
run20
expect_refusal20 "20c legacy declaration is still enforced" "exceeds the run's declared touched-file set"

new_branch20 both-new-wins
declare20 changed-files.md own-file.txt
declare20 files-modified.md stray.txt
commit_all "$B20" "work"
run20
expect_pass20 "20d both present: changed-files.md is parsed"

new_branch20 both-no-merge
declare20 changed-files.md own-file.txt
declare20 files-modified.md stray.txt
echo "stray" > "$B20/stray.txt"
commit_all "$B20" "work"
HEAD_BEFORE20="$(git -C "$B20" rev-parse HEAD)"
run20
expect_refusal20 "20e both present: the legacy file never widens the allowlist" "exceeds the run's declared touched-file set"

new_branch20 unstaged
commit_all "$B20" "work"
declare20 changed-files.md own-file.txt
HEAD_BEFORE20="$(git -C "$B20" rev-parse HEAD)"
run20 --allow-empty-declaration
expect_refusal20 "20f changed-files.md on disk but unstaged is refused" "git add ${CHANGE_DIR20}/changed-files.md"

new_branch20 unstaged-beside-legacy
declare20 files-modified.md own-file.txt
commit_all "$B20" "work"
declare20 changed-files.md own-file.txt
HEAD_BEFORE20="$(git -C "$B20" rev-parse HEAD)"
run20
expect_refusal20 "20g unstaged changed-files.md does not fall back to a staged legacy file" "changed-files.md exists on disk"

new_branch20 diverged
declare20 changed-files.md own-file.txt
commit_all "$B20" "work"
declare20 changed-files.md other.txt
HEAD_BEFORE20="$(git -C "$B20" rev-parse HEAD)"
run20 --allow-empty-declaration
expect_refusal20 "20h changed-files.md index/worktree divergence is refused" "changed-files.md differs between"

new_branch20 unusable
echo "nothing declared" > "$B20/$CHANGE_DIR20/changed-files.md"
declare20 files-modified.md own-file.txt
commit_all "$B20" "work"
HEAD_BEFORE20="$(git -C "$B20" rev-parse HEAD)"
run20
expect_refusal20 "20i unusable changed-files.md is refused, no fallback" "no usable declaration in changed-files.md"

new_branch20 index-only
declare20 changed-files.md own-file.txt
# The legacy file declares everything, so a fallback to it would commit.
printf -- '- `own-file.txt` — work\n- `stray.txt` — work\n' > "$B20/$CHANGE_DIR20/files-modified.md"
echo "stray" > "$B20/stray.txt"
commit_all "$B20" "work"
rm "$B20/$CHANGE_DIR20/changed-files.md"
HEAD_BEFORE20="$(git -C "$B20" rev-parse HEAD)"
run20
expect_refusal20 "20j index-only changed-files.md is still chosen and enforced" "exceeds the run's declared touched-file set"

new_branch20 neither
commit_all "$B20" "work"
HEAD_BEFORE20="$(git -C "$B20" rev-parse HEAD)"
run20
expect_refusal20 "20k neither file: the refusal names changed-files.md" "append the real paths to changed-files.md"

# ---------------------------------------------------------------------
# Scenario 21 (CON-325): a root file with no slash and no extension is
# declared only by its whole name, and a refusal says why a name in the
# declaration was not counted.
echo "Scenario 21: root files without an extension (CON-325)"

BASE21="$(mktemp -d)"
REMOTE21="$BASE21/remote.git"
PRIMARY21="$BASE21/primary"
CHANGE_DIR21="openspec/changes/con-325-demo"
git init -q --bare "$REMOTE21"
git clone -q "$REMOTE21" "$PRIMARY21" 2>/dev/null
echo "root" > "$PRIMARY21/root.txt"
printf 'all:\n\ttrue\n' > "$PRIMARY21/Makefile"
printf 'line one\nline two\nline three\n' > "$PRIMARY21/notes.txt"
commit_all "$PRIMARY21" "init"
git -C "$PRIMARY21" branch -M main
git -C "$PRIMARY21" push -q origin main

new_branch21() {
  B21="$BASE21/$1"
  git clone -q "$REMOTE21" "$B21" 2>/dev/null
  git -C "$B21" checkout -q -b "feature/con-325/$1" origin/main
  mkdir -p "$B21/$CHANGE_DIR21"
}
# file21 <path> — create a changed file in the current fixture.
file21() { mkdir -p "$(dirname "$B21/$1")"; echo "content of $1" > "$B21/$1"; }
# run21 [flag] — declaration from stdin, commit, run the real script.
run21() {
  cat > "$B21/$CHANGE_DIR21/changed-files.md"
  commit_all "$B21" "work"
  HEAD_BEFORE21="$(git -C "$B21" rev-parse HEAD)"
  OUT21="$("$SCRIPT" "$B21" origin main "CON-325 squash" "$CHANGE_DIR21" "$@" 2>&1)"
  RC21=$?
}
expect_pass21() {
  if [ "$RC21" -eq 0 ] && [ "$(git -C "$B21" rev-parse HEAD)" != "$HEAD_BEFORE21" ]; then
    ok "$1"
  else
    bad "$1" "exit=$RC21 output=$OUT21"
  fi
}
# expect_refusal21 <label> <required output text>...
expect_refusal21() {
  local label="$1" want
  shift
  if [ "$RC21" -eq 0 ] || [ "$(git -C "$B21" rev-parse HEAD)" != "$HEAD_BEFORE21" ]; then
    bad "$label" "expected a refusal with HEAD unmoved: exit=$RC21 output=$OUT21"
    return
  fi
  for want in "$@"; do
    if ! grep -qF -- "$want" <<<"$OUT21"; then
      bad "$label" "missing [$want] output=$OUT21"
      return
    fi
  done
  ok "$label"
}
# reject_text21 <label> <text that must not appear>
reject_text21() {
  if grep -qF -- "$2" <<<"$OUT21"; then
    bad "$1" "unexpected [$2] output=$OUT21"
  else
    ok "$1"
  fi
}

# --- 21.1: declared root files are accepted
new_branch21 dockerfile
file21 Dockerfile
run21 <<'EOF'
- `Dockerfile` — image
EOF
expect_pass21 "21.1a a declared root Dockerfile commits"

new_branch21 chain
file21 Makefile
file21 LICENSE
file21 Justfile
run21 <<'EOF'
- `Makefile`, `LICENSE`,
  `Justfile`
EOF
expect_pass21 "21.1b Makefile, LICENSE and Justfile in one comma chain commit"

new_branch21 annotated
file21 Dockerfile
run21 <<'EOF'
- `Dockerfile:12` — image
EOF
expect_pass21 "21.1c a line annotation on an extensionless name is stripped"

new_branch21 deletion
git -C "$B21" rm -q Makefile
run21 <<'EOF'
- `Makefile` — removed
EOF
expect_pass21 "21.1d a declared deletion of a root Makefile commits"

new_branch21 rename
git -C "$B21" mv notes.txt NOTICE
run21 <<'EOF'
- `NOTICE`, `notes.txt` — renamed
EOF
expect_pass21 "21.1e a rename to an extensionless root name, both names declared, commits"

new_branch21 rename-undeclared
git -C "$B21" mv notes.txt NOTICE
file21 other.txt
run21 <<'EOF'
- `other.txt`, `notes.txt` — renamed
EOF
expect_refusal21 "21.1f an undeclared rename target is refused" "  NOTICE"

# --- 21.2: a flag or type name that is not a changed file never counts
new_branch21 flags-only
file21 stray.txt
run21 <<'EOF'
- `--allow-empty-declaration`, `-vfoo`, `Option` — flags only
EOF
expect_refusal21 "21.2a only flag and type spans is still no usable declaration" \
  "no usable declaration in changed-files.md"
reject_text21 "21.2b a dash-leading span is never read as a grep option" "grep:"

new_branch21 type-after-path
file21 src/a.ts
file21 src/Option
run21 <<'EOF'
- `src/a.ts`, `Option` — uses the type
EOF
expect_refusal21 "21.2c a bare name after a full path inherits no directory" \
  "  src/Option" 'write `src/Option` in full'

new_branch21 flag-after-dirty
file21 src/a.ts
file21 stray.txt
run21 <<'EOF'
- `src/a.ts` — adds `-x` and `--force` handling
EOF
expect_refusal21 "21.2d dash-leading spans beside a real path leave the guard enforced" "  stray.txt"
reject_text21 "21.2e no grep error for dash-leading spans" "grep:"

# --- 21.3: an undeclared root file is refused
new_branch21 unmentioned
file21 own.txt
file21 Dockerfile
run21 <<'EOF'
- `own.txt` — work
EOF
expect_refusal21 "21.3a an unmentioned root file is refused" \
  "  Dockerfile" "no span matching basename 'Dockerfile'"

new_branch21 dirty
file21 own.txt
file21 Makefile.in
file21 LICENSE
run21 <<'EOF'
- `own.txt`, `Makefile.in` - did not touch `LICENSE`
EOF
expect_refusal21 "21.3b a root file named only in a reason behind a dirty connector is refused" \
  "  LICENSE" 'found `LICENSE` (the exact same path)' "not a clean comma"

new_branch21 prose-line
file21 own.txt
file21 Justfile
run21 <<'EOF'
- `own.txt` — work
Note: `Justfile` is mentioned in prose only.
EOF
expect_refusal21 "21.3c a root file named only on a prose line is refused" \
  "  Justfile" "not treat as a declaration position"

new_branch21 longer-span
file21 own.txt
file21 Makefile
file21 LICENSE
file21 Justfile
run21 <<'EOF'
- `own.txt` — work
- `rm Makefile` — cleanup
- `./LICENSE` — licence
- `Justfile ` — trailing space
EOF
expect_refusal21 "21.3d a name inside a longer span does not count, and the refusal says so" \
  'found `rm Makefile`' 'found `./LICENSE`' 'found `Justfile `' "must stand alone in its backticks"
reject_text21 "21.3e ./LICENSE is not called a different file" "a different file"

# --- 21.4: refusal text
new_branch21 subdir
file21 docker/Dockerfile
run21 <<'EOF'
- `Dockerfile` — image
EOF
expect_refusal21 "21.4a bare Dockerfile does not declare docker/Dockerfile (no usable declaration)" \
  "no usable declaration" "  docker/Dockerfile" 'write `docker/Dockerfile` in full'
reject_text21 "21.4b no claim that the span is out of position when it was eligible" "are in a position"
reject_text21 "21.4c an uncounted span is never reported as declared" 'declared as `Dockerfile`'

new_branch21 subdir-beside-path
file21 docker/a.ts
file21 docker/Dockerfile
run21 <<'EOF'
- `docker/a.ts`, `Dockerfile` — image
EOF
expect_refusal21 "21.4d a bare Dockerfile after a full path asks for the full path" \
  'write `docker/Dockerfile` in full'
reject_text21 "21.4e the uncounted span is not reported as declared" "declared as"

new_branch21 position-note
file21 stray.txt
run21 <<'EOF'
Changed `stray.txt` today.
EOF
expect_refusal21 "21.4f the position note stays when no span is in a position" \
  "are in a position" 'found `stray.txt` (the exact same path)'

new_branch21 braces
file21 own.txt
file21 src/a.js
file21 src/b.js
run21 <<'EOF'
- `own.txt` — work
- `src/{a,b}.js`, `lib/{1..3}`, `src/*.js`, `src/?.js`, `src/[ab].js` — both
- `src/*.js` — repeated
- `Option[T]`, `a ? b : c` — types
EOF
expect_refusal21 "21.4g brace forms and globs are named as not expanded" \
  "  src/a.js" "  src/b.js" '`src/{a,b}.js`' '`lib/{1..3}`' '`src/*.js`' '`src/?.js`' '`src/[ab].js`' "these declare no changed file"
NOTICE21="$(printf '%s\n' "$OUT21" | grep -F "these declare no changed file")"
if [ "$(printf '%s\n' "$NOTICE21" | grep -oF '`src/*.js`' | grep -c .)" -eq 1 ] \
  && ! grep -qF 'Option' <<<"$NOTICE21" \
  && ! grep -qF 'a ? b' <<<"$NOTICE21"; then
  ok "21.4h each is listed once, and code that is not a path is left out"
else
  bad "21.4h each is listed once, and code that is not a path is left out" "notice=$NOTICE21"
fi

new_branch21 braces-unusable
file21 src/a.js
run21 <<'EOF'
- `{a,b}` — both
EOF
expect_refusal21 "21.4i the brace notice is given with no usable declaration too" \
  "no usable declaration" '`{a,b}`' "these declare no changed file"

new_branch21 real-bracket-file
file21 "app/[id]/page.tsx"
file21 stray.txt
run21 <<'EOF'
- `app/[id]/page.tsx` — route
EOF
expect_refusal21 "21.4j a staged file with brackets is still declared by its name" "  stray.txt"
reject_text21 "21.4k a staged file is never listed as a glob" "these declare no changed file"

# ---------------------------------------------------------------------
# Scenario 22 (CON-238): a list refusal exits 3 (a line is not in the documented
# form) or 4 (every line is, or there is no list); anything else stays 1.
# Reuses Scenario 21's repo.
# ---------------------------------------------------------------------
echo "Scenario 22: list refusals are classified"

# expect22 <label> <exit> <required output text>... (against OUT21/RC21)
expect22() {
  local label="$1" code="$2" want word=""
  shift 2
  case "$code" in 3) word="FAIL LIST-FORMAT " ;; 4) word="FAIL LIST-UNDECLARED " ;; esac
  if [ "$RC21" -ne "$code" ] || [ "$(git -C "$B21" rev-parse HEAD)" != "$HEAD_BEFORE21" ]; then
    bad "$label" "expected exit $code with HEAD unmoved: exit=$RC21 output=$OUT21"
    return
  fi
  for want in ${word:+"$word"} "$@"; do
    if ! grep -qF -- "$want" <<<"$OUT21"; then
      bad "$label" "missing [$want] output=$OUT21"
      return
    fi
  done
  ok "$label"
}
# case22 <name> <exit> <changed files, space separated> <list text>
case22() {
  local name="$1" code="$2" f
  new_branch21 "c22-$name"
  for f in $3; do file21 "$f"; done
  run21 <<<"$4"
  expect22 "22 $name exits $code" "$code"
}
TWO="docs/a.md docs/b.md"

case22 brace 3 "$TWO" '- `docs/{a,b}.md` — docs'
case22 glob 3 "$TWO" '- `docs/*.md` — docs'
case22 no-backticks 3 "$TWO" '- docs/a.md — docs'
case22 bare-name 3 "$TWO" $'- `docs/a.md`\n- `b.md`'
case22 heading 3 "$TWO" $'## Files\n\n- `docs/a.md` — x'
case22 sentence 3 "$TWO" $'- `docs/a.md` — x\nDid not touch `docs/b.md`.'
case22 line-annotation 3 "$TWO" '- `docs/a.md:4` — x'
case22 undeclared 4 "$TWO" $'- `docs/a.md` — x\n\n'
# a blank line between entries is ignored; a rationale may hold backticked words
case22 blank-between 4 "$TWO docs/c.md" $'- `docs/a.md` — sets `x` and `y`\n\n- `docs/b.md`'
# more than one path on a line is not the documented line
case22 second-path 3 "$TWO" '- `docs/a.md` and `docs/*.md` — docs'
# the off-form line is named
new_branch21 c22-named-line
file21 docs/a.md
run21 <<<'- `docs/*.md`'
expect22 "22 the refusal shows the off-form line" 3 'Not in the documented form: - `docs/*.md`'

new_branch21 c22-missing-list
file21 docs/a.md
commit_all "$B21" "work"
HEAD_BEFORE21="$(git -C "$B21" rev-parse HEAD)"
OUT21="$("$SCRIPT" "$B21" origin main "CON-238 squash" "$CHANGE_DIR21" 2>&1)"
RC21=$?
expect22 "22 a missing list with files to declare exits 4" 4

# hand-over: the list on disk is not what the commit would capture.
run22_dry() {
  OUT21="$(DRY_RUN=1 "$SCRIPT" "$B21" origin main "CON-238 check" "$CHANGE_DIR21" 2>&1)"
  RC21=$?
}
printf -- '- `docs/a.md`\n' > "$B21/$CHANGE_DIR21/changed-files.md"
run22_dry
expect22 "22 a list not staged yet exits 3" 3 "no staged blob"
git -C "$B21" add -A
printf -- '- `docs/a.md` — edited\n' > "$B21/$CHANGE_DIR21/changed-files.md"
run22_dry
expect22 "22 a list that differs from the index exits 3" 3 "differs between"

# DRY_RUN gives the same verdicts and changes nothing.
for spec22 in '3:- `docs/{a}.md`, docs/a.md' "4:- \`$CHANGE_DIR21/changed-files.md\`" '0:- `docs/a.md`'; do
  printf -- '%s\n' "${spec22#*:}" > "$B21/$CHANGE_DIR21/changed-files.md"
  git -C "$B21" add -A
  STATE22="$(git -C "$B21" rev-parse HEAD; git -C "$B21" status --porcelain; git -C "$B21" write-tree)"
  run22_dry
  if [ "$RC21" -eq "${spec22%%:*}" ] \
    && [ "$(git -C "$B21" rev-parse HEAD; git -C "$B21" status --porcelain; git -C "$B21" write-tree)" = "$STATE22" ]; then
    ok "22 dry run exits ${spec22%%:*} and changes nothing"
  else
    bad "22 dry run exits ${spec22%%:*} and changes nothing" "exit=$RC21 output=$OUT21"
  fi
done

new_branch21 c22-no-base
file21 docs/a.md
commit_all "$B21" "work"
HEAD_BEFORE21="$(git -C "$B21" rev-parse HEAD)"
OUT21="$("$SCRIPT" "$B21" origin no-such-base "CON-238 squash" "$CHANGE_DIR21" 2>&1)"
RC21=$?
expect22 "22 a merge-base failure stays exit 1" 1 "could not compute merge-base"

# ---------------------------------------------------------------------
# Scenario 23 (CON-238): with REVIEWED_RUN, a file changed after the reviews is
# never a writing fault.
# ---------------------------------------------------------------------
echo "Scenario 23: after the reviews only a reviewed file can be written badly"
. "$ROOT/test/scripts/lib/gate-run.sh"
CD23="openspec/changes/x"

# new23 <ticket> [reviewed file...]: src/a.txt, the given files and a globbing
# list, committed. Sets REPO23, WT23, T23.
new23() {
  local f
  T23="$1"; shift
  REPO23="$(gv_repo)"
  WT23="$(gv_worktree "$REPO23" "feature/x/$T23")"
  for f in "$@"; do mkdir -p "$(dirname "$WT23/$f")"; echo "reviewed $f" > "$WT23/$f"; done
  mkdir -p "$WT23/$CD23"
  printf -- '- `src/*` — code\n- `openspec/notes/*` — notes\n' > "$WT23/$CD23/changed-files.md"
  commit_all "$WT23" "reviewed work"
}
reviewed23() { gv_full_run "$REPO23" "$T23" "feature/x/$T23" "$WT23"; }
# change23 <file> <commit|stage>
change23() {
  mkdir -p "$(dirname "$WT23/$1")"
  echo "after review" > "$WT23/$1"
  if [ "$2" = commit ]; then commit_all "$WT23" "after review"; else git -C "$WT23" add -A; fi
}
# check23 <label> <exit> <REVIEWED_RUN, or - for none> [required text]
check23() {
  local out rc
  if [ "$3" = - ]; then
    out="$(DRY_RUN=1 "$SCRIPT" "$WT23" origin main check "$CD23" 2>&1)"; rc=$?
  else
    out="$(REVIEWED_RUN="$3" DRY_RUN=1 "$SCRIPT" "$WT23" origin main check "$CD23" 2>&1)"; rc=$?
  fi
  if [ "$rc" -eq "$2" ] && grep -qF -- "${4:-}" <<<"$out"; then
    ok "23 $1 (exit $rc)"
  else
    bad "23 $1" "expected exit $2 [${4:-}]: exit=$rc output=$out"
  fi
}
# verdicts23 <label> <exit>: what check-gate-verdicts.sh alone says of HEAD.
verdicts23() {
  local out rc
  out="$("$ROOT/core/scripts/check-gate-verdicts.sh" "$WT23" "$T23" openspec "$(git -C "$WT23" rev-parse HEAD)" origin/main 2>&1)"; rc=$?
  echo "       check-gate-verdicts.sh: ${out%% head=*} (exit $rc)"
  if [ "$rc" -eq "$2" ]; then ok "23 $1"; else bad "23 $1" "expected exit $2: exit=$rc output=$out"; fi
}

new23 SQ-1; reviewed23; change23 src/stray.txt commit
check23 "a stray committed after review" 4 SQ-1 "Changed after the last review"
check23 "the same stray without REVIEWED_RUN" 3 -
verdicts23 "the stale check also reports a committed code stray" 4
new23 SQ-2; reviewed23; change23 src/stray.txt stage
check23 "a stray only staged after review" 4 SQ-2 "  src/stray.txt"
verdicts23 "the stale check does not see a staged stray" 0
new23 SQ-3; reviewed23; change23 openspec/notes/stray.md commit
check23 "a stray under openspec/ outside specs" 4 SQ-3 "  openspec/notes/stray.md"
verdicts23 "the stale check does not see it" 0
new23 SQ-4 src/stray.txt; reviewed23
check23 "a stray that was reviewed" 3 SQ-4
change23 src/stray.txt commit
check23 "a reviewed file changed afterwards" 4 SQ-4

new23 SQ-5
check23 "no event log" 4 SQ-5 "no readable reviewed commit"
check23 "an empty REVIEWED_RUN" 4 "" "no readable reviewed commit"
gv_start "$REPO23" SQ-5 feature/x/SQ-5 "$WT23"
check23 "a run without verdicts" 4 SQ-5 "no readable reviewed commit"
gv_verdict "$REPO23" SQ-5 evaluator "" PASS "$(git -C "$WT23" rev-parse HEAD)"
check23 "the evaluator's commit serves without a final gate" 3 SQ-5
gv_verdict "$REPO23" SQ-5 skeptic final CONFIRM "0000000000000000000000000000000000000000"
check23 "an unresolvable reviewed commit" 4 SQ-5

new23 SQ-6; reviewed23; change23 src/late.txt commit
gv_verdict "$REPO23" SQ-6 skeptic final CONFIRM "$(git -C "$WT23" rev-parse HEAD)"
check23 "the final gate's commit is preferred to the evaluator's" 3 SQ-6

# A name with glob characters is passed to git literally.
new23 SQ-7 'src/[s].txt' src/s.txt
printf -- '- `src/s.txt` — work\n- `src/*` — code\n' > "$WT23/$CD23/changed-files.md"
commit_all "$WT23" "list"
reviewed23; change23 src/s.txt commit
check23 "another file does not match a bracket name" 3 SQ-7

# A list only badly handed over: no file is judged by name, so every staged file
# outside the change directory must be the reviewed one.
# dirty23: the list on disk differs from the index. unstage23: not in the index.
dirty23() { echo "- edited" >> "$WT23/$CD23/changed-files.md"; }
unstage23() { git -C "$WT23" rm -q --cached "$CD23/changed-files.md"; }
new23 SQ-8; reviewed23; dirty23
check23 "a differing list with nothing changed" 3 SQ-8 "differs between"
unstage23
check23 "an unstaged list with nothing changed" 3 SQ-8 "no staged blob"
new23 SQ-9; reviewed23; change23 src/stray.txt commit; dirty23
check23 "a differing list and a committed stray" 4 SQ-9 "  src/stray.txt"
check23 "the same without REVIEWED_RUN" 3 - "differs between"
new23 SQ-10; reviewed23; change23 src/stray.txt stage; dirty23
check23 "a differing list and a staged stray" 4 SQ-10 "FAIL LIST-UNDECLARED"
unstage23
check23 "an unstaged list and a staged stray" 4 SQ-10 "  src/stray.txt"
new23 SQ-11; reviewed23; change23 openspec/notes/stray.md commit; dirty23
check23 "a differing list and a stray under openspec/" 4 SQ-11 "  openspec/notes/stray.md"
new23 SQ-12; dirty23
check23 "a differing list and no verdicts" 4 SQ-12 "no readable reviewed commit"

# ---------------------------------------------------------------------
# Scenario 24: CON-352 -- every path that moved is listed: both names of a
# renamed file, a submodule move whatever .gitmodules says, and a listing that
# fails commits nothing. The same holds for the list's classification and for
# the comparison with the reviewed commit (CON-238).
# ---------------------------------------------------------------------
echo "Scenario 24: CON-352 -- renames, ignored submodules and a failed listing"

# fixture24: a branch on a base that holds lib.txt and a submodule `sub` with
# ignore = all. Sets B24 (the checkout) and CD24 (its change directory).
fixture24() {
  local base
  base="$(mktemp -d)"
  git init -q "$base/subrepo"
  git -C "$base/subrepo" -c user.email=t@t.com -c user.name=t commit -q --allow-empty -m one
  git init -q --bare "$base/remote.git"
  git clone -q "$base/remote.git" "$base/primary" 2>/dev/null
  seq 1 20 > "$base/primary/lib.txt"
  git -C "$base/primary" -c protocol.file.allow=always submodule --quiet add "$base/subrepo" sub 2>/dev/null
  git -C "$base/primary" config -f .gitmodules submodule.sub.ignore all
  commit_all "$base/primary" init
  git -C "$base/primary" branch -M main
  git -C "$base/primary" push -q origin main
  git clone -q "$base/remote.git" "$base/branch" 2>/dev/null
  B24="$base/branch"
  git -C "$B24" checkout -q -b feature origin/main
  git -C "$B24" config user.email t@t.com
  git -C "$B24" config user.name t
  CD24="openspec/changes/con-352-demo"
  mkdir -p "$B24/$CD24"
}
# declare24 <line...>: writes and commits the declaration.
declare24() {
  printf '%s\n' "$@" > "$B24/$CD24/changed-files.md"
  git -C "$B24" add -- "$CD24/changed-files.md"
  git -C "$B24" commit -q -m declare
}
run24() {
  BEFORE24="$(git -C "$B24" rev-parse HEAD)"
  OUT24="$("$@" "$SCRIPT" "$B24" origin main "CON-352 squash" "$CD24" 2>&1)"
  RC24=$?
}
refused24() { # <name> <needle>
  if [ "$RC24" -ne 0 ] && [ "$(git -C "$B24" rev-parse HEAD)" = "$BEFORE24" ] && grep -qF -- "$2" <<<"$OUT24"; then
    ok "$1"
  else
    bad "$1" "exit=$RC24 output=$OUT24"
  fi
}

fixture24
git -C "$B24" mv lib.txt "$CD24/lib.txt"
git -C "$B24" commit -q -m "move into the change folder"
declare24 "nothing else changed: \`$CD24/lib.txt\`"
run24 env
refused24 "24.1 a file moved into the change folder: the old name must be declared" "  lib.txt"

fixture24
git -C "$B24" mv lib.txt "$CD24/lib.txt"
git -C "$B24" commit -q -m "move into the change folder"
declare24 '- `lib.txt` — moved into the change folder'
run24 env
if [ "$RC24" -eq 0 ]; then ok "24.2 control: with the old name declared it squashes"; else bad "24.2 control: with the old name declared it squashes" "exit=$RC24 output=$OUT24"; fi

# The submodule moves to a new commit, staged and committed.
move_sub24() {
  git -C "$B24/sub" fetch -q 2>/dev/null || true
  git -C "$B24" update-index --cacheinfo "160000,$(git -C "$B24" rev-parse HEAD),sub"
  git -C "$B24" commit -q -m "move the submodule"
}
fixture24
move_sub24
echo "own work" > "$B24/own-file.txt"
git -C "$B24" add own-file.txt
git -C "$B24" commit -q -m work
declare24 '- `own-file.txt` — work'
run24 env
refused24 "24.3 a submodule move with ignore = all must be declared" "  sub"

fixture24
move_sub24
declare24 '- `sub` — the submodule'
run24 env
if [ "$RC24" -eq 0 ]; then ok "24.4 control: with the submodule declared it squashes"; else bad "24.4 control: with the submodule declared it squashes" "exit=$RC24 output=$OUT24"; fi

# A git whose staged listing fails without a word.
BIN24="$(mktemp -d)"
cat > "$BIN24/git" <<EOF
#!/usr/bin/env bash
case " \$* " in *" diff --cached "*"--name-only "*) exit 1 ;; esac
exec $(command -v git) "\$@"
EOF
chmod +x "$BIN24/git"
fixture24
echo "stray" > "$B24/stray.txt"
git -C "$B24" add stray.txt
git -C "$B24" commit -q -m stray
declare24 '- `other.txt` — work'
run24 env "PATH=$BIN24:$PATH"
refused24 "24.5 a staged listing that fails commits nothing" "could not list the staged files"

# The reviewed commit (REVIEWED_RUN): a rename or a submodule move after the
# reviews is no writing fault, and a comparison that fails counts as a change.
new23 SQ-13
echo lib > "$REPO23/lib.txt"
commit_all "$REPO23" "lib"
git -C "$REPO23" push -q origin main
git -C "$WT23" -c user.email=t@t.com -c user.name=t merge -q --no-edit main
reviewed23
check23 "control: nothing moved yet" 3 SQ-13
git -C "$WT23" mv lib.txt "$CD23/lib.txt"
commit_all "$WT23" "moved after review"
check23 "moved into the change folder after review: the old name is named as changed" 4 SQ-13 "  lib.txt"

# sub23 <ticket>: a reviewed submodule `zub` with ignore = all, then moved.
sub23() {
  local first
  new23 "$1"
  first="$(git -C "$WT23" rev-parse HEAD)"
  printf '[submodule "zub"]\n\tpath = zub\n\turl = ./zub\n\tignore = all\n' > "$WT23/.gitmodules"
  git -C "$WT23" add .gitmodules
  git -C "$WT23" update-index --add --cacheinfo "160000,$first,zub"
  git -C "$WT23" -c user.email=t@t.com -c user.name=t commit -q -m "add the submodule"
  printf -- '- `.gitmodules` — config\n- `src/*` — code\n- `zub` — submodule\n' > "$WT23/$CD23/changed-files.md"
  git -C "$WT23" add "$CD23/changed-files.md"
  git -C "$WT23" -c user.email=t@t.com -c user.name=t commit -q -m "list"
  reviewed23
  git -C "$WT23" update-index --cacheinfo "160000,$(git -C "$WT23" rev-parse HEAD),zub"
  git -C "$WT23" -c user.email=t@t.com -c user.name=t commit -q -m "move the submodule after review"
}
sub23 SQ-14
printf -- '- `.gitmodules` — config\n- `src/*` — code\n' > "$WT23/$CD23/changed-files.md"
git -C "$WT23" add "$CD23/changed-files.md"
git -C "$WT23" -c user.email=t@t.com -c user.name=t commit -q -m "list without the submodule"
check23 "a submodule moved after review, not listed" 4 SQ-14 "  zub"
sub23 SQ-15; dirty23
check23 "a differing list and a submodule moved after review" 4 SQ-15 "  zub"

# A comparison with the reviewed commit that fails.
cat > "$BIN24/git" <<EOF
#!/usr/bin/env bash
case " \$* " in *" diff-index "*) exit 128 ;; esac
exec $(command -v git) "\$@"
EOF
new23 SQ-16 src/stray.txt; reviewed23
OLDPATH24="$PATH"; PATH="$BIN24:$PATH"
check23 "a comparison that fails counts as changed" 4 SQ-16 "  src/stray.txt"
PATH="$OLDPATH24"

# ---------------------------------------------------------------------
echo ""
echo "squash-branch.test.sh: ${PASS} passed, ${FAIL} failed"
if [ "$FAIL" -gt 0 ]; then
  exit 1
fi
exit 0
