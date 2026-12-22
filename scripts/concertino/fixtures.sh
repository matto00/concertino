#!/usr/bin/env bash
# concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/fixtures.sh (the next sync overwrites local edits)
# fixtures.sh — the per-run fixture ledger (CON-157).
#
# A delivery run records every datastore item it creates, by kind and exact
# id, and every item it changes but did not create. `teardown` removes what
# the run created, through the project's own commands (config `devData`), and
# verifies each removal. It never deletes anything the run did not record as
# created, and never anything another run's ledger still claims.
#
# Usage:
#   fixtures.sh record   <TICKET> created|modified <kind> <id> [note]
#   fixtures.sh check    <TICKET>                      (deletes nothing)
#   fixtures.sh teardown <TICKET>
#   fixtures.sh release  <TICKET> <kind> <id> <reason> (drop a claim, no delete)
#
# The ledger is <main checkout>/.concertino/runs/<TICKET>/fixtures.tsv, so it
# outlives the worktree. `check` and `teardown` end with one line:
#   RESULT fixtures=<none|pass|fail> created=N removed=N absent=N remaining=N exempt=N modified=N unrecorded=N
# Exit status: 0 for none or pass, 1 for fail, 2 for a refused invocation,
# 3 for a TICKET that is not a ticket id.
#
# Project commands run from the ticket's worktree, found in this order:
# $CONCERTINO_WORKTREE_PATH; the current git checkout when it belongs to the
# ticket; the first `git worktree list` entry whose directory or branch ends
# in the ticket id; else the main checkout.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck disable=SC1091
source "${SCRIPT_DIR}/lib/git-child-env.sh"

refuse() { echo "fixtures.sh: $1" >&2; exit 2; }

common="$(git_child rev-parse --git-common-dir 2>/dev/null)" || refuse "not inside a git checkout: $(pwd)"
ROOT="$(cd "$common/.." 2>/dev/null && pwd)" || refuse "could not resolve the main checkout from ${common}"

# The rendered config decides what runs, so nothing inherited does. The copy
# next to this script wins; a linked worktree has none (it is gitignored), so
# fall back to the main checkout's, as emit-event.sh does.
unset CONCERTINO_DEVDATA_DELETE CONCERTINO_DEVDATA_EXISTS CONCERTINO_DEVDATA_PROBE \
  CONCERTINO_DEVDATA_EXEMPT CONCERTINO_DEVDATA_TIMEOUT
if [ -f "${SCRIPT_DIR}/.concertino.env" ]; then
  # shellcheck disable=SC1091
  source "${SCRIPT_DIR}/.concertino.env"
elif [ -f "${ROOT}/scripts/concertino/.concertino.env" ]; then
  # shellcheck disable=SC1091
  source "${ROOT}/scripts/concertino/.concertino.env"
fi
export CONCERTINO_DEVDATA_DELETE CONCERTINO_DEVDATA_EXISTS CONCERTINO_DEVDATA_PROBE \
  CONCERTINO_DEVDATA_EXEMPT CONCERTINO_DEVDATA_TIMEOUT

exec node "${SCRIPT_DIR}/lib/fixtures-ledger.cjs" "$ROOT" "$@"
