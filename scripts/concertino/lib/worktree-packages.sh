# concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/lib/worktree-packages.sh (the next sync overwrites local edits)
# shellcheck shell=bash
# CON-351: how a delivery worktree gets the packages of the folders
# CONCERTINO_LINK_MODULES names. Sourced by setup-worktree.sh, stack.sh and
# assert-phase.sh; works with and without `set -e`.
#
# A folder M (parent P) is an npm folder when P has a package.json and an npm
# lock file. Before M is populated a marker is written into the worktree's git
# directory, and it is removed only after success, so a killed or failed install
# is redone by the next setup, and `assert-phase.sh setup` fails until then.
# A marker holds two lines: M, then `install` (M may be half written) or
# `missing` (M could not be installed at all; nothing of it was written).

PKG_LIB_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck disable=SC1091
source "${PKG_LIB_DIR}/git-child-env.sh"
# shellcheck disable=SC1091
source "${PKG_LIB_DIR}/now-ms.sh"

# pkg_named: the named folders, one per line, without `./` or a trailing `/`.
pkg_named() {
  local m
  for m in ${CONCERTINO_LINK_MODULES:-}; do
    while [[ "$m" == ./* ]]; do m="${m#./}"; done
    while [[ "$m" == */ ]]; do m="${m%/}"; done
    [ -n "$m" ] && printf '%s\n' "$m"
  done
  return 0
}
pkg_is_named() { grep -qxF -- "$1" <<< "$(pkg_named)"; }

# pkg_safe <M>: a relative path with no `.` or `..` in it.
pkg_safe() { case "/$1/" in *//*|*/../*|*/./*) return 1 ;; esac; }

# pkg_lock <dir>: its npm lock file; a shrinkwrap wins, as it does for npm.
pkg_lock() {
  local f
  for f in npm-shrinkwrap.json package-lock.json; do
    [ -f "$1/$f" ] && { printf '%s' "$1/$f"; return 0; }
  done
  return 1
}

pkg_is_npm() { # <worktree> <M>
  local p; p="$(dirname "$2")"
  pkg_safe "$2" && [ -f "$1/$p/package.json" ] && pkg_lock "$1/$p" >/dev/null
}

# pkg_lists <lock file>: false only when it lists no package.
pkg_lists() {
  local rc=0
  node "${PKG_LIB_DIR}/installed-tree.cjs" lists "$1" || rc=$?
  [ "$rc" -ne 3 ]
}

# --- markers -------------------------------------------------------------------
pkg_marker_dir() { # <worktree>
  local d
  d="$(git_child -C "$1" rev-parse --absolute-git-dir 2>/dev/null)" || return 1
  printf '%s/concertino-installs' "$d"
}
pkg_marker() { # <worktree> <M>
  local d
  d="$(pkg_marker_dir "$1")" || return 1
  printf '%s/%s' "$d" "$(printf '%s' "$2" | git_child hash-object --stdin)"
}
pkg_mark() { # <worktree> <M> <install|missing>
  local f
  f="$(pkg_marker "$1" "$2")" && mkdir -p "$(dirname "$f")" && printf '%s\n%s\n' "$2" "$3" > "$f"
}
pkg_marker_kind() { # <worktree> <M>: empty when none is pending
  local f
  f="$(pkg_marker "$1" "$2")" && [ -f "$f" ] && sed -n 2p "$f"
  return 0
}
pkg_unmark() { local f; f="$(pkg_marker "$1" "$2")" && rm -f "$f"; return 0; }
pkg_pending() { # <worktree>: `<kind> <M>` per marker
  local d f
  d="$(pkg_marker_dir "$1")" || return 0
  for f in "$d"/*; do
    [ -f "$f" ] && printf '%s %s\n' "$(sed -n 2p "$f")" "$(sed -n 1p "$f")"
  done
  return 0
}

# pkg_remove <worktree> <M>: removes M inside the worktree. A link is removed,
# never followed, and nothing is removed through a parent that leads outside.
pkg_remove() {
  local t="$1/$2" parent root
  [ -e "$t" ] || [ -L "$t" ] || return 0
  pkg_safe "$2" || return 1
  parent="$(cd "$(dirname "$t")" && pwd -P)" && root="$(cd "$1" && pwd -P)" || return 1
  case "${parent}/" in "${root}/"*) ;; *) return 1 ;; esac
  if [ -L "$t" ]; then rm -f "$t"; else rm -rf "${t:?}"; fi
}

# pkg_clear_stale <worktree>: a marker whose folder is no longer named, or is no
# longer an npm folder, can never be redone. Its partial folder and it go.
pkg_clear_stale() {
  local kind m
  while read -r kind m; do
    [ -n "$m" ] || continue
    if pkg_is_named "$m"; then
      # A `missing` marker of a named folder is judged again by the caller.
      [ "$kind" = install ] || continue
      pkg_is_npm "$1" "$m" && continue
    fi
    if [ "$kind" = install ] && ! pkg_remove "$1" "$m"; then
      echo "note: ${m} was not removed: it leads outside the worktree" >&2
    fi
    pkg_unmark "$1" "$m"
    echo "note: dropped the unfinished install of ${m}: it is no longer a named npm folder" >&2
  done <<< "$(pkg_pending "$1")"
  return 0
}

# pkg_install <main checkout> <worktree> <M> <label>: populates an absent M,
# from the main checkout when its installed tree is the lock file's, else with
# `npm ci`. Returns 1, with M removed and its marker pending, on failure.
pkg_install() {
  local root="$1" wt="$2" m="$3" label="$4" p lock main_lock how="npm ci" start ms
  local common log backup reason="" hint
  p="$(dirname "$m")"
  lock="$(pkg_lock "${wt}/${p}")" || { echo "FAIL no npm lock file for ${m}" >&2; return 1; }
  start="$(now_ms)"
  pkg_mark "$wt" "$m" install || { echo "FAIL could not mark the install of ${m}" >&2; return 1; }

  # A hardlink copy, not a link: `npm ci` in the worktree would recurse a link
  # and wipe the main checkout's packages.
  if [ -d "${root}/${m}" ] && [ ! -L "${root}/${m}" ] && main_lock="$(pkg_lock "${root}/${p}")" \
    && cmp -s "$main_lock" "$lock" \
    && { [ "$(basename "$m")" != node_modules ] || node "${PKG_LIB_DIR}/installed-tree.cjs" check "${root}/${p}" "$lock"; }; then
    if cp -al "${root}/${m}" "${wt}/${m}" 2>/dev/null; then
      how=copied
    else
      echo "note: hardlink copy of ${m} failed (cross-filesystem?): using npm ci" >&2
      pkg_remove "$wt" "$m" || { echo "FAIL could not remove the partial ${m}" >&2; return 1; }
    fi
  fi

  if [ "$how" != copied ]; then
    # Under the common git directory: never committed, and it outlives a
    # worktree that stack.sh removes.
    common="$(cd "$wt" && cd "$(git_child rev-parse --git-common-dir)" && pwd)" || return 1
    log="${common}/concertino-install-logs/${label}-${m//\//_}.log"
    backup="${log}.lock"
    mkdir -p "$(dirname "$log")" && cp "$lock" "$backup" || { echo "FAIL could not prepare the install of ${m}" >&2; return 1; }
    # `npm ci` runs package scripts: GIT_* is stripped, as for the hooks.
    ( cd "${wt}/${p}" && { unset -v $(compgen -v GIT_ 2>/dev/null) 2>/dev/null || true; } && npm ci ) > "$log" 2>&1 < /dev/null \
      || reason="npm ci failed for ${m}"
    if ! cmp -s "$backup" "$lock"; then
      cp "$backup" "$lock"
      reason="${reason:-npm ci failed for ${m}: it changed the lock file (restored)}"
    fi
    rm -f "$backup"
    if [ -z "$reason" ] && [ "$(basename "$m")" = node_modules ] && [ ! -d "${wt}/${m}" ]; then
      ms=0; node "${PKG_LIB_DIR}/installed-tree.cjs" required "$lock" || ms=$?
      [ "$ms" -eq 3 ] || reason="npm ci failed for ${m}: it left no ${m}"
    fi
    if [ -n "$reason" ]; then
      pkg_remove "$wt" "$m" || echo "FAIL could not remove the partial ${m}" >&2
      hint="Fix the cause and run it again, or remove ${m} from worktree.linkModules"
      if [ -n "$(pkg_other_lock "${wt}/${p}")" ]; then
        hint="${p} also has $(pkg_other_lock "${wt}/${p}"): remove ${m} from worktree.linkModules, or delete the leftover npm lock file"
      fi
      echo "FAIL ${reason} (log: ${log}). ${hint}" >&2
      return 1
    fi
  fi

  pkg_unmark "$wt" "$m"
  ms=$(( $(now_ms) - start ))
  echo "note: installed ${m} (${how}) in $(( ms / 1000 )).$(( ms % 1000 / 100 ))s" >&2
}

# pkg_other_lock <dir>: a lock file of another package manager there, if any.
pkg_other_lock() {
  local f
  for f in yarn.lock pnpm-lock.yaml bun.lock bun.lockb; do
    [ -f "$1/$f" ] && { printf '%s' "$f"; return 0; }
  done
  return 0
}

# pkg_present <worktree> <M> [lock file]: whether M counts as installed. A
# node_modules with no entry but dot ones (a tool's `.cache`, `.vite`) does not,
# unless the lock file given requires no package: Node still borrows the main
# checkout's packages from above it.
pkg_present() {
  local t="$1/$2" lock="${3:-}" e rc=0
  [ -e "$t" ] || [ -L "$t" ] || return 1
  [ "$(basename "$2")" = node_modules ] || return 0
  for e in "$t"/*; do
    [ -e "$e" ] || [ -L "$e" ] && return 0
  done
  [ -n "$lock" ] || return 1
  node "${PKG_LIB_DIR}/installed-tree.cjs" required "$lock" || rc=$?
  [ "$rc" -eq 3 ]
}

# pkg_populate <main checkout> <worktree> <M> <label>: one named folder at setup.
pkg_populate() {
  local m="$3" p
  p="$(dirname "$m")"
  if ! pkg_is_npm "$2" "$m"; then
    echo "note: ${m} is not an npm folder (no package.json with an npm lock file): nothing copied or installed" >&2
    return 0
  fi
  if [ "$(pkg_marker_kind "$2" "$m")" = install ]; then
    echo "note: the earlier install of ${m} did not finish: doing it again" >&2
    pkg_remove "$2" "$m" || { echo "FAIL could not remove the partial ${m}" >&2; return 1; }
  elif pkg_present "$2" "$m" "$(pkg_lock "$2/$p")"; then
    pkg_unmark "$2" "$m"
    echo "note: ${m} already present in worktree: nothing installed" >&2
    return 0
  elif [ -e "$2/$m" ] || [ -L "$2/$m" ]; then
    echo "note: ${m} holds no package (dot entries only): replacing it" >&2
    # Removed first, or `cp -al` would copy into it.
    pkg_remove "$2" "$m" || { echo "FAIL could not remove ${m}, which holds no package" >&2; return 1; }
  fi
  if [ "$(basename "$m")" = node_modules ] && ! pkg_lists "$(pkg_lock "$2/$p")"; then
    pkg_unmark "$2" "$m"
    echo "note: ${m}: the lock file lists no packages, nothing to install" >&2
    return 0
  fi
  pkg_install "$@"
}

# pkg_missing <worktree> <M>: true when M is a node_modules that declares
# packages, is not present, and no package manager has a lock file for it.
pkg_missing() {
  local wt="$1" m="$2" d
  pkg_safe "$m" && [ "$(basename "$m")" = node_modules ] || return 1
  pkg_present "$wt" "$m" && return 1
  d="$(dirname "$m")"
  node -e '
    const c = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
    const has = (o) => o && Object.keys(o).length > 0;
    process.exit(has(c.dependencies) || has(c.devDependencies) ? 0 : 1);
  ' "${wt}/${d}/package.json" 2>/dev/null || return 1
  while :; do
    pkg_lock "${wt}/${d}" >/dev/null && return 1
    [ -z "$(pkg_other_lock "${wt}/${d}")" ] || return 1
    [ "$d" = . ] && return 0
    d="$(dirname "$d")"
  done
}
