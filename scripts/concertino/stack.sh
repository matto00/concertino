#!/usr/bin/env bash
# concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/stack.sh (the next sync overwrites local edits)
set -uo pipefail

# ===========================================================================
# stack.sh (CON-323): finished tickets as one GitHub PR stack. See
# docs/ticket-stacks.md in the concertino repository.
#
#   stack.sh offer <TICKET> <true|false> <title> <body-file>
#       Record a finished ticket. <true|false>: may an agent merge it? After a
#       `false`, only `released` (the owner lifted the reservation) frees it.
#   stack.sh build [--human] [--speed <s>] <T1> <T2> [...]     bottom first
#       A new STACK-<n> run: one commit per ticket on the fetched base. No
#       member's branch or worktree is touched. --human accepts reserved
#       members; merge-stack.sh then never merges that stack.
#   stack.sh rebuild <STACK>   the same members' latest offers, as a new attempt
#   stack.sh open <STACK>      after the stack's reviews: push, open the PRs,
#                              link them (safe to repeat)
#   stack.sh landed <STACK>    after a human merged the stack, whole or in part
#   stack.sh close <STACK>     dissolve an unlanded stack, or remove the remote
#                              branches of a landed one
#
# Attempt k pushes stack/STACK-<n>/a<k>/<ticket>; the worktree is on the local
# branch stack/STACK-<n>/work. A branch or head is written once: nothing is
# force-pushed, and every later check is a comparison with the record.
#
# Exit codes: 0 done, 1 refused; `open` passes on 4 from the gate check (a
# review is stale). `build` and `rebuild` print `READY key=value` lines.
#
# Tunables (env): CONCERTINO_STACK_LINK_DELAY_SEC (default 60) between creating
# the PRs and linking them; CONCERTINO_CI_WAIT_TIMEOUT_SEC (540) and
# CONCERTINO_CI_POLL_INTERVAL_SEC (20) bound `open`'s wait for the new runs.
# ===========================================================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck disable=SC1091
source "${SCRIPT_DIR}/lib/stack-common.sh" || { echo "FAIL lib/stack-common.sh is missing (run \`concertino sync\`)" >&2; exit 1; }
# shellcheck disable=SC1091
source "${SCRIPT_DIR}/lib/protected-paths.sh" || { echo "FAIL lib/protected-paths.sh is missing (run \`concertino sync\`)" >&2; exit 1; }
# shellcheck disable=SC1091
source "${SCRIPT_DIR}/lib/worktree-packages.sh" || { echo "FAIL lib/worktree-packages.sh is missing (run \`concertino sync\`)" >&2; exit 1; }
# shellcheck disable=SC1091
source "${SCRIPT_DIR}/lib/ticket-id.sh" || { echo "FAIL lib/ticket-id.sh is missing (run \`concertino sync\`)" >&2; exit 1; }
# This script's own repo root, for protected_paths_load (see that file).
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
USAGE="usage: stack.sh offer|build|rebuild|open|landed|close (see the header of this script)"

PROTECTED_MATCH=0
FAILED=0
fail() { echo "FAIL $*" >&2; FAILED=1; return 0; }

upper() { printf '%s' "$1" | tr '[:lower:]' '[:upper:]'; }
is_ticket() { [[ "$1" =~ ^[A-Za-z#][A-Za-z0-9_-]*[0-9]$ ]]; }

# --- offer ---------------------------------------------------------------------
cmd_offer() {
  [ "$#" -eq 4 ] || stack_die "usage: stack.sh offer <TICKET> <true|false> <title> <body-file>"
  local t="$1" agent="$2" title="$3" body="$4" run wt branch head copy stack prev changes
  t="$(ticket_id_canonical "$t")" || exit 1
  is_ticket "$t" || stack_die "invalid TICKET: ${t}"
  t="$(upper "$t")"
  stack_id "$t" && stack_die "${t} is a stack, not a ticket"
  case "$agent" in true|false|released) ;; *) stack_die "say whether an agent may merge it: true or false, not '${agent}'" ;; esac
  [ -n "$title" ] && [ "${#title}" -le 200 ] && [[ "$title" != *$'\n'* ]] || stack_die "the title must be one line of 1 to 200 characters"
  [ -s "$body" ] || stack_die "the body file is missing or empty: ${body}"
  stack_init
  run="$(stack_cjs run "$ROOT" "$t")" || stack_die "could not read the event log of ${t}"
  wt="$(printf '%s' "$run" | jq -r '.worktree // ""' 2>/dev/null)"
  branch="$(printf '%s' "$run" | jq -r '.branch // ""' 2>/dev/null)"
  [ -n "$wt" ] && [ -n "$branch" ] || stack_die "no run.start with a worktree and branch for ${t}"
  # A reservation outlives a fix and a restarted run: only `released` lifts it,
  # never a plain `true`.
  prev="$(stack_cjs last-offer "$ROOT" "$t")" || stack_die "could not read the event log of ${t}"
  if [ "$agent" = true ] && [ -n "$prev" ] && [ "$(printf '%s' "$prev" | jq -r '.agent_merge == true' 2>/dev/null)" != true ]; then
    stack_die "${t} is reserved: its last offer says no agent may merge it. Offer it with false, or with released if the owner lifted the reservation"
  fi
  [ "$agent" != released ] || agent=true
  [ -d "$wt" ] || stack_die "the run's worktree is missing: ${wt}"
  [ "$(git -C "$wt" symbolic-ref --short -q HEAD 2>/dev/null)" = "$branch" ] || stack_die "${wt} is not on the run's branch ${branch}"
  changes="$(git -C "$wt" status --porcelain --ignore-submodules=none 2>&1)" || stack_die "git status failed in the worktree: ${wt}"
  [ -z "$changes" ] || stack_die "the worktree has uncommitted changes: ${wt}"
  "${SCRIPT_DIR}/assert-phase.sh" stack-offer "$wt" "$branch" "$t" >&2 || stack_die "${t} is not offered: its gates do not hold (see above)"
  head="$(git -C "$wt" rev-parse HEAD 2>/dev/null)" || stack_die "could not read HEAD of ${wt}"
  copy="${RUNS}/${t}/offer-body-${head:0:12}-$$.md"
  cp "$body" "$copy" || stack_die "could not copy the body into the run's record"
  stack="$(stack_cjs member-of "$ROOT" "$t")" || stack_die "could not look up the stacks of ${t}"
  stack="$(printf '%s\n' "$stack" | sed -n 's/^holds //p')"
  stack_emit stack.offer "ticket=${t}" "head=${head}" "title=${title}" "body=${copy}" "agent_merge=${agent}" \
    ${stack:+"stack=${stack}"} || stack_die "the offer could not be recorded"
  echo "OFFERED ticket=${t} head=${head} agent_merge=${agent}${stack:+ stack=${stack}}"
}

# --- shared by build and rebuild -------------------------------------------------

# check_members <stack being rebuilt, or empty>: every B_TICKET has a current
# offer and a passing evaluator. Sets B_HEAD, B_BRANCH, B_TITLE, B_BODY, B_AGENT.
check_members() {
  local rebuilding="$1" i t offer run head branch tip mode holder unknown out
  B_HEAD=(); B_BRANCH=(); B_TITLE=(); B_BODY=(); B_AGENT=()
  for ((i = 0; i < ${#B_TICKET[@]}; i++)); do
    t="${B_TICKET[$i]}"
    offer="$(stack_cjs offer "$ROOT" "$t")" || stack_die "could not read the event log of ${t}"
    [ -n "$offer" ] || stack_die "${t} was never offered in its current run: stack.sh offer ${t} ..."
    out="$(stack_cjs landed-since-offer "$ROOT" "$t")" || stack_die "could not read the event log of ${t}"
    [ -z "$out" ] || stack_die "${t} has landed since its last offer: offer it again if it is to be built once more"
    head="$(printf '%s' "$offer" | jq -r '.head // ""')"
    B_TITLE[i]="$(printf '%s' "$offer" | jq -r '.title // "" | tostring')"
    B_BODY[i]="$(printf '%s' "$offer" | jq -r '.body // ""')"
    B_AGENT[i]="$(printf '%s' "$offer" | jq -r '.agent_merge == true')"
    [[ "$head" =~ ^[0-9a-f]{40}$ ]] && [ -n "${B_TITLE[$i]}" ] && [ -f "${B_BODY[$i]}" ] \
      || stack_die "the offer of ${t} is incomplete: offer it again"
    run="$(stack_cjs run "$ROOT" "$t")" || stack_die "could not read the run.start of ${t}"
    branch="$(printf '%s' "$run" | jq -r '.branch // ""')"
    tip="$(git -C "$ROOT" rev-parse --verify --quiet "refs/heads/${branch}^{commit}" 2>/dev/null)"
    [ -n "$branch" ] && [ "$tip" = "$head" ] \
      || stack_die "${t}: its branch ${branch} is at ${tip:-no commit}, the offer at ${head}: offer it again"
    holder="$(stack_cjs member-of "$ROOT" "$t")" || stack_die "could not look up the stacks of ${t}"
    unknown="$(printf '%s\n' "$holder" | sed -n 's/^unknown //p')"
    [ -z "$unknown" ] || [ "$unknown" = "$rebuilding" ] \
      || stack_die "cannot tell whether ${t} is already in a stack: the log or record of ${unknown} cannot be read"
    holder="$(printf '%s\n' "$holder" | sed -n 's/^holds //p')"
    [ -z "$holder" ] || [ "$holder" = "$rebuilding" ] || stack_die "${t} is already in ${holder}: close that stack first"
    # A fix made while in this stack keeps its old evaluator PASS: the stack's
    # reviews cover it. Everything else needs a PASS for the offered commit.
    mode=offer
    [ -n "$rebuilding" ] && [ "$(printf '%s' "$offer" | jq -r '.stack // ""')" = "$rebuilding" ] && mode=offer-in-stack
    out="$("${SCRIPT_DIR}/check-gate-verdicts.sh" "$ROOT" "$t" "$ARCHIVE_PREFIX" "$head" "origin/${BASE_BRANCH}" "$mode" 2>&1)" \
      || { printf '%s\n' "$out" >&2; stack_die "${t}: its gates do not hold for the offered commit"; }
    B_HEAD[i]="$head"; B_BRANCH[i]="$branch"
  done
}

# One ticket an agent may not merge stops the whole stack, unless a human does.
check_reserved() {
  local human="$1" i reserved=""
  [ "$human" = true ] && return 0
  for ((i = 0; i < ${#B_TICKET[@]}; i++)); do
    [ "${B_AGENT[$i]}" = true ] || reserved="${reserved} ${B_TICKET[$i]}"
  done
  [ -z "$reserved" ] || stack_die "no stack: an agent may not merge${reserved}. Leave them out, or build with --human for a stack that a human merges"
}

fetch_base() {
  git -C "$ROOT" fetch --no-tags origin "+refs/heads/${BASE_BRANCH}:refs/remotes/origin/${BASE_BRANCH}" >/dev/null 2>&1 \
    || { sleep "${CONCERTINO_FETCH_RETRY_SEC:-2}"; git -C "$ROOT" fetch --no-tags origin "+refs/heads/${BASE_BRANCH}:refs/remotes/origin/${BASE_BRANCH}" >/dev/null 2>&1; } \
    || stack_die "could not fetch origin/${BASE_BRANCH}"
  B_BASE="$(git -C "$ROOT" rev-parse --verify --quiet "refs/remotes/origin/${BASE_BRANCH}^{commit}")" \
    || stack_die "could not resolve origin/${BASE_BRANCH}"
}

# Two members that share a commit the base lacks would land one ticket's code
# under the other's name.
check_shared() {
  local i list all="" dup t holders=""
  for ((i = 0; i < ${#B_TICKET[@]}; i++)); do
    list="$(git -C "$ROOT" rev-list "${B_BASE}..${B_HEAD[$i]}" 2>/dev/null)" || stack_die "could not list the commits of ${B_TICKET[$i]}"
    all="${all}${list}"$'\n'
  done
  dup="$(printf '%s' "$all" | grep -v '^$' | sort | uniq -d | head -n 1)"
  [ -n "$dup" ] || return 0
  for ((i = 0; i < ${#B_TICKET[@]}; i++)); do
    git -C "$ROOT" merge-base --is-ancestor "$dup" "${B_HEAD[$i]}" 2>/dev/null && holders="${holders} ${B_TICKET[$i]}"
  done
  stack_die "no stack: members share commits that ${BASE_BRANCH} lacks (${dup} is in${holders})"
}

# One commit per member on the one below, from a three-way merge of trees.
build_commits() {
  local i t below="$B_BASE" head out rc tree files author name email date trailers msg below_tree
  git -C "$ROOT" merge-tree --write-tree "$B_BASE" "$B_BASE" >/dev/null 2>&1 \
    || stack_die "stacks need git 2.38 or later (git merge-tree --write-tree); this is $(git --version)"
  B_COMMIT=(); B_TREE=()
  for ((i = 0; i < ${#B_TICKET[@]}; i++)); do
    t="${B_TICKET[$i]}"; head="${B_HEAD[$i]}"
    out="$(git -C "$ROOT" merge-tree --write-tree --name-only --no-messages "$below" "$head" 2>&1)"
    rc=$?
    tree="$(printf '%s\n' "$out" | head -n 1)"
    if [ $rc -eq 1 ]; then
      files="$(printf '%s\n' "$out" | sed '1d' | grep -v '^$' | sort -u | tr '\n' ' ')"
      stack_die "${t} conflicts with what is below it in: ${files}. Leave it for the next round; do not merge one member into another"
    fi
    [ $rc -eq 0 ] && [[ "$tree" =~ ^[0-9a-f]{40}$ ]] || stack_die "could not merge ${t}: $(printf '%s' "$out" | tr '\n' ' ' | cut -c1-200)"
    below_tree="$(git -C "$ROOT" rev-parse "${below}^{tree}")" || stack_die "could not read the tree below ${t}"
    [ "$tree" != "$below_tree" ] || stack_die "${t} changes nothing on top of what is below it"
    author="$(git -C "$ROOT" rev-list --no-merges -n 1 "${B_BASE}..${head}" 2>/dev/null)"
    [ -n "$author" ] || author="$head"
    name="$(git -C "$ROOT" log -n 1 --format=%an "$author")"
    email="$(git -C "$ROOT" log -n 1 --format=%ae "$author")"
    date="$(git -C "$ROOT" log -n 1 --format=%aI "$author")"
    trailers="$(git -C "$ROOT" log --format='%(trailers:key=Co-Authored-By,unfold)' "${B_BASE}..${head}" | grep -v '^$' | awk '!seen[$0]++')"
    msg="${B_TITLE[$i]}"
    [ -z "$trailers" ] || msg="${msg}"$'\n\n'"${trailers}"
    below="$(printf '%s\n' "$msg" | GIT_AUTHOR_NAME="$name" GIT_AUTHOR_EMAIL="$email" GIT_AUTHOR_DATE="$date" \
      git -C "$ROOT" commit-tree "$tree" -p "$below")" || stack_die "could not commit ${t}"
    B_COMMIT[i]="$below"; B_TREE[i]="$tree"
  done
}

# Protected paths, per member on its own commit, so an upper member cannot hide
# what a lower one did.
check_protected() {
  local human="$1" i below="$B_BASE"
  [ "$human" = true ] && return 0
  protected_paths_load "$ROOT" "$REPO_ROOT"
  if [ "${#PROTECTED_PATTERNS[@]}" -gt 0 ]; then
    for ((i = 0; i < ${#B_TICKET[@]}; i++)); do
      protected_paths_match "$ROOT" "$below" "${B_COMMIT[$i]}" " (ticket ${B_TICKET[$i]})"
      below="${B_COMMIT[$i]}"
    done
  fi
  [ "$FAILED" -eq 0 ] && [ "$PROTECTED_MATCH" -eq 0 ] \
    || stack_die "no stack: a member is reserved for a human by agentMerge.protectedPaths (see above)"
}

# write_attempt <stack> <k> <human>: the record, the stack.md of the review
# directory and the stack.built event.
write_attempt() {
  local id="$1" k="$2" human="$3" i members="[]" below="$B_BASE" review dirs report final refused
  REC="${RUNS}/${id}/attempt-${k}.json"
  for ((i = 0; i < ${#B_TICKET[@]}; i++)); do
    members="$(printf '%s' "$members" | jq --arg ticket "${B_TICKET[$i]}" --arg head "${B_HEAD[$i]}" \
      --arg branch "${B_BRANCH[$i]}" --arg commit "${B_COMMIT[$i]}" --arg tree "${B_TREE[$i]}" \
      --arg ref "stack/${id}/a${k}/${B_TICKET[$i]}" --arg title "${B_TITLE[$i]}" --arg body "${B_BODY[$i]}" \
      '. + [{ticket: $ticket, head: $head, branch: $branch, commit: $commit, tree: $tree, ref: $ref, title: $title, body: $body, pr: null}]')" \
      || stack_die "could not write the record"
  done
  jq -n --arg stack "$id" --argjson attempt "$k" --arg base "$B_BASE" --arg baseBranch "$BASE_BRANCH" \
    --argjson human "$human" --argjson members "$members" \
    '{stack: $stack, attempt: $attempt, base: $base, baseBranch: $baseBranch, human: $human, stackNumber: null, members: $members}' \
    > "$REC" || stack_die "could not write ${REC}"

  review="${RUNS}/${id}/review"
  mkdir -p "$review" || stack_die "could not create ${review}"
  {
    echo "# ${id}, attempt ${k}"
    echo
    echo "- Worktree: ${WT}"
    echo "- Base: ${B_BASE} (${BASE_BRANCH})"
    echo "- Top: ${B_COMMIT[$((${#B_TICKET[@]} - 1))]}"
    echo "- Human merges: ${human}"
    for ((i = 0; i < ${#B_TICKET[@]}; i++)); do
      dirs="$(git -C "$ROOT" diff --name-only --diff-filter=AMR "$below" "${B_COMMIT[$i]}" -- "$ARCHIVE_PREFIX" 2>/dev/null \
        | grep '/ticket\.md$' | sed 's#/ticket\.md$##' | tr '\n' ' ')"
      report="$(stack_cjs ref "$ROOT" "${B_TICKET[$i]}" evaluator)"
      echo
      echo "## ${B_TICKET[$i]}"
      echo
      echo "- Title: ${B_TITLE[$i]}"
      echo "- Commit: ${B_COMMIT[$i]}"
      echo "- Commit below: ${below}"
      echo "- Its change: git diff --ignore-submodules=none ${below} ${B_COMMIT[$i]}"
      echo "- Change directory (ticket.md, design.md), in the worktree: ${dirs:-none found}"
      echo "- Its own evaluator report: ${report:-none recorded}"
      # A ticket may have been through a final gate of its own. What it did not
      # confirm is for the stack's skeptic to answer.
      final="$(stack_cjs final "$ROOT" "${B_TICKET[$i]}")" || stack_die "could not read the event log of ${B_TICKET[$i]}"
      if [ -n "$final" ] && [ "${final%% *}" != CONFIRM ]; then
        echo "- Its own final gate: ${final%% *}, report ${final#* } (must be answered)"
      fi
      # The same for an earlier stack that held it and was refused.
      refused="$(stack_cjs refused-in "$ROOT" "${B_TICKET[$i]}" "$id")" || stack_die "could not read the earlier stacks of ${B_TICKET[$i]}"
      [ -z "$refused" ] || printf '%s\n' "$refused" | sed 's/^/- Refused in an earlier stack: /; s/$/ (must be answered)/'
      below="${B_COMMIT[$i]}"
    done
  } > "${review}/stack.md" || stack_die "could not write ${review}/stack.md"

  stack_emit stack.built "ticket=${id}" "stack=${id}" "attempt=${k}" "record=${REC}" \
    "base=${B_BASE}" "top=${B_COMMIT[$((${#B_TICKET[@]} - 1))]}" || stack_die "stack.built could not be recorded"

  echo "READY stack=${id}"
  echo "READY attempt=${k}"
  echo "READY review=${review}"
  echo "READY record=${REC}"
  echo "READY base=${B_BASE}"
  echo "READY top=${B_COMMIT[$((${#B_TICKET[@]} - 1))]}"
}

# --- installed modules (CONCERTINO_LINK_MODULES) ---------------------------------
# A stack's worktree is moved to another commit by `rebuild`, so its modules
# must follow its lockfiles. What each was installed from is noted in the run's
# record; the main checkout's modules are never removed or written through.

lock_of() { # <worktree> <module dir>: the hash of its npm lockfile, or `none`
  # Fails when the lockfile cannot be hashed: two `none`s would compare equal.
  if pkg_is_npm "$1" "$2"; then
    git hash-object "$(pkg_lock "$1/$(dirname "$2")")" 2>/dev/null
  else
    echo none
  fi
}
module_note() { printf '%s/%s/modules-%s' "$RUNS" "$1" "$(printf '%s' "$2" | tr '/' '_')"; }

# note_modules <stack> <worktree>: after a build, what setup-worktree installed.
note_modules() {
  local m
  while IFS= read -r m; do
    [ -n "$m" ] || continue
    lock_of "$2" "$m" > "$(module_note "$1" "$m")" || stack_die "could not note the lockfile of ${m}"
  done <<< "$(pkg_named)"
}

# refresh_modules <stack> <worktree>: reinstalls every module directory that is
# missing, unfinished, or whose lockfile differs from the one it was installed
# from, the way setup does (lib/worktree-packages.sh). Returns 1, leaving that
# directory removed, when an install fails.
refresh_modules() {
  local id="$1" wt="$2" m note now
  pkg_clear_stale "$wt"
  while IFS= read -r m; do
    [ -n "$m" ] || continue
    note="$(module_note "$id" "$m")"
    now="$(lock_of "$wt" "$m")" || { echo "FAIL could not hash the lockfile of ${m}" >&2; return 1; }
    { if [ "$now" = none ]; then [ -e "${wt}/${m}" ]; else pkg_present "$wt" "$m" "$(pkg_lock "${wt}/$(dirname "$m")")"; fi; } \
      && [ "$(cat "$note" 2>/dev/null)" = "$now" ] \
      && [ "$(pkg_marker_kind "$wt" "$m")" != install ] && continue
    rm -f "$note"
    # A link (into the main checkout or anywhere) is removed, never followed.
    pkg_remove "$wt" "$m" || { echo "FAIL could not remove ${m}" >&2; return 1; }
    if [ "$now" != none ] && { [ "$(basename "$m")" != node_modules ] || pkg_lists "$(pkg_lock "${wt}/$(dirname "$m")")"; }; then
      pkg_install "$ROOT" "$wt" "$m" "$id" || return 1
    else
      pkg_unmark "$wt" "$m"
    fi
    printf '%s\n' "$now" > "$note" || return 1
  done <<< "$(pkg_named)"
}

# --- build ---------------------------------------------------------------------
cmd_build() {
  local human=false speed=default t seen=" " n id members setup_out rc
  B_TICKET=()
  while [ "$#" -gt 0 ]; do
    case "$1" in
      --human) human=true ;;
      --speed) shift; speed="${1:?--speed needs a value}" ;;
      -*) stack_die "unknown argument: $1" ;;
      *)
        t="$(ticket_id_canonical "$1")" || exit 1
        is_ticket "$t" || stack_die "invalid TICKET: $1"
        t="$(upper "$t")"
        stack_id "$t" && stack_die "${t} is a stack, not a ticket"
        case "$seen" in *" $t "*) stack_die "${t} is named twice" ;; esac
        seen="${seen}${t} "
        B_TICKET+=("$t")
        ;;
    esac
    shift
  done
  [ "${#B_TICKET[@]}" -ge 2 ] || stack_die "a stack needs two or more tickets; one ticket is delivered on its own"
  stack_init
  fetch_base
  check_members ""
  check_reserved "$human"
  check_shared
  build_commits
  check_protected "$human"

  # Claim the next number: no run, local branch or pushed branch has used it.
  n="$( { ls "$RUNS" 2>/dev/null | sed -n 's/^STACK-\([0-9][0-9]*\)$/\1/p'
          git -C "$ROOT" for-each-ref --format='%(refname)' refs/heads/stack | sed -n 's#^refs/heads/stack/STACK-\([0-9][0-9]*\)/.*#\1#p'
          git -C "$ROOT" ls-remote --heads origin 'stack/*' 2>/dev/null | sed -n 's#.*refs/heads/stack/STACK-\([0-9][0-9]*\)/.*#\1#p'
        } | sort -n | tail -n 1 )"
  n=$((10#${n:-0} + 1))
  mkdir -p "$RUNS"
  while ! mkdir "${RUNS}/STACK-${n}" 2>/dev/null; do
    n=$((n + 1))
    [ "$n" -lt 100000 ] || stack_die "could not claim a stack number under ${RUNS}"
  done
  id="STACK-${n}"
  members="$(IFS=,; printf '%s' "${B_TICKET[*]}")"
  # The branch exists at the top before the setup, which attaches it: modules and
  # worktree hooks then work on the commit that is tested, not on the base.
  git -C "$ROOT" branch "stack/${id}/work" "${B_COMMIT[$((${#B_TICKET[@]} - 1))]}" \
    || { rm -rf "${RUNS:?}/STACK-${n}"; stack_die "could not create the branch stack/${id}/work"; }
  setup_out="$(cd "$ROOT" && CONCERTINO_STACK_HUMAN="$human" \
    "${SCRIPT_DIR}/setup-worktree.sh" "$id" "stack/${id}/work" "$speed" "$members")"
  rc=$?
  WT="$(printf '%s\n' "$setup_out" | sed -n 's/^READY worktree=//p')"
  if [ $rc -ne 0 ] || [ -z "$WT" ] || [ "$(stack_run_members "$ROOT" "$id")" != "$members" ]; then
    # A setup that stopped early printed no READY line: ask git for the worktree.
    WT="$(git -C "$ROOT" worktree list --porcelain \
      | awk -v b="branch refs/heads/stack/${id}/work" '/^worktree /{w=substr($0,10)} $0==b{print w}')"
    [ -n "$WT" ] && git -C "$ROOT" worktree remove --force "$WT" >/dev/null 2>&1
    git -C "$ROOT" branch -D "stack/${id}/work" >/dev/null 2>&1
    rm -rf "${RUNS:?}/STACK-${n}"
    stack_die "the stack's run could not be set up (setup-worktree.sh exit ${rc}); nothing was left behind"
  fi
  note_modules "$id" "$WT"
  printf '%s\n' "$setup_out"
  write_attempt "$id" 1 "$human"
}

# --- what an attempt left on GitHub ------------------------------------------------

remote_sha() { # <branch>; prints the sha or nothing, non-zero if unreadable
  local out
  out="$(git -C "$ROOT" ls-remote origin "refs/heads/$1" 2>/dev/null)" || return 1
  printf '%s' "$out" | awk '{print $1}'
}

# Delete the stack's remote branches that are still at the recorded commit.
delete_branches() {
  local i cur
  for ((i = 0; i < M_N; i++)); do
    cur="$(remote_sha "${M_REF[$i]}")" || stack_die "could not list the branches of origin"
    [ -n "$cur" ] || continue
    if [ "$cur" != "${M_COMMIT[$i]}" ]; then
      echo "NOTE left ${M_REF[$i]}: it is at ${cur}, not at the recorded ${M_COMMIT[$i]}"
      continue
    fi
    git -C "$ROOT" push -q --force-with-lease="refs/heads/${M_REF[$i]}:${M_COMMIT[$i]}" origin ":refs/heads/${M_REF[$i]}" >/dev/null 2>&1 \
      || stack_die "could not delete ${M_REF[$i]} on origin"
  done
}

# Was anything of the loaded attempt pushed or opened?
published() {
  local i cur
  for ((i = 0; i < M_N; i++)); do
    [ -n "${M_PR[$i]}" ] && return 0
    cur="$(remote_sha "${M_REF[$i]}")" || stack_die "could not list the branches of origin"
    [ -n "$cur" ] && return 0
  done
  return 1
}

# A PR that an interrupted `open` made may not be in the record: find it by its
# branch, merged ones too, and note it, so that `landed` can read it. Only a PR
# of this repository's own branch at the built commit is ours.
resolve_prs() {
  local i raw live n cur
  published || return 0
  for ((i = 0; i < M_N; i++)); do
    [ -n "${M_PR[$i]}" ] && continue
    raw="$(stack_branch_prs "${M_REF[$i]}")" || exit 1
    live="$(printf '%s' "$raw" | jq -c 'map(select(.state != "CLOSED"))')" || stack_die "could not read the list of pull requests"
    case "$(printf '%s' "$live" | jq 'length')" in
      0)
        # The scripts note a number before they close a PR, so this one was closed
        # by a person: at the built commit, or on a branch that a person moved. One of
        # an older stack that had this number has another commit.
        cur="$(remote_sha "${M_REF[$i]}")" || stack_die "could not list the branches of origin"
        n="$(printf '%s' "$raw" | jq -r --arg c "${M_COMMIT[$i]}" --arg b "$cur" 'map(select(.head == $c or ($b != "" and $b != $c))) | .[0].number // ""')"
        [ -n "$n" ] || continue
        M_PR[i]="$n"
        stack_record_update --argjson i "$i" --argjson n "$n" '.members[$i].pr = $n'
        continue
        ;;
      1) ;;
      *) stack_die "${M_REF[$i]} has more than one pull request; close the ones that are not the stack's by hand" ;;
    esac
    n="$(printf '%s' "$live" | jq -r '.[0].number')"
    [ "$(printf '%s' "$live" | jq -r '.[0].head')" = "${M_COMMIT[$i]}" ] \
      || stack_die "PR #${n} of ${M_REF[$i]} is at another commit than the built ${M_COMMIT[$i]}: look at it, and close it by hand"
    M_PR[i]="$n"
    stack_record_update --argjson i "$i" --argjson n "$n" '.members[$i].pr = $n'
  done
}

# A merge can land at any moment, so every PR is read again before each step
# that takes the attempt apart: a new attempt, or a closed stack, would lose it.
# keep_merged <i> <any|recorded>, with PRV holding PR i: stops the command if it
# is merged. With `recorded` (close), a merge that is already recorded passes,
# and so does one at another head, or into another branch than the base, which
# nothing can record.
keep_merged() {
  local i="$1"
  [ "$(prv '.state // ""')" = MERGED ] || return 0
  if [ "$2" = recorded ]; then
    [ "$(prv '.headRefOid // ""')" = "${M_COMMIT[$i]}" ] || return 0
    [ "$(stack_cjs has-landed "$ROOT" "${M_TICKET[$i]}" "$STACK_ID" "${M_PR[$i]}")" = yes ] && return 0
    stack_fetch_base || stack_fetch_base || stack_die "could not fetch origin/${REC_BASE_BRANCH}, so it is not known whether PR #${M_PR[$i]} landed: run this again"
    stack_landed_on_base "$i" "$(prv '.mergeCommit.oid // ""')" "$(prv '.baseRefName // ""')"
    case $? in
      0) ;;
      1) return 0 ;;
      *) stack_die "$STACK_LAND_MESSAGE" ;;
    esac
  fi
  stack_die "PR #${M_PR[$i]} (${M_TICKET[$i]}) is merged: run stack.sh landed ${STACK_ID}, then stack.sh close ${STACK_ID}"
}

# held <i>, with PRV holding PR i: what a person did to it that says "not this"
# or "not yet", or nothing. A PR that `rebuild` or `close` closes
# is noted in the record first (`closed`), so it is never taken for a person's.
held() {
  case "$(prv '.state // ""')" in
    CLOSED) [ "$(jq -r --argjson i "$1" '.members[$i].closed == true' "$REC" 2>/dev/null)" = true ] || echo "closed" ;;
    OPEN)
      if [ "$(prv '.isDraft')" = true ]; then echo "set to draft"
      elif [ "$(prv '.reviewDecision // ""')" = CHANGES_REQUESTED ]; then echo "reviewed with changes requested"
      elif [ "$(prv '.headRefOid // ""')" != "${M_COMMIT[$1]}" ]; then echo "given another commit"
      elif [ "$(prv '.baseRefName // ""')" != "$(stack_below_ref "$1")" ]; then echo "pointed at another base"
      fi ;;
  esac
}

# keep_hold <i> <any|recorded>, with PRV holding PR i: a person's hold is not
# lost with the PR it sits on. `rebuild` (any) stops on it. `close` (recorded),
# and the rebuild of a stack that a human merges anyway, reserve the ticket,
# which only the owner's `released` lifts. After a merge by hand GitHub pushes
# the other PRs again itself and moves their base, so neither counts then.
keep_hold() {
  local i="$1" t="${M_TICKET[$1]}" why offer within
  [ "$(prv '.state // ""')" != OPEN ] || printf '%s' "$PRV" | jq -e '(.isDraft | type) == "boolean" and has("reviewDecision")
    and (.headRefOid | type) == "string" and (.baseRefName | type) == "string"' >/dev/null 2>&1 \
    || stack_die "GitHub's answer for PR #${M_PR[$i]} has no isDraft, reviewDecision, headRefOid or baseRefName, so it is not known whether a person holds it: run this again"
  why="$(held "$i")"
  [ -n "$why" ] || return 0
  if [ "$2" = any ] && [ "$REC_HUMAN" != true ] && [ "$RUN_HUMAN" != true ]; then
    stack_die "PR #${M_PR[$i]} (${t}) was ${why} by a person, and a rebuild would replace it. Ask them. Once that is undone on GitHub, run this again; or take the stack down with stack.sh close ${STACK_ID}"
  fi
  case "${STATE}:${why}" in
    open:"given another commit"|open:"pointed at another base") [ "$L_MERGED" -eq 0 ] && [ -z "${L_OTHER}${L_AWAY}" ] || return 0 ;;
    open:*|partial:set*|partial:reviewed*|partial:closed) ;;
    *) return 0 ;;
  esac
  offer="$(stack_cjs last-offer "$ROOT" "$t")" || stack_die "could not read the event log of ${t}"
  # none in this delivery: the ticket was cleaned up before its stack was closed
  [ -n "$offer" ] || offer="$(jq -c --argjson i "$i" '.members[$i] | {head, title, body, agent_merge: true}' "$REC")"
  [ "$(printf '%s' "$offer" | jq -r '.agent_merge == true')" = true ] || return 0
  within="$(printf '%s' "$offer" | jq -r '.stack // ""')"
  stack_emit stack.offer "ticket=${t}" "head=$(printf '%s' "$offer" | jq -r '.head // ""')" ${within:+"stack=${within}"} \
    "title=$(printf '%s' "$offer" | jq -r '.title // "" | tostring')" "body=$(printf '%s' "$offer" | jq -r '.body // ""')" \
    "agent_merge=false" "held=PR ${M_PR[$i]} ${why}" || stack_die "${t} could not be reserved, and PR #${M_PR[$i]} was ${why} by a person"
  echo "NOTE PR #${M_PR[$i]} (${t}) was ${why} by a person: the ticket is now reserved. Offer it with released only if the owner frees it"
}
read_pr() { stack_pr_view "${M_PR[$1]}" || stack_die "could not query PR #${M_PR[$1]} via gh: ${PRV}"; }
keep_all_merged() { # <any|recorded>
  local i
  for ((i = 0; i < M_N; i++)); do
    [ -n "${M_PR[$i]}" ] || continue
    read_pr "$i"
    keep_merged "$i" "$1"
    keep_hold "$i" "$1"
  done
}

# Unstack, close the open PRs and delete the branches of the loaded attempt.
# dissolve_attempt <any|recorded>: see keep_merged.
dissolve_attempt() {
  local i raw n out merged="$1"
  published || return 0
  resolve_prs
  n="$REC_NUMBER"
  if [ -z "$n" ] && [ -n "${M_PR[0]}" ]; then
    raw="$(stack_api "repos/{owner}/{repo}/stacks?pull_request=${M_PR[0]}")" || stack_die "could not query stacks via gh: ${raw}"
    n="$(printf '%s' "$raw" | jq -r '.[0].number // ""')"
  fi
  raw=""
  if [ -n "$n" ]; then
    raw="$(stack_api "repos/{owner}/{repo}/stacks/${n}")" || stack_die "could not query the stack via gh: ${raw}"
  fi
  keep_all_merged "$merged"
  if [ -n "$n" ]; then
    if [ "$(printf '%s' "$raw" | jq -r '.open')" != false ]; then
      if ! out="$(stack_api -X POST "repos/{owner}/{repo}/stacks/${n}/unstack")"; then
        raw="$(stack_api "repos/{owner}/{repo}/stacks/${n}")" || raw=""
        [ "$(printf '%s' "$raw" | jq -r '.open' 2>/dev/null)" = false ] || stack_die "could not unstack ${n}: $(printf '%s' "$out" | tr '\n' ' ' | cut -c1-200)"
      fi
    fi
  fi
  for ((i = 0; i < M_N; i++)); do
    [ -n "${M_PR[$i]}" ] || continue
    read_pr "$i"
    keep_merged "$i" "$merged"
    keep_hold "$i" "$merged"
    [ "$(prv '.state // ""')" = OPEN ] || continue
    stack_record_update --argjson i "$i" '.members[$i].closed = true'
    if ! out="$(cd "$ROOT" && gh_json pr close "${M_PR[$i]}")"; then
      read_pr "$i"
      keep_merged "$i" "$merged"
      # still open: a close that follows is a person's
      [ "$(prv '.state // ""')" != OPEN ] || stack_record_update --argjson i "$i" '.members[$i].closed = false'
      stack_die "could not close PR #${M_PR[$i]}: $(printf '%s' "$out" | tr '\n' ' ' | cut -c1-200)"
    fi
  done
  keep_all_merged "$merged"
  delete_branches
}

require_not_merged() {
  resolve_prs
  stack_read_landing || stack_die "$STACK_LAND_MESSAGE"
  [ -z "$L_AWAY" ] || echo "FAIL ${L_AWAY}" >&2
  [ "$L_MERGED" -eq 0 ] && [ -z "$L_OTHER" ] && [ -z "$L_AWAY" ] \
    || stack_die "part of ${STACK_ID} is already merged: run stack.sh landed ${STACK_ID}, then stack.sh close ${STACK_ID}"
}

# --- rebuild ----------------------------------------------------------------------
# Back to the recorded top, with its modules; the commit that was being built is
# not left checked out, or every later command would refuse the worktree.
rebuild_undo() {
  git -C "$WT" reset --hard -q "$TOP" || echo "FAIL could not put ${WT} back on ${TOP}" >&2
  refresh_modules "$STACK_ID" "$WT" || echo "NOTE the modules of ${WT} are not installed" >&2
}

cmd_rebuild() {
  [ "$#" -eq 1 ] || stack_die "usage: stack.sh rebuild <STACK>"
  local human k
  stack_init
  stack_load "$1"
  case "$STATE" in
    open) ;;
    partial) stack_die "${STACK_ID} was merged in part: close it (stack.sh close ${STACK_ID}); the unmerged tickets are free for a new stack" ;;
    *) stack_die "${STACK_ID} is ${STATE}; nothing to rebuild" ;;
  esac
  require_not_merged
  WT="$RUN_WORKTREE"
  stack_require_worktree "$WT"
  local changes
  changes="$(git -C "$WT" status --porcelain --untracked-files=no --ignore-submodules=none 2>&1)" || stack_die "git status failed in the stack's worktree: ${WT}"
  [ -z "$changes" ] || stack_die "the stack's worktree has local changes: ${WT}"
  human="$REC_HUMAN"; k=$((REC_ATTEMPT + 1))
  B_TICKET=("${M_TICKET[@]}")
  fetch_base
  check_members "$STACK_ID"
  check_reserved "$human"
  check_shared
  build_commits
  check_protected "$human"
  # Only now that the new commits exist is the worktree moved, and only once its
  # modules are installed is the old attempt taken down. Anything that stops the
  # rebuild before the new attempt is recorded puts the worktree back.
  trap 'rebuild_undo' EXIT
  git -C "$WT" reset --hard -q "${B_COMMIT[$((${#B_TICKET[@]} - 1))]}" || stack_die "could not put ${WT} on the built top"
  refresh_modules "$STACK_ID" "$WT" || stack_die "${STACK_ID} was not rebuilt: its modules could not be installed"
  dissolve_attempt any
  write_attempt "$STACK_ID" "$k" "$human"
  trap - EXIT
}

# --- open -------------------------------------------------------------------------

# publish <i>: the branch and the PR of member i, adopting what an interrupted
# call left. Sets M_PR[i] and records it.
publish() {
  local i="$1" below cur raw count url n body
  below="$(stack_below_ref "$i")"
  if [ -z "${M_PR[$i]}" ]; then
    cur="$(remote_sha "${M_REF[$i]}")" || stack_die "could not list the branches of origin"
    if [ -z "$cur" ]; then
      # The empty lease: this push only ever creates the branch.
      git -C "$ROOT" push -q --force-with-lease="refs/heads/${M_REF[$i]}:" origin "${M_COMMIT[$i]}:refs/heads/${M_REF[$i]}" >/dev/null 2>&1 \
        || stack_die "could not push ${M_REF[$i]}"
    elif [ "$cur" != "${M_COMMIT[$i]}" ]; then
      stack_die "the branch ${M_REF[$i]} already exists at ${cur}, not at the built ${M_COMMIT[$i]}"
    fi
    raw="$(stack_branch_prs "${M_REF[$i]}")" || exit 1
    # one closed at the built commit is a person's no, and is refused below
    raw="$(printf '%s' "$raw" | jq -c --arg c "${M_COMMIT[$i]}" 'map(select(.state != "CLOSED" or .head == $c))')" || stack_die "could not read the list of pull requests"
    count="$(printf '%s' "$raw" | jq 'length' 2>/dev/null)"
    if [ "$count" = 0 ]; then
      body="${RUNS}/${STACK_ID}/pr-body-${REC_ATTEMPT}-${M_TICKET[$i]}.md"
      {
        cat "${M_BODY[$i]}"
        printf '\n\n---\nPart of stack %s (%s of %s, bottom first: %s). Do not merge this pull request on its own, and do not merge a lower part of the stack: a lower pull request may be green without a full test run.\n' \
          "$STACK_ID" "$((i + 1))" "$M_N" "${M_TICKET[*]}"
      } > "$body" || stack_die "could not write the PR body"
      url="$(cd "$ROOT" && gh_json pr create --head "${M_REF[$i]}" --base "$below" --title "${M_TITLE[$i]}" --body-file "$body")" \
        || stack_die "could not open the PR of ${M_TICKET[$i]}: $(printf '%s' "$url" | tr '\n' ' ' | cut -c1-200)"
      n="$(printf '%s\n' "$url" | sed -n 's#.*/pull/\([0-9][0-9]*\).*#\1#p' | tail -n 1)"
    elif [ "$count" = 1 ] && [ "$(printf '%s' "$raw" | jq -r '.[0].state')" = OPEN ] \
      && [ "$(printf '%s' "$raw" | jq -r '.[0].head')" = "${M_COMMIT[$i]}" ] \
      && [ "$(printf '%s' "$raw" | jq -r '.[0].base')" = "$below" ]; then
      n="$(printf '%s' "$raw" | jq -r '.[0].number')"
    else
      stack_die "${M_REF[$i]} has a pull request that does not match the record"
    fi
    [[ "$n" =~ ^[0-9]+$ ]] || stack_die "gh gave no number for the PR of ${M_TICKET[$i]}"
    M_PR[i]="$n"
    stack_record_update --argjson i "$i" --argjson n "$n" '.members[$i].pr = $n'
    CREATED=1
  fi
  stack_pr_view "${M_PR[$i]}" || stack_die "could not query PR #${M_PR[$i]} via gh: ${PRV}"
  [ "$(prv '.state // ""')" = OPEN ] && [ "$(prv '.headRefOid // ""')" = "${M_COMMIT[$i]}" ] && [ "$(prv '.baseRefName // ""')" = "$below" ] \
    || stack_die "PR #${M_PR[$i]} is not open at ${M_COMMIT[$i]} on ${below}"
}

link_stack() {
  local want raw got
  [ -z "$REC_NUMBER" ] || return 0
  want="$(IFS=,; printf '%s' "${M_PR[*]}")"
  raw="$(stack_api "repos/{owner}/{repo}/stacks?pull_request=${M_PR[0]}")" || stack_die "could not query stacks via gh: ${raw}"
  got="$(printf '%s' "$raw" | jq -r 'if type != "array" then "unreadable" elif length == 0 then "" else (.[0].pull_requests | map(.number | tostring) | join(",")) end' 2>/dev/null)" \
    || stack_die "could not read GitHub's stacks"
  if [ -z "$got" ]; then
    # Linking at once starts two runs per upper PR, one of them cancelled.
    sleep "${CONCERTINO_STACK_LINK_DELAY_SEC:-60}"
    raw="$(printf '%s\n' "${M_PR[@]}" | jq -s '{pull_requests: .}' | stack_api -X POST "repos/{owner}/{repo}/stacks" --input -)" \
      || stack_die "could not link the pull requests: $(printf '%s' "$raw" | tr '\n' ' ' | cut -c1-200)"
    REC_NUMBER="$(printf '%s' "$raw" | jq -r '.number // ""' 2>/dev/null)"
  elif [ "$got" = "$want" ]; then
    REC_NUMBER="$(printf '%s' "$raw" | jq -r '.[0].number // ""')"
  else
    stack_die "PR #${M_PR[0]} is already in another GitHub stack [${got}]"
  fi
  [[ "$REC_NUMBER" =~ ^[0-9]+$ ]] || stack_die "GitHub gave no stack number"
  stack_record_update --argjson n "$REC_NUMBER" '.stackNumber = $n'
}

# Wait until each PR that will get a run for the link has one. Readiness judges
# CI anyway, so running out of time is a NOTE.
wait_for_runs() {
  local raw created i first=1 deadline interval waiting
  raw="$(stack_api "repos/{owner}/{repo}/stacks/${REC_NUMBER}")" || raw=""
  created="$(printf '%s' "$raw" | jq -r '.created_at // ""' 2>/dev/null)"
  [ -n "$created" ] || { echo "NOTE GitHub did not say when the stack was made; not waiting for the new runs"; return 0; }
  # The bottom PR gets a new run only if the repo's workflow listens for
  # `stacked`, which a repo with light lower results does.
  [ "$(jq -r '.agentMerge.stackLowerChecks != null' "$CONFIG" 2>/dev/null)" = true ] && first=0
  deadline=$(($(date +%s) + ${CONCERTINO_CI_WAIT_TIMEOUT_SEC:-540}))
  interval="${CONCERTINO_CI_POLL_INTERVAL_SEC:-20}"
  for ((i = first; i < M_N; i++)); do
    while :; do
      raw="$(stack_api "repos/{owner}/{repo}/actions/runs?head_sha=${M_COMMIT[$i]}&per_page=100")" || raw=""
      waiting="$(printf '%s' "$raw" | jq -r --arg at "$created" 'any(.workflow_runs[]; .created_at >= $at)' 2>/dev/null)"
      [ "$waiting" = true ] && break
      if [ "$(date +%s)" -ge "$deadline" ]; then
        echo "NOTE no workflow run of PR #${M_PR[$i]} started after the link yet; the readiness check judges CI"
        return 0
      fi
      sleep "$interval"
    done
  done
}

cmd_open() {
  [ "$#" -eq 1 ] || stack_die "usage: stack.sh open <STACK>"
  local i rc human
  stack_init
  stack_load "$1"
  [ "$STATE" = open ] || stack_die "${STACK_ID} is ${STATE}; nothing to open"
  stack_require_worktree "$RUN_WORKTREE"
  # As assert-phase.sh delivery asks of a single ticket: the reviews and the one
  # full test run read these files, and only what is committed is merged.
  local changes
  changes="$(git -C "$RUN_WORKTREE" status --porcelain --ignore-submodules=none 2>&1)" \
    || stack_die "git status failed in the stack's worktree: ${RUN_WORKTREE}"
  [ -z "$changes" ] \
    || stack_die "the stack's worktree has uncommitted changes: ${RUN_WORKTREE}. A fix belongs in the ticket's own worktree (offer it again, then stack.sh rebuild ${STACK_ID}); remove the changes here, and review again if a review or test run saw them"
  # The reviews come first: no PR and no CI is spent on a stack that they stop.
  stack_fetch_base || stack_die "could not fetch origin/${REC_BASE_BRANCH}"
  "${SCRIPT_DIR}/check-gate-verdicts.sh" "$RUN_WORKTREE" "$STACK_ID" "$ARCHIVE_PREFIX" "$TOP" "origin/${REC_BASE_BRANCH}" >/dev/null
  rc=$?
  [ $rc -eq 0 ] || { echo "FAIL ${STACK_ID} is not opened: its gates do not hold (see above)" >&2; exit "$rc"; }
  # Nor is a ticket published that was reserved, offered again, landed or
  # refused by its own final gate since the build. A human's stack may hold
  # reserved ones.
  human=false
  { [ "$REC_HUMAN" = true ] || [ "$RUN_HUMAN" = true ]; } && human=true
  stack_check_offers "$human"
  [ "$FAILED" -eq 0 ] && [ "$PROTECTED_MATCH" -eq 0 ] || stack_die "${STACK_ID} is not opened: a ticket may not be published as it was built (see above)"
  CREATED=0
  for ((i = 0; i < M_N; i++)); do publish "$i"; done
  link_stack
  wait_for_runs
  stack_emit stack.opened "ticket=${STACK_ID}" "stack=${STACK_ID}" "attempt=${REC_ATTEMPT}" "github_stack=${REC_NUMBER}" \
    || echo "NOTE stack.opened could not be recorded"
  echo "OPENED stack=${STACK_ID} github_stack=${REC_NUMBER}"
  for ((i = 0; i < M_N; i++)); do
    echo "PR ticket=${M_TICKET[$i]} pr=${M_PR[$i]} head=${M_COMMIT[$i]}"
  done
}

# --- landed -----------------------------------------------------------------------
cmd_landed() {
  [ "$#" -eq 1 ] || stack_die "usage: stack.sh landed <STACK>"
  local i last=-1 done_list="" open_list=""
  stack_init
  stack_load "$1"
  resolve_prs
  stack_read_landing || stack_die "$STACK_LAND_MESSAGE"
  [ -z "$L_OTHER" ] || echo "FAIL merged at another head than recorded, so it is on ${REC_BASE_BRANCH} unaudited: ${L_OTHER}" >&2
  [ -z "$L_AWAY" ] || echo "FAIL ${L_AWAY}; stack.sh close ${STACK_ID} frees it" >&2
  if [ "$L_MERGED" -eq "$M_N" ]; then
    stack_report_landed
    return 0
  fi
  [ "$L_MERGED" -gt 0 ] || stack_die "nothing of ${STACK_ID} is on ${REC_BASE_BRANCH} at its recorded head"
  for ((i = 0; i < M_N; i++)); do
    if [ "${L_AT[$i]}" = 1 ]; then
      echo "LANDED ticket=${M_TICKET[$i]} pr=${M_PR[$i]} commit=${L_COMMIT[$i]:-unknown} head=${M_COMMIT[$i]}"
      stack_record_landing "$i"
      done_list="${done_list:+${done_list},}${M_TICKET[$i]}"
      last=$i
    else
      open_list="${open_list:+${open_list},}${M_TICKET[$i]}"
    fi
  done
  stack_record_stack_landing false "$last"
  echo "PARTIAL stack=${STACK_ID} landed=${done_list} open=${open_list}: close it (stack.sh close ${STACK_ID}) before anything else"
  [ -z "$L_OTHER" ] && [ -z "$L_AWAY" ]
}

# --- close ------------------------------------------------------------------------
cmd_close() {
  [ "$#" -eq 1 ] || stack_die "usage: stack.sh close <STACK>"
  local i t
  stack_init
  stack_load "$1"
  if [ "$STATE" = landed ]; then
    delete_branches
    echo "CLOSED stack=${STACK_ID} landed: its remote branches are gone"
    return 0
  fi
  if [ "$STATE" != abandoned ]; then
    resolve_prs
    stack_read_landing || stack_die "$STACK_LAND_MESSAGE"
    for ((i = 0; i < M_N; i++)); do
      t="${M_TICKET[$i]}"
      [ "${L_AT[$i]}" = 0 ] || [ "$(stack_cjs has-landed "$ROOT" "$t" "$STACK_ID" "${M_PR[$i]}")" = yes ] \
        || stack_die "PR #${M_PR[$i]} (${t}) is merged and not recorded: run stack.sh landed ${STACK_ID} first, then stack.sh close ${STACK_ID}"
    done
    [ -z "$L_OTHER" ] || echo "NOTE merged at another head than recorded: ${L_OTHER}"
    [ -z "$L_AWAY" ] || echo "NOTE ${L_AWAY}"
  fi
  dissolve_attempt recorded
  if [ "$STATE" != abandoned ]; then
    stack_emit stack.abandoned "ticket=${STACK_ID}" "stack=${STACK_ID}" "attempt=${REC_ATTEMPT}" \
      || stack_die "stack.abandoned could not be recorded"
  fi
  echo "ABANDONED stack=${STACK_ID}: its unmerged tickets are free for a new stack or a normal delivery; a reserved one only for a human to merge"
}

[ "$#" -ge 1 ] || stack_die "$USAGE"
COMMAND="$1"; shift
case "$COMMAND" in
  offer)   cmd_offer "$@" ;;
  build)   cmd_build "$@" ;;
  rebuild) cmd_rebuild "$@" ;;
  open)    cmd_open "$@" ;;
  landed)  cmd_landed "$@" ;;
  close)   cmd_close "$@" ;;
  *) stack_die "$USAGE" ;;
esac
