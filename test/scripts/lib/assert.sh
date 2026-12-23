#!/usr/bin/env bash
# CON-217: the search logic behind the shell suites' assertion and counting
# helpers. The point of one copy: "no match" and "could not search" are
# different answers. A missing file, a broken or absent command, or any other
# failure to look is never reported as a pass, a zero or an empty result.
#
# Each suite keeps its own helper names as one-line wrappers, and its own
# ok/bad. test/scripts/assert-helpers.test.sh exercises those wrappers.
#
# An assertion records the failure itself. A counter or value helper runs
# inside $( ), where its output is its only signal, so on failure it prints a
# token (status 2): never a number, never valid arithmetic, and different on
# every call, so two failed reads do not compare equal. The reason goes to
# stderr. Do not do arithmetic on a result, or treat a non-empty one as a
# match, without al_counted / al_found.

al_counted() { [[ "$1" != *'#uncountable#'* ]]; }
al_found()   { [ -n "$1" ] && al_counted "$1"; }

_al_unknown() { # <reason>
  echo "could not search: $1" >&2
  printf '#uncountable#%s-%s%s#\n' "${BASHPID:-$$}" "$RANDOM" "$RANDOM"
  return 2
}

# --- assertions --------------------------------------------------------------

AL_ERR=""

# Turns grep's status into 0 match / 1 no match / 2 could not search. Status 1
# with something on stderr is not a clean "no": the redirection may have failed.
_al_status() { # <grep status>
  [ "$1" -eq 0 ] && return 0
  [ "$1" -eq 1 ] && [ -z "$AL_ERR" ] && return 1
  AL_ERR="grep exited $1${AL_ERR:+: $AL_ERR}"
  return 2
}

_al_match() { # <grep args...>
  local rc=0
  AL_ERR="$(grep "$@" 2>&1 >/dev/null)" || rc=$?
  _al_status "$rc"
}

# The string goes in as a herestring, never a pipe: under pipefail an early
# grep exit can SIGPIPE the writer and turn a match into "no match".
_al_match_str() { # <string> <grep args...>
  local rc=0 s="$1"; shift
  AL_ERR="$(grep "$@" 2>&1 >/dev/null <<<"$s")" || rc=$?
  _al_status "$rc"
}

_al_verdict() { # <label> <has|lacks> <status> <needle> <where>
  case "$3:$2" in
    0:has|1:lacks) ok "$1" ;;
    1:has)         bad "$1" "expected to find [$4] in $5" ;;
    0:lacks)       bad "$1" "unexpectedly found [$4] in $5" ;;
    *)             bad "$1" "could not search $5 for [$4]: $AL_ERR" ;;
  esac
}

assert_has() { # <label> <fixed string> <file>
  local rc=0; _al_match -q -F -e "$2" -- "$3" || rc=$?
  _al_verdict "$1" has "$rc" "$2" "$3"
}
assert_lacks() { # <label> <fixed string> <file>
  local rc=0; _al_match -q -F -e "$2" -- "$3" || rc=$?
  _al_verdict "$1" lacks "$rc" "$2" "$3"
}
assert_str_has() { # <label> <fixed string> <haystack>
  local rc=0; _al_match_str "$3" -q -F -e "$2" || rc=$?
  _al_verdict "$1" has "$rc" "$2" "[$3]"
}
assert_str_lacks() { # <label> <fixed string> <haystack>
  local rc=0; _al_match_str "$3" -q -F -e "$2" || rc=$?
  _al_verdict "$1" lacks "$rc" "$2" "[$3]"
}
assert_str_matches() { # <label> <extended regex> <haystack>
  local rc=0; _al_match_str "$3" -q -E -e "$2" || rc=$?
  _al_verdict "$1" has "$rc" "$2" "[$3]"
}

# --- counters (strict: the input must be readable) ---------------------------

_al_number() { # <status> <highest good status> <output> <what>
  local n="${3//[[:space:]]/}"
  if [ "$1" -le "$2" ] && [[ "$n" =~ ^[0-9]+$ ]]; then
    printf '%s\n' "$n"
  else
    _al_unknown "$4 exited $1"
  fi
}

al_grep_count() { # <file> <grep flags and -e pattern...>: matching lines
  local f="$1" out rc=0; shift
  out="$(grep -c "$@" -- "$f")" || rc=$?
  _al_number "$rc" 1 "$out" "grep -c on $f"
}
al_grep_count_str() { # <string> <grep flags and -e pattern...>
  local s="$1" out rc=0; shift
  out="$(grep -c "$@" <<<"$s")" || rc=$?
  _al_number "$rc" 1 "$out" "grep -c on a string"
}
al_grep_occurrences() { # <file> <grep flags and -e pattern...>: every match
  local f="$1" out rc=0 newlines n=0; shift
  out="$(grep -o -a "$@" -- "$f")" || rc=$?
  [ "$rc" -le 1 ] || { _al_unknown "grep -o on $f exited $rc"; return; }
  if [ -n "$out" ]; then newlines="${out//[!$'\n']/}"; n=$(( ${#newlines} + 1 )); fi
  printf '%s\n' "$n"
}
_al_wc() { # <-l|-c> <file>
  local out rc=0
  out="$(wc "$1" < "$2")" || rc=$?
  _al_number "$rc" 0 "$out" "wc $1 on $2"
}
al_file_lines() { _al_wc -l "$1"; } # <file>
al_file_bytes() { _al_wc -c "$1"; } # <file>
al_output_lines() { # <command...>: lines the command printed
  local out rc=0 newlines n=0
  out="$("$@")" || rc=$?
  [ "$rc" -eq 0 ] || { _al_unknown "$1 exited $rc"; return; }
  if [ -n "$out" ]; then newlines="${out//[!$'\n']/}"; n=$(( ${#newlines} + 1 )); fi
  printf '%s\n' "$n"
}
al_tree_lines() { # <dir> <file name>: total lines of every such file below dir
  local files f n total=0 rc=0
  files="$(find "$1" -name "$2" -type f)" || rc=$?
  [ "$rc" -eq 0 ] || { _al_unknown "find under $1 exited $rc"; return; }
  while IFS= read -r f; do
    [ -n "$f" ] || continue
    n="$(al_file_lines "$f")" || { printf '%s\n' "$n"; return 2; }
    total=$((total + n))
  done <<<"$files"
  printf '%s\n' "$total"
}

# --- absent-file zero, explicit ----------------------------------------------

# Is <path> legitimately not written yet? The anchor is a directory the fixture
# itself creates, so an unset or mistyped variable cannot pass for "nothing
# written". 0 = yes, 1 = the path exists, 2 = cannot tell (reason in AL_ERR).
_al_absent() { # <anchor dir> <path>
  local anchor="${1%/}" path="$2" p
  if [ -z "$anchor" ] || [ ! -d "$anchor" ] || [ ! -x "$anchor" ]; then
    AL_ERR="fixture directory [$1] is missing, so $path proves nothing"; return 2
  fi
  [[ "$path" == "$anchor"/* ]] || { AL_ERR="$path is not under the fixture directory $anchor"; return 2; }
  if [ -e "$path" ] || [ -L "$path" ]; then return 1; fi
  p="$path"
  while [ ! -e "$p" ] && [ ! -L "$p" ]; do p="${p%/*}"; done
  [ -d "$p" ] && [ -x "$p" ] || { AL_ERR="cannot look for $path: $p is not a searchable directory"; return 2; }
  return 0
}

al_or_absent() { # <anchor dir> <path> <value when absent> <command...>
  local anchor="$1" path="$2" zero="$3" rc=0; shift 3
  _al_absent "$anchor" "$path" || rc=$?
  case "$rc" in
    0) printf '%s\n' "$zero" ;;
    1) "$@" ;;
    *) _al_unknown "$AL_ERR" ;;
  esac
}

# --- values whose empty result is somebody's expected answer -----------------

al_run() { # <command...>: its output, or the token if it failed
  local out rc=0
  out="$("$@")" || rc=$?
  [ "$rc" -eq 0 ] || { _al_unknown "$1 exited $rc"; return; }
  [ -z "$out" ] || printf '%s\n' "$out"
}
al_grep_out() { # <file> <grep flags and -e pattern...>: matching text, maybe none
  local f="$1" out rc=0; shift
  out="$(grep "$@" -- "$f")" || rc=$?
  [ "$rc" -le 1 ] || { _al_unknown "grep on $f exited $rc"; return; }
  [ -z "$out" ] || printf '%s\n' "$out"
}
al_list_files() { # <dir>: every file below it, relative and sorted
  local out rc=0
  out="$(cd "$1" && find . -type f)" || rc=$?
  [ "$rc" -eq 0 ] || { _al_unknown "listing $1 exited $rc"; return; }
  [ -z "$out" ] || printf '%s\n' "$out" | sed 's#^\./##' | sort
}

# --- pids: "no" (not running) is often the expected answer -------------------
al_file_digits() { # <file>: the digits in it; none at all is not an answer
  local out rc=0
  out="$(tr -dc '0-9' < "$1")" || rc=$?
  { [ "$rc" -eq 0 ] && [ -n "$out" ]; } || { _al_unknown "no number read from $1 (status $rc)"; return; }
  printf '%s\n' "$out"
}
al_alive() { # <pid>: yes or no; anything that is not a pid is neither
  [[ "$1" =~ ^[0-9]+$ ]] || { _al_unknown "[$1] is not a pid"; return; }
  # kill's stderr only says "no such process", which is the "no".
  if kill -0 "$1" 2>/dev/null; then echo yes; else echo no; fi
}
