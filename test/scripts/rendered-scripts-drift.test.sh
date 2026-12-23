#!/usr/bin/env bash
# CON-172: the rendered self-hosted copies under scripts/concertino/ must
# not diverge from the core/scripts/ templates they are generated from.
#
# The byte comparison enumerates from core/scripts/** only (never from
# scripts/concertino/), so config-derived render products with no core
# counterpart (.concertino.env, speeds.json) are outside that comparison by
# construction rather than by exclusion list. CON-210: the one such product
# checked anyway, by name and by its own function (run_manifest_check), is
# the render manifest, .instrumentation-manifest.json. For each enumerated file: byte-compares its marked form (CON-137:
# what sync writes is the template plus its do-not-edit marker, built by
# lib/cli/marker.js, never re-implemented here) against its rendered
# counterpart, and separately (for .sh files) asserts the render is
# executable -- NOT that the two modes are equal, since
# lib/cli/emit.js:450 forces every rendered .sh to 0755 regardless of
# core's own mode (core/scripts/lib/git-child-env.sh is committed 644
# against a 755 render with an identical blob; a mode-equality gate would
# be red on arrival for that file with a remedy that cannot clear it).
#
# Missing counterparts are reported separately from content mismatches,
# and honour a narrow exemption list -- currently EMPTY -- that suppresses
# ONLY the missing-counterpart case, never a content mismatch.
# The exemption table is readable from the environment
# (RENDERED_SCRIPTS_DRIFT_EXEMPT_EXTRA, newline-separated relative paths)
# so the mechanism can be tested without editing this script.
set -uo pipefail

# CON-181: scope every mktemp/mktemp -d call in this file to a scratch
# TMPDIR removed on exit -- see test/scripts/lib/tmp-scratch.sh.
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"
trap con181_cleanup_scratch EXIT

export NO_COLOR=1
unset FORCE_COLOR

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
CORE="$ROOT/core/scripts"
RENDERED="$ROOT/scripts/concertino"

PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); echo "  ok   $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  FAIL $1"; echo "       $2"; }
check(){ if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected [$3] got [$2]"; fi; }
. "$ROOT/test/scripts/lib/assert.sh" || exit 1

# When sourced with RENDERED_SCRIPTS_DRIFT_SOURCE_ONLY=1 (used by the manual
# mutation-transcript runs against the real tree), define run_drift_check,
# run_manifest_check and CORE/RENDERED and return before running the test body
# below.
SOURCE_ONLY="${RENDERED_SCRIPTS_DRIFT_SOURCE_ONLY:-}"

# $1 = core scripts dir, $2 = output dir. Writes what sync would render from
# $1, through the same helper sync uses.
render_tree() {
  node -e '
    const path = require("path");
    const [root, src, dest] = process.argv.slice(1);
    const { copyMarked } = require(root + "/lib/cli/marker");
    const { listFilesRecursive } = require(root + "/lib/cli/shared");
    for (const f of listFilesRecursive(src)) copyMarked(path.join(src, f), path.join(dest, f), "core/scripts/" + f, false);
  ' "$ROOT" "$1" "$2"
}

echo "rendered-scripts-drift.test.sh (CON-172 rendered-script-drift-gate)"

# --- the check itself, as a reusable function --------------------------------
# $1 = core dir, $2 = rendered dir, $3 = extra exemption entries (newline-
# separated, optional). Prints the report and returns 0/1 on stdout via
# echo "RC=<n>" as the final line, so tests can drive it against scratch
# trees without forking a whole new process.
run_drift_check() {
  local core_dir="$1" rendered_dir="$2" extra_exempt="${3:-}"

  # Built-in exemption table: deliberately EMPTY. Every entry must carry a
  # written reason naming a tracked open question, and there is no such open
  # question right now -- CON-173 was resolved by rendering and committing
  # pricing-table.json and report-cost.sh rather than by exempting them.
  # Keep it empty: an exemption is a suppressed defect, so the bar for adding
  # one is a named, tracked, answerable question, not a convenience.
  local -A exempt=()
  if [ -n "$extra_exempt" ]; then
    while IFS= read -r line; do
      [ -z "$line" ] && continue
      exempt["$line"]="environment-supplied (test-only)"
    done <<< "$extra_exempt"
  fi

  local differs=() not_exec=() missing=()
  local rel expected_dir
  expected_dir="$(mktemp -d)"
  if ! render_tree "$core_dir" "$expected_dir"; then
    echo "rendered-scripts-drift: could not render $core_dir"
    return 1
  fi
  # A listing that fails is not an empty core with no drift (CON-217).
  local core_files
  if ! core_files="$(al_list_files "$core_dir")"; then
    echo "rendered-scripts-drift: could not list $core_dir"
    return 1
  fi
  while IFS= read -r rel; do
    [ -n "$rel" ] || continue
    local expected_file="$expected_dir/$rel"
    local rendered_file="$rendered_dir/$rel"
    if [ ! -e "$rendered_file" ]; then
      if [ -n "${exempt[$rel]+x}" ]; then
        continue
      fi
      missing+=("$rel")
      continue
    fi
    if ! cmp -s "$expected_file" "$rendered_file"; then
      differs+=("$rel")
    fi
    case "$rel" in
      *.sh)
        if [ ! -x "$rendered_file" ]; then
          not_exec+=("$rel")
        fi
        ;;
    esac
  done <<< "$core_files"

  local rc=0
  if [ "${#differs[@]}" -gt 0 ] || [ "${#not_exec[@]}" -gt 0 ] || [ "${#missing[@]}" -gt 0 ]; then
    rc=1
    echo "rendered-scripts-drift: scripts/concertino/ has drifted from core/scripts/"
    if [ "${#differs[@]}" -gt 0 ]; then
      echo "content differs:"
      printf '  %s\n' "${differs[@]}"
    fi
    if [ "${#not_exec[@]}" -gt 0 ]; then
      echo "not executable:"
      printf '  %s\n' "${not_exec[@]}"
    fi
    if [ "${#missing[@]}" -gt 0 ]; then
      echo "never rendered:"
      printf '  %s\n' "${missing[@]}"
    fi
    echo "remedy: run 'concertino sync' and commit the resulting render as its own reviewable diff. Do not hand-edit files under scripts/concertino/."
    echo "note: each marker carries the package.json version, so a version bump makes every file differ; re-render in the same commit as the bump."
  fi
  return "$rc"
}

# --- CON-210: the render manifest --------------------------------------------
# $1 = a repo root holding core/scripts/ and scripts/concertino/. Fails when
# git does not ignore the manifest or tracks it, and, when the file is there,
# on drift that nothing explains. Scripts that git has updated since the last
# sync (recorded hash = an earlier committed version) are only a NOTE: the
# manifest is gitignored, so every merge of a rendered script leaves it stale
# until the next sync.
run_manifest_check() {
  node - "$ROOT" "$1" <<'EOF'
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync, spawnSync } = require('child_process');
const [toolRoot, root] = process.argv.slice(2);
const { computeInstrumentationManifest, aggregateScriptDigest } = require(toolRoot + '/lib/cli/emit');
const { listFilesRecursive } = require(toolRoot + '/lib/cli/shared');

const DIR = 'scripts/concertino';
const MANIFEST = DIR + '/.instrumentation-manifest.json';
const SYNC = "run 'concertino sync' in the main checkout. In a worktree: concertino sync --config=<main checkout>/concertino.config.json --out=<worktree>";

// A git hook exports GIT_DIR and friends, which beat cwd discovery.
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
const opts = { cwd: root, env, maxBuffer: 256 * 1024 * 1024 };
const git = (...args) => execFileSync('git', args, opts);

const problems = [];
const notes = [];

const ignored = spawnSync('git', ['check-ignore', '-q', '--no-index', MANIFEST], opts);
if (ignored.status === 1) problems.push('git does not ignore it (restore its .gitignore entry)');
else if (ignored.status !== 0) problems.push('git check-ignore could not run');
if (git('ls-files', '--', MANIFEST).length) problems.push('git tracks it (git rm --cached it)');

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
// True when `hash` is that of any version of the script committed in any ref.
const versions = new Map();
function committed(rel, hash) {
  if (!versions.has(rel)) {
    const raw = git('log', '--all', '-m', '--full-history', '--no-renames', '--format=',
      '--raw', '--no-abbrev', '--', ':(literal)' + DIR + '/' + rel).toString();
    const blobs = new Set(raw.split('\n').filter((l) => l.startsWith(':'))
      .map((l) => l.split(/\s+/)[3]).filter((b) => !/^0+$/.test(b)));
    versions.set(rel, new Set([...blobs].map((b) => sha256(git('cat-file', 'blob', b)))));
  }
  return versions.get(rel).has(hash);
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
function checkContent(manifest) {
  if (!isObject(manifest) || !isObject(manifest.files) || typeof manifest.digest !== 'string'
      || !Array.isArray(manifest.rendered) || !manifest.rendered.every((p) => typeof p === 'string')) {
    problems.push('it lacks a `files` object, a `digest` string or a `rendered` list of paths');
    return;
  }
  const { files, digest, rendered } = manifest;
  if (digest !== aggregateScriptDigest(files)) problems.push('`digest` is not the aggregate of its `files`');

  const onDisk = computeInstrumentationManifest(path.join(root, DIR)).files;
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  for (const [rel, hash] of Object.entries(files)) {
    if (onDisk[rel] === hash) continue;
    if (!committed(rel, hash)) {
      problems.push(rel + ': recorded hash matches neither the file on disk nor any committed version');
    } else if (has(onDisk, rel)) {
      notes.push(rel + ' (changed since the last sync)');
    }
  }
  for (const [rel, hash] of Object.entries(onDisk)) {
    if (has(files, rel)) continue;
    if (committed(rel, hash)) notes.push(rel + ' (not yet recorded)');
    else problems.push(rel + ': on disk but neither recorded nor committed with this content');
  }

  const listed = new Set(rendered);
  if (!listed.has(MANIFEST)) problems.push('`rendered` omits the manifest itself');
  const tracked = new Set(git('ls-files', '-z', '--', DIR).toString().split('\0'));
  for (const f of listFilesRecursive(path.join(root, 'core', 'scripts'))) {
    const p = DIR + '/' + f;
    if (!tracked.has(p) && !listed.has(p)) {
      problems.push('`rendered` omits ' + p + ', which git does not track, so no worktree would receive it');
    }
  }
  for (const p of rendered) {
    let isFile = false;
    try { isFile = fs.statSync(path.join(root, p)).isFile(); } catch (_) { /* absent */ }
    if (!isFile) problems.push('`rendered` lists ' + p + ', which does not exist');
  }
}

if (!fs.existsSync(path.join(root, MANIFEST))) {
  console.log('rendered-scripts-drift: ' + MANIFEST + ' is absent: content checks skipped');
} else {
  let manifest;
  let parsed = false;
  try {
    manifest = JSON.parse(fs.readFileSync(path.join(root, MANIFEST), 'utf8'));
    parsed = true;
  } catch (e) {
    problems.push('it does not parse: ' + e.message);
  }
  if (parsed) checkContent(manifest);
}

if (notes.length) {
  console.log('NOTE: ' + MANIFEST + ' is older than these scripts (expected after git updates them without a sync):');
  for (const n of notes) console.log('  ' + n);
  console.log('to refresh it: ' + SYNC + '.');
}
if (problems.length) {
  console.log('rendered-scripts-drift: ' + MANIFEST + ' has unexpected drift');
  for (const p of problems) console.log('  ' + p);
  console.log('remedy: ' + SYNC + '; a problem inherited from the main checkout is cleared by syncing the main checkout. The manifest is gitignored: do not commit it.');
  process.exit(1);
}
EOF
}

if [ -n "$SOURCE_ONLY" ]; then
  return 0 2>/dev/null || exit 0
fi

# =============================================================================
# 1. Green on the real, unmutated tree. NOT sufficient evidence alone -- see
#    the mutation checks below, which is why this repo's own npm test run
#    isn't cited as proof by itself.
# =============================================================================
echo
echo "-- against the real repo tree (informational; not proof by itself) --"
if run_drift_check "$CORE" "$RENDERED"; then
  ok "1.1 real tree: drift check exits zero"
else
  bad "1.1 real tree: drift check exits zero" "the real tree has unresolved drift -- see output above"
fi

# =============================================================================
# 2. Mutation coverage against scratch trees, so the property under test is
#    demonstrated rather than merely asserted, and no owner-protected path
#    in the main checkout is ever touched.
# =============================================================================
new_scratch_trees() {
  local d; d="$(mktemp -d)"
  mkdir -p "$d/core" "$d/rendered/lib"
  cat > "$d/core/a.sh" <<'EOF'
#!/usr/bin/env bash
echo a
EOF
  chmod 755 "$d/core/a.sh"

  cat > "$d/core/README.md" <<'EOF'
readme
EOF
  render_tree "$d/core" "$d/rendered"

  printf '%s' "$d"
}

# --- 2.1 content mismatch on a rendered copy ---------------------------------
D="$(new_scratch_trees)"
run_drift_check "$D/core" "$D/rendered" >/dev/null
check "2.1 scratch: clean trees, drift check exits zero" "$?" "0"

printf 'X' >> "$D/rendered/a.sh"
OUT="$(run_drift_check "$D/core" "$D/rendered")"; RC=$?
check "2.2 mutated rendered copy: exits non-zero" "$RC" "1"
case "$OUT" in
  *"content differs:"*"a.sh"*) ok "2.3 mutated rendered copy: reported under content differs" ;;
  *) bad "2.3 mutated rendered copy: reported under content differs" "$OUT" ;;
esac
# restore
render_tree "$D/core" "$D/rendered"
run_drift_check "$D/core" "$D/rendered" >/dev/null
check "2.4 restored rendered copy: green again" "$?" "0"
# CON-137: a copy without its marker is drift too.
cp "$D/core/a.sh" "$D/rendered/a.sh"
run_drift_check "$D/core" "$D/rendered" >/dev/null
check "2.4b unmarked copy of the template: exits non-zero" "$?" "1"
rm -rf "$D"

# --- 2.5 non-executable render, content matches ------------------------------
D="$(new_scratch_trees)"
chmod 644 "$D/rendered/a.sh"
OUT="$(run_drift_check "$D/core" "$D/rendered")"; RC=$?
check "2.5 non-executable render (content matches): exits non-zero" "$RC" "1"
case "$OUT" in
  *"not executable:"*"a.sh"*) ok "2.6 non-executable render: reported under not executable" ;;
  *) bad "2.6 non-executable render: reported under not executable" "$OUT" ;;
esac
case "$OUT" in
  *"content differs:"*"a.sh"*) bad "2.7 non-executable render: NOT also reported as content differs" "$OUT" ;;
  *) ok "2.7 non-executable render: NOT also reported as content differs" ;;
esac
chmod 755 "$D/rendered/a.sh"
run_drift_check "$D/core" "$D/rendered" >/dev/null
check "2.8 restored executable bit: green again" "$?" "0"
rm -rf "$D"

# --- 2.9 mode-inequality-but-executable is NOT reported (the real-world
#     git-child-env.sh case: core 644, render 755, identical blob) -----------
D="$(new_scratch_trees)"
chmod 644 "$D/core/a.sh"
chmod 755 "$D/rendered/a.sh"
run_drift_check "$D/core" "$D/rendered" >/dev/null
check "2.9 core non-executable, render executable, same content: not reported (green)" "$?" "0"
rm -rf "$D"

# --- 2.10 missing counterpart, no exemption ----------------------------------
D="$(new_scratch_trees)"
cat > "$D/core/never-rendered.sh" <<'EOF'
#!/usr/bin/env bash
echo new
EOF
chmod 755 "$D/core/never-rendered.sh"
OUT="$(run_drift_check "$D/core" "$D/rendered")"; RC=$?
check "2.11 unrendered core file, no exemption: exits non-zero" "$RC" "1"
case "$OUT" in
  *"never rendered:"*"never-rendered.sh"*) ok "2.12 unrendered core file: reported under never rendered" ;;
  *) bad "2.12 unrendered core file: reported under never rendered" "$OUT" ;;
esac
rm -f "$D/core/never-rendered.sh"
run_drift_check "$D/core" "$D/rendered" >/dev/null
check "2.13 removed the throwaway file: green again" "$?" "0"
rm -rf "$D"

# --- 2.14 an exemption suppresses the missing case ---------------------------
#     Driven by a synthetic env-supplied entry, not by the built-in table,
#     which is empty by design. This keeps the mechanism under test without
#     requiring a real suppressed defect to exist for the test to mean
#     anything -- and it stays honest if the built-in table is ever repopulated.
D="$(new_scratch_trees)"
cat > "$D/core/only-in-core.json" <<'EOF'
{}
EOF
run_drift_check "$D/core" "$D/rendered" >/dev/null
check "2.15a unexempt file, no rendered counterpart: red (the exemption is load-bearing)" "$?" "1"
run_drift_check "$D/core" "$D/rendered" "only-in-core.json" >/dev/null
check "2.15b same file, exempted: green" "$?" "0"
rm -rf "$D"

# --- 2.16 exemption does NOT suppress a content mismatch (via a synthetic
#     env-supplied entry over an ordinary rendered file) --------------------
D="$(new_scratch_trees)"
printf 'X' >> "$D/rendered/a.sh"
OUT="$(run_drift_check "$D/core" "$D/rendered" "a.sh")"; RC=$?
check "2.17 synthetic exemption over a mutated rendered file: still exits non-zero" "$RC" "1"
case "$OUT" in
  *"content differs:"*"a.sh"*) ok "2.18 synthetic exemption cannot suppress a content mismatch" ;;
  *) bad "2.18 synthetic exemption cannot suppress a content mismatch" "$OUT" ;;
esac
rm -rf "$D"

# --- 2.19 the remedy is named, and no hand-edit of scripts/concertino/ is
#     suggested ---------------------------------------------------------------
D="$(new_scratch_trees)"
printf 'X' >> "$D/rendered/a.sh"
OUT="$(run_drift_check "$D/core" "$D/rendered")"
case "$OUT" in
  *"concertino sync"*"reviewable diff"*) ok "2.20 failure output names 'concertino sync' and a reviewable diff as the remedy" ;;
  *) bad "2.20 failure output names 'concertino sync' and a reviewable diff as the remedy" "$OUT" ;;
esac
case "$OUT" in
  *"Do not hand-edit files under scripts/concertino/"*) ok "2.21 failure output does not invite a hand-edit of scripts/concertino/" ;;
  *) bad "2.21 failure output does not invite a hand-edit of scripts/concertino/" "$OUT" ;;
esac
rm -rf "$D"

# =============================================================================
# 3. CON-210: the render manifest.
# =============================================================================
echo
echo "-- the render manifest: real repo tree --"
if run_manifest_check "$ROOT"; then
  ok "3.1 real tree: manifest check exits zero"
else
  bad "3.1 real tree: manifest check exits zero" "see output above"
fi

. "$CORE/lib/git-child-env.sh"
MANIFEST_REL="scripts/concertino/.instrumentation-manifest.json"

# git in a scratch repo, with an inline identity and no hooks or signing.
sgit() {
  git_child -C "$D" -c user.name=t -c user.email=t@example.invalid \
    -c core.hooksPath=/dev/null -c commit.gpgsign=false "$@"
}
commit_all() { sgit add -A && sgit commit -qm "$1"; }

# Writes the manifest with sync's own writer, listing every rendered script.
write_manifest() {
  node -e '
    const path = require("path");
    const [root, d] = process.argv.slice(1);
    const { listFilesRecursive } = require(root + "/lib/cli/shared");
    const dir = path.join(d, "scripts", "concertino");
    const rendered = listFilesRecursive(dir).filter((f) => !f.startsWith(".")).map((f) => path.join(dir, f));
    require(root + "/lib/cli/emit").writeRenderManifest(d, rendered);
  ' "$ROOT" "$D" >/dev/null
}

# Edits the manifest in place: $1 is a JS statement over `m`.
edit_manifest() {
  node -e '
    const fs = require("fs");
    const [file, stmt] = process.argv.slice(1);
    const m = JSON.parse(fs.readFileSync(file, "utf8"));
    new Function("m", stmt)(m);
    fs.writeFileSync(file, JSON.stringify(m));
  ' "$D/$MANIFEST_REL" "$1"
}

# A committed, freshly synced scratch repo in $D. ign.sh is rendered but
# gitignored, so only the `rendered` list can carry it to a worktree.
new_manifest_repo() {
  D="$(mktemp -d)"
  mkdir -p "$D/core/scripts/lib"
  printf '#!/usr/bin/env bash\necho a\n' > "$D/core/scripts/a.sh"
  printf '#!/usr/bin/env bash\necho b\n' > "$D/core/scripts/lib/b.sh"
  printf '#!/usr/bin/env bash\necho ign\n' > "$D/core/scripts/ign.sh"
  render_tree "$D/core/scripts" "$D/scripts/concertino"
  printf '%s\nscripts/concertino/ign.sh\n' "$MANIFEST_REL" > "$D/.gitignore"
  git_child -C "$D" init -q
  git_child -C "$D" config core.excludesFile /dev/null
  commit_all initial
  write_manifest
}

# $1 = label, $2 = expected exit status, then fragments the output must hold.
expect_manifest() {
  local label="$1" want="$2" out rc frag
  shift 2
  out="$(run_manifest_check "$D" 2>&1)"; rc=$?
  if [ "$rc" != "$want" ]; then
    bad "$label" "expected exit $want got $rc: $out"; return
  fi
  for frag in "$@"; do
    case "$out" in
      *"$frag"*) ;;
      *) bad "$label" "output lacks [$frag]: $out"; return ;;
    esac
  done
  ok "$label"
}

# Green cases must also be silent: no NOTE, no drift report.
expect_silent() {
  local out rc
  out="$(run_manifest_check "$D" 2>&1)"; rc=$?
  check "$1" "$rc:$out" "0:"
}

echo
echo "-- the render manifest: scratch repositories --"

new_manifest_repo
expect_silent "3.2 freshly synced repo: green and silent"
rm -f "$D/$MANIFEST_REL"
expect_manifest "3.3 no manifest: content checks reported as skipped" 0 "is absent: content checks skipped"
rm -rf "$D"

new_manifest_repo
printf 'scripts/concertino/ign.sh\n' > "$D/.gitignore"
expect_manifest "3.4 manifest not ignored: fails" 1 "$MANIFEST_REL" "git does not ignore it"
rm -f "$D/$MANIFEST_REL"
expect_manifest "3.5 not ignored and absent: still fails" 1 "git does not ignore it" "content checks skipped"
rm -rf "$D"

new_manifest_repo
sgit add -f "$MANIFEST_REL"
expect_manifest "3.6 manifest tracked: fails" 1 "$MANIFEST_REL" "git tracks it"
rm -rf "$D"

new_manifest_repo
printf '{ not json' > "$D/$MANIFEST_REL"
expect_manifest "3.7 unparseable manifest: fails" 1 "$MANIFEST_REL" "it does not parse"
for key in files digest rendered; do
  write_manifest
  edit_manifest "delete m.$key"
  expect_manifest "3.8 manifest without $key: fails" 1 "it lacks a"
done
write_manifest
edit_manifest 'm.digest = "0".repeat(64)'
expect_manifest "3.9 digest not the aggregate of files: fails" 1 '`digest` is not the aggregate'
rm -rf "$D"

# A hash nothing explains: sync over an uncommitted patch, then lose the patch.
new_manifest_repo
cp "$D/scripts/concertino/lib/b.sh" "$D/saved"
printf 'echo patched\n' >> "$D/scripts/concertino/lib/b.sh"
write_manifest
mv "$D/saved" "$D/scripts/concertino/lib/b.sh"
expect_manifest "3.10 unexplained recorded hash: fails, naming file and remedy" 1 \
  "$MANIFEST_REL has unexpected drift" \
  "lib/b.sh: recorded hash matches neither" \
  "remedy: run 'concertino sync' in the main checkout" \
  "--config=<main checkout>/concertino.config.json --out=<worktree>" \
  "cleared by syncing the main checkout" \
  "do not commit it"
rm -rf "$D"

new_manifest_repo
printf 'echo gone\n' > "$D/scripts/concertino/gone.sh"
write_manifest
rm "$D/scripts/concertino/gone.sh"
expect_manifest "3.11 recorded, uncommitted hash for no file on disk: fails" 1 "gone.sh: recorded hash matches neither"
rm -rf "$D"

new_manifest_repo
printf 'echo extra\n' > "$D/scripts/concertino/extra.sh"
expect_manifest "3.12 unrecorded, uncommitted script: fails" 1 "extra.sh: on disk but neither recorded nor committed"
rm -rf "$D"

new_manifest_repo
edit_manifest "m.rendered = m.rendered.filter((p) => p !== '$MANIFEST_REL')"
expect_manifest "3.13 rendered omits the manifest: fails" 1 '`rendered` omits the manifest itself'
write_manifest
edit_manifest 'm.rendered = m.rendered.filter((p) => !p.endsWith("/ign.sh"))'
expect_manifest "3.14 rendered omits an untracked core render: fails" 1 '`rendered` omits scripts/concertino/ign.sh'
write_manifest
edit_manifest 'm.rendered = m.rendered.filter((p) => !p.endsWith("/a.sh"))'
expect_silent "3.15 rendered omits a tracked core render: green"
write_manifest
edit_manifest 'm.rendered.push("AGENTS.md")'
expect_manifest "3.16 rendered lists an absent path: fails" 1 '`rendered` lists AGENTS.md, which does not exist'
rm -rf "$D"

# Expected staleness: git moves a script on without a sync.
new_manifest_repo
printf 'echo newer\n' >> "$D/scripts/concertino/a.sh"
commit_all newer
expect_manifest "3.17 script updated by git: note, green" 0 \
  "NOTE: $MANIFEST_REL" "a.sh (changed since the last sync)" "concertino sync" "--out=<worktree>"
rm -rf "$D"

new_manifest_repo
printf 'echo added\n' > "$D/scripts/concertino/added.sh"
commit_all added
expect_manifest "3.18 committed script not yet recorded: note, green" 0 \
  "NOTE: $MANIFEST_REL" "added.sh (not yet recorded)"
rm -rf "$D"

# The recorded version is committed only on a ref this checkout is not on.
new_manifest_repo
sgit checkout -q -b ahead
printf 'echo ahead\n' >> "$D/scripts/concertino/a.sh"
commit_all ahead
write_manifest
sgit checkout -q -
expect_manifest "3.19 recorded version committed only on another ref: note, green" 0 \
  "a.sh (changed since the last sync)"
rm -rf "$D"

new_manifest_repo
sgit rm -q scripts/concertino/a.sh
commit_all delete
expect_manifest "3.20 rendered script deleted by git: fails on the listed path" 1 \
  '`rendered` lists scripts/concertino/a.sh, which does not exist'
rm -rf "$D"

echo
echo "  $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
