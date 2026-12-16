#!/bin/bash
# CON-295: a stand-in for `gh`, put first on PATH by a test. It answers from files
# in $CON295_GH_DIR (out: stdout, rc: exit code), logs each call there, and exits
# 97 when called with anything but `issue view`/`issue list`. No call leaves the machine.
d="${CON295_GH_DIR:?}"
{
  printf 'ARGS=%s\n' "$*"
  printf 'PWD=%s\n' "$PWD"
  printf 'GH_REPO=%s\n' "${GH_REPO-<unset>}"
  printf 'GH_HOST=%s\n' "${GH_HOST-<unset>}"
  printf 'GIT_DIR=%s\n' "${GIT_DIR-<unset>}"
  printf 'GIT_WORK_TREE=%s\n' "${GIT_WORK_TREE-<unset>}"
} >> "$d/log"
case "$1 $2" in
  "issue view"|"issue list") ;;
  *) echo "STUB: unexpected gh call: $*" >&2; exit 97 ;;
esac
# Real gh finds its repository by running git, and an inherited GIT_DIR beats the
# directory it runs in. So with GIT_DIR set this stand-in answers from out-redirected
# (another repository's ticket) when that file exists, like gh would.
# Builtins only: the PATH of a test holds nothing but this stub and git.
f="$d/out"
[ -n "${GIT_DIR-}" ] && [ -f "$d/out-redirected" ] && f="$d/out-redirected"
[ -f "$f" ] && printf '%s' "$(< "$f")"
rc=0
[ -f "$d/rc" ] && rc="$(< "$d/rc")"
exit "$rc"
