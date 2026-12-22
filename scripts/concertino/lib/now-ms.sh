# concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/lib/now-ms.sh (the next sync overwrites local edits)
# shellcheck shell=bash
# CON-283: the one millisecond clock of the procedure scripts. Source it.
#
# now_ms prints the Unix time in milliseconds (13 digits, truncated) and
# nothing else. It never fails and writes nothing to stderr, so it is safe
# under `set -e`.
#
# Never build this from `date +%s%3N`: uutils date 0.10.0 drops the leading
# zeros of the fraction before taking three digits (.005 prints 512), which is
# still 13 digits and reads up to 900 ms late in the first 100 ms of a second.
now_ms() {
  local d
  # 1. bash 5: EPOCHREALTIME is a shell variable, so no process starts. Six
  #    fraction digits; the separator follows the locale, so keep digits only.
  #    (Before bash 5 the name is an ordinary variable and may be inherited.)
  if [ "${BASH_VERSINFO[0]:-0}" -ge 5 ]; then
    d="${EPOCHREALTIME-}"
    d="${d//[!0-9]/}"
    if [ "${#d}" -eq 16 ]; then printf '%s' "${d%???}"; return 0; fi
  fi
  # 2. date +%s%N, accepted only as exactly 19 digits. BSD date prints a
  #    literal N, which fails the check.
  d="$(date +%s%N 2>/dev/null)" || true
  case "$d" in
    ''|*[!0-9]*) ;;
    *) if [ "${#d}" -eq 19 ]; then printf '%s' "${d:0:13}"; return 0; fi ;;
  esac
  # 3. node.
  d="$(node -e 'process.stdout.write(String(Date.now()))' 2>/dev/null)" || true
  case "$d" in
    ''|*[!0-9]*) ;;
    *) printf '%s' "$d"; return 0 ;;
  esac
  # 4. whole seconds.
  d="$(date +%s 2>/dev/null)" || true
  printf '%s000' "${d//[!0-9]/}"
  return 0
}
