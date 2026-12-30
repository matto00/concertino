# concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/lib/ticket-state.sh (the next sync overwrites local edits)
# ticket-state.sh — shared by set-ticket-state.sh and cleanup.sh (CON-232).
#
# Sourced, never executed. Holds the one definition of three things:
#   - the per-repository lock around ticket-state writes;
#   - "clean" (a checkout whose only tracked differences are pending state
#     writes);
#   - a ticket-state commit, and how to replay a range of them.
#
# Every function returns non-zero on any doubt, and checks each step itself:
# callers use them in `if`/`||` positions, where `set -e` does not apply.
# Callers have already stripped repo-locating GIT_* variables, so plain
# `git -C` is used (git_child would also strip the GIT_INDEX_FILE and
# GIT_AUTHOR_* that ts_replay sets on purpose).

# The canonical ticket shape (guarded by test/scripts/ticket-pattern.test.sh).
TS_ID_RE='^[A-Za-z#][A-Za-z0-9_-]*[0-9]$'

TS_LOCK_FILE=""

# _ts_lock_create FILE: create FILE, failing if it is already there, in one
# step. bash's own noclobber redirect opens with O_EXCL. Not `mkdir`: uutils
# mkdir 0.10.0 (Ubuntu 26.04) checks and then creates, and succeeds when another
# process got in between, so two writers both held the lock. The subshell keeps
# noclobber local.
_ts_lock_create() {
  ( set -C; : > "$1" ) 2>/dev/null
}

# ts_lock_acquire DIR: take the lock shared by every worktree of the
# repository containing DIR. A lock file, not flock (absent on macOS). Waits a
# bounded time and never steals: a leftover lock is reported with its path.
# The caller installs the EXIT trap that runs ts_lock_release.
ts_lock_acquire() {
  local common lock wait deadline missing=0
  common="$(git -C "$1" rev-parse --path-format=absolute --git-common-dir 2>/dev/null)" || {
    echo "ticket-state: cannot find the git directory of $1" >&2
    return 1
  }
  lock="${common}/concertino-ticket-state.lock"
  wait="${CONCERTINO_TICKET_LOCK_WAIT_SEC:-120}"
  case "$wait" in ''|*[!0-9]*) wait=120 ;; esac
  deadline=$(( SECONDS + wait ))
  while ! _ts_lock_create "$lock"; do
    if [ -e "$lock" ]; then
      missing=0
    else
      # Either released just now, or it cannot be created at all.
      missing=$(( missing + 1 ))
      if [ "$missing" -ge 20 ]; then
        echo "ticket-state: cannot create the lock ${lock}" >&2
        return 1
      fi
    fi
    if [ "$SECONDS" -ge "$deadline" ]; then
      echo "ticket-state: lock still held after ${wait}s: ${lock} — if no ticket-state write or cleanup is running, remove it by hand" >&2
      return 1
    fi
    sleep 0.1
  done
  TS_LOCK_FILE="$lock"
}

ts_lock_release() {
  if [ -n "$TS_LOCK_FILE" ]; then
    rm -f "$TS_LOCK_FILE" 2>/dev/null || true
    TS_LOCK_FILE=""
  fi
  return 0
}

# ts_only_state_line_differs OLD NEW: the two files are identical except for
# the frontmatter `state:` line.
ts_only_state_line_differs() {
  awk '
    FNR == NR { old[FNR] = $0; n = FNR; next }
    {
      m = FNR
      if (FNR == 1) {
        if ($0 !~ /^---\r?$/ || old[1] != $0) bad = 1
        fm = 1
        next
      }
      closing = (fm && $0 ~ /^---\r?$/)
      if ($0 != old[FNR]) {
        if (fm && !closing && $0 ~ /^state:/ && old[FNR] ~ /^state:/) changed++
        else bad = 1
      }
      if (closing) { fm = 0; closed = 1 }
    }
    END { exit (bad || !closed || m != n || changed != 1) ? 1 : 0 }
  ' "$1" "$2"
}

# _ts_modified_in_place RAW: every `--raw` diff line is a content change of an
# existing file with the same mode.
_ts_modified_in_place() {
  local old new a b status rest
  while read -r old new a b status rest; do
    [ -n "$old" ] || continue
    [ "${old#:}" = "$new" ] && [ "$status" = "M" ] || return 1
  done <<< "$1"
}

# ts_is_pending_state_write TOP PATH: PATH (relative to the work tree TOP) is a
# tracked file whose entire difference from HEAD, staged and unstaged, is the
# frontmatter `state:` line.
ts_is_pending_state_write() {
  local top="$1" p="$2" raw tmp rc=0
  [ -f "${top}/${p}" ] && [ ! -L "${top}/${p}" ] || return 1
  raw="$(git -C "$top" diff --no-renames --raw HEAD -- ":(literal)${p}" \
    && git -C "$top" diff --no-renames --raw --cached HEAD -- ":(literal)${p}")" || return 1
  _ts_modified_in_place "$raw" || return 1
  tmp="$(mktemp -d)" || return 1
  # --filters gives the checked-out form (line-ending conversion included).
  if git -C "$top" cat-file --filters "HEAD:${p}" > "${tmp}/head" 2>/dev/null \
     && git -C "$top" cat-file --filters ":${p}" > "${tmp}/index" 2>/dev/null; then
    cmp -s "${tmp}/head" "${tmp}/index" || ts_only_state_line_differs "${tmp}/head" "${tmp}/index" || rc=1
    cmp -s "${tmp}/head" "${top}/${p}" || ts_only_state_line_differs "${tmp}/head" "${top}/${p}" || rc=1
  else
    rc=1
  fi
  rm -rf "$tmp"
  return "$rc"
}

# ts_is_clean TOP PREFIX: no difference in any tracked file of the work tree
# TOP, ignoring pending state writes of ticket files directly under PREFIX
# ("tickets/", or "" for the root). Untracked files never count.
ts_is_clean() {
  local top="$1" prefix="$2" list p name
  git -C "$top" update-index -q --refresh >/dev/null 2>&1 || true
  list="$(git -C "$top" -c core.quotePath=false diff --no-renames --ignore-submodules=untracked --name-only HEAD -- \
    && git -C "$top" -c core.quotePath=false diff --no-renames --ignore-submodules=untracked --name-only --cached HEAD --)" \
    || return 1
  while IFS= read -r p; do
    [ -n "$p" ] || continue
    name="${p#"$prefix"}"
    [ "$p" = "${prefix}${name}" ] || return 1
    case "$name" in
      */*) return 1 ;;
      *.md) ;;
      *) return 1 ;;
    esac
    [[ "${name%.md}" =~ $TS_ID_RE ]] || return 1
    ts_is_pending_state_write "$top" "$p" || return 1
  done <<< "$list"
}

# ts_state_commit_id REPO SHA: print the ticket id when SHA is a ticket-state
# commit: one parent, subject `tickets: <ID> -> <state>`, exactly the one path
# tickets/<ID>.md changed, and only its `state:` line.
ts_state_commit_id() {
  local repo="$1" c="$2" parents subject id raw tmp rc=0
  local re='^tickets: ([^ ]+) -> [a-z]+$'
  parents="$(git -C "$repo" rev-list --parents -n 1 "$c")" || return 1
  # "<commit> <parent>": exactly one space.
  case "$parents" in
    *' '*' '*) return 1 ;;
    *' '*) ;;
    *) return 1 ;;
  esac
  subject="$(git -C "$repo" log -1 --format=%s "$c")" || return 1
  [[ "$subject" =~ $re ]] || return 1
  id="${BASH_REMATCH[1]}"
  [[ "$id" =~ $TS_ID_RE ]] || return 1
  raw="$(git -C "$repo" -c core.quotePath=false diff-tree -r --no-renames --no-commit-id --ignore-submodules=none "$c")" || return 1
  case "$raw" in
    *$'\n'*) return 1 ;;
    *$'\t'"tickets/${id}.md") ;;
    *) return 1 ;;
  esac
  _ts_modified_in_place "$raw" || return 1
  tmp="$(mktemp -d)" || return 1
  if git -C "$repo" cat-file blob "${c}^:tickets/${id}.md" > "${tmp}/old" 2>/dev/null \
     && git -C "$repo" cat-file blob "${c}:tickets/${id}.md" > "${tmp}/new" 2>/dev/null; then
    ts_only_state_line_differs "${tmp}/old" "${tmp}/new" || rc=1
  else
    rc=1
  fi
  rm -rf "$tmp"
  [ "$rc" -eq 0 ] || return 1
  printf '%s' "$id"
}

# ts_range_is_state_only REPO FROM TO: every commit in FROM..TO is a
# ticket-state commit.
ts_range_is_state_only() {
  local repo="$1" list c
  list="$(git -C "$repo" rev-list "${2}..${3}")" || return 1
  for c in $list; do
    ts_state_commit_id "$repo" "$c" >/dev/null || return 1
  done
}

# ts_replay REPO ONTO TIP: rebuild the ticket-state commits of ONTO..TIP on top
# of ONTO, in a temporary index, and print the new tip. Touches no ref, index or
# work tree. A commit whose result is already there is dropped; a path that
# differs from the commit's original parent is a conflict.
ts_replay() {
  local repo="$1" onto="$2" tip="$3" dir list
  dir="$(mktemp -d)" || return 1
  if list="$(git -C "$repo" rev-list --reverse --topo-order "${onto}..${tip}")" \
     && _ts_replay_into "$repo" "$onto" "$dir" "$list"; then
    rm -rf "$dir"
    return 0
  fi
  rm -rf "$dir"
  return 1
}

_ts_replay_into() {
  local repo="$1" parent="$2" dir="$3" c id path before after cur mode tree an ae ad
  for c in $4; do
    id="$(ts_state_commit_id "$repo" "$c")" || return 1
    path="tickets/${id}.md"
    before="$(git -C "$repo" rev-parse --verify -q "${c}^:${path}")" || return 1
    after="$(git -C "$repo" rev-parse --verify -q "${c}:${path}")" || return 1
    cur="$(git -C "$repo" rev-parse --verify -q "${parent}:${path}")" || cur=""
    [ "$cur" = "$after" ] && continue
    if [ "$cur" != "$before" ]; then
      echo "ticket-state: replay conflicts at ${path}" >&2
      return 1
    fi
    mode="$(git -C "$repo" ls-tree "$parent" -- "$path")" || return 1
    mode="${mode%% *}"
    GIT_INDEX_FILE="${dir}/index" git -C "$repo" read-tree "$parent" || return 1
    GIT_INDEX_FILE="${dir}/index" git -C "$repo" update-index --cacheinfo "${mode},${after},${path}" || return 1
    tree="$(GIT_INDEX_FILE="${dir}/index" git -C "$repo" write-tree)" || return 1
    git -C "$repo" cat-file commit "$c" | sed '1,/^$/d' > "${dir}/message" || return 1
    an="$(git -C "$repo" log -1 --format=%an "$c")" || return 1
    ae="$(git -C "$repo" log -1 --format=%ae "$c")" || return 1
    ad="$(git -C "$repo" log -1 --date=raw --format=%ad "$c")" || return 1
    parent="$(GIT_AUTHOR_NAME="$an" GIT_AUTHOR_EMAIL="$ae" GIT_AUTHOR_DATE="$ad" \
      git -C "$repo" commit-tree "$tree" -p "$parent" -F "${dir}/message")" || return 1
  done
  printf '%s' "$parent"
}
