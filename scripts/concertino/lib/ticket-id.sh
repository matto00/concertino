# concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/lib/ticket-id.sh (the next sync overwrites local edits)
# shellcheck shell=bash
# CON-308: the one spelling of a ticket id, for the shell scripts. See
# ticket-id.cjs. node runs only for an id that can name a GitHub issue, so a
# Linear or local id never reaches it. A failure is the caller's failure: the
# given text is never used instead.
#
#   TICKET_ID="$(ticket_id_canonical "$TICKET_ID")" || exit 1

TICKET_ID_CJS="${BASH_SOURCE[0]%.sh}.cjs"

ticket_id_canonical() {
  case "$1" in
    '#'* | [0-9]* | [Gg][Hh]-*) node "$TICKET_ID_CJS" "$1" ;;
    *) printf '%s' "$1" ;;
  esac
}
