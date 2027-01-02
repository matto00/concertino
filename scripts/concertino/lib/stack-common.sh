#!/usr/bin/env bash
# concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/lib/stack-common.sh (the next sync overwrites local edits)
# lib/stack-common.sh (CON-323): shared by stack.sh, check-stack-readiness.sh
# and merge-stack.sh: the run's record, the comparison with GitHub, what landed
# and the landing events. Source it after `set -uo pipefail`.
#
# The record of attempt k is <main checkout>/.concertino/runs/STACK-<n>/
# attempt-<k>.json, named by that run's latest stack.built event:
#   { stack, attempt, base, baseBranch, human, stackNumber, members: [
#       { ticket, head, branch, commit, tree, ref, title, body, pr } ] }
# `head` and `branch` are the member's own; `commit`, `tree` and `ref` are the
# stack's. Every GitHub answer is checked field by field: a missing one refuses.

# gh must talk to the repo this checkout belongs to, not one the environment names.
unset GH_REPO GH_HOST

STACK_LIB_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
STACK_SCRIPT_DIR="$(cd "${STACK_LIB_DIR}/.." && pwd)"
# shellcheck disable=SC1091
source "${STACK_LIB_DIR}/pr-reconcile.sh" || { echo "FAIL lib/pr-reconcile.sh is missing (run \`concertino sync\`)" >&2; exit 1; }
# shellcheck disable=SC1091
source "${STACK_LIB_DIR}/stack-run.sh" || { echo "FAIL lib/stack-run.sh is missing (run \`concertino sync\`)" >&2; exit 1; }

stack_die() {
  echo "FAIL $*" >&2
  exit 1
}

# Sets ROOT, RUNS, CONFIG, BASE_BRANCH and ARCHIVE_PREFIX from the current
# directory's repository.
stack_init() {
  local common
  common="$(git rev-parse --git-common-dir 2>/dev/null)" || stack_die "not inside a git repository"
  case "$common" in
    /*) ;;
     *) common="$(cd "$common" 2>/dev/null && pwd)" || stack_die "could not resolve the git directory" ;;
  esac
  ROOT="$(cd "$(dirname "$common")" 2>/dev/null && pwd)" || stack_die "could not resolve the main checkout"
  RUNS="${ROOT}/.concertino/runs"
  CONFIG="${ROOT}/concertino.config.json"
  [ -f "$CONFIG" ] || stack_die "no concertino.config.json in the main checkout (${ROOT})"
  # shellcheck disable=SC1091
  if [ -f "${STACK_SCRIPT_DIR}/.concertino.env" ]; then
    source "${STACK_SCRIPT_DIR}/.concertino.env"
  elif [ -f "${ROOT}/scripts/concertino/.concertino.env" ]; then
    source "${ROOT}/scripts/concertino/.concertino.env"
  fi
  BASE_BRANCH="${CONCERTINO_BASE_BRANCH:-main}"
  ARCHIVE_PREFIX="$(node "${STACK_LIB_DIR}/merge-settings.cjs" archive-prefix "$CONFIG" 2>&1)" \
    || stack_die "could not derive the planning-artifact prefix: ${ARCHIVE_PREFIX}"
  [ -n "$ARCHIVE_PREFIX" ] || stack_die "the planning-artifact prefix is empty"
}

stack_cjs() { node "${STACK_LIB_DIR}/stack.cjs" "$@"; }

# stack_emit <kind> k=v...: returns non-zero, with a reason, if not recorded.
stack_emit() {
  local out
  out="$(cd "$ROOT" && CONCERTINO_ROLE=script "${STACK_SCRIPT_DIR}/emit-event.sh" "$@")" || return 1
  case "$out" in "RECORDED "*) return 0 ;; *) return 1 ;; esac
}

# stack_load <STACK>: the current record. Sets STACK_ID, REC (its path), M_N,
# the M_* arrays (bottom first), REC_BASE, REC_BASE_BRANCH, REC_HUMAN,
# REC_ATTEMPT, REC_NUMBER (GitHub's stack number), RUN_WORKTREE, RUN_BRANCH,
# RUN_HUMAN, TOP and STATE.
stack_load() {
  local built run
  STACK_ID="$(printf '%s' "$1" | tr '[:lower:]' '[:upper:]')"
  stack_run_members "$ROOT" "$STACK_ID" >/dev/null || stack_die "${STACK_ID} is not a stack run"
  built="$(stack_cjs built "$ROOT" "$STACK_ID")" || stack_die "could not read the event log of ${STACK_ID}"
  REC="$(printf '%s' "$built" | jq -r '.record // ""' 2>/dev/null)"
  [ -n "$REC" ] && [ -f "$REC" ] || stack_die "${STACK_ID} has no built record"
  jq -e --arg id "$STACK_ID" '
    def s: type == "string" and . != "";
    .stack == $id and (.attempt | type) == "number" and (.base | s) and (.baseBranch | s)
    and (.human | type) == "boolean" and (.members | type) == "array" and (.members | length) > 0
    and all(.members[]; (.ticket | s) and (.head | s) and (.branch | s) and (.commit | s)
      and (.tree | s) and (.ref | s) and (.title | s) and (.body | s))' "$REC" >/dev/null 2>&1 \
    || stack_die "the record ${REC} is incomplete"
  M_N="$(jq '.members | length' "$REC")"
  mapfile -t M_TICKET < <(jq -r '.members[].ticket' "$REC")
  mapfile -t M_HEAD < <(jq -r '.members[].head' "$REC")
  mapfile -t M_BRANCH < <(jq -r '.members[].branch' "$REC")
  mapfile -t M_COMMIT < <(jq -r '.members[].commit' "$REC")
  mapfile -t M_TREE < <(jq -r '.members[].tree' "$REC")
  mapfile -t M_REF < <(jq -r '.members[].ref' "$REC")
  mapfile -t M_TITLE < <(jq -r '.members[].title' "$REC")
  mapfile -t M_BODY < <(jq -r '.members[].body' "$REC")
  mapfile -t M_PR < <(jq -r '.members[] | .pr // ""' "$REC")
  REC_BASE="$(jq -r '.base' "$REC")"
  REC_BASE_BRANCH="$(jq -r '.baseBranch' "$REC")"
  REC_HUMAN="$(jq -r '.human' "$REC")"
  REC_ATTEMPT="$(jq -r '.attempt' "$REC")"
  REC_NUMBER="$(jq -r '.stackNumber // ""' "$REC")"
  TOP="${M_COMMIT[$((M_N - 1))]}"
  run="$(stack_cjs run "$ROOT" "$STACK_ID")" || stack_die "could not read the run.start of ${STACK_ID}"
  RUN_WORKTREE="$(printf '%s' "$run" | jq -r '.worktree // ""' 2>/dev/null)"
  RUN_BRANCH="$(printf '%s' "$run" | jq -r '.branch // ""' 2>/dev/null)"
  RUN_HUMAN="$(printf '%s' "$run" | jq -r '.human == true' 2>/dev/null)"
  [ -n "$RUN_WORKTREE" ] && [ -n "$RUN_BRANCH" ] || stack_die "the run.start of ${STACK_ID} has no worktree or branch"
  STATE="$(stack_cjs state "$ROOT" "$STACK_ID")" || stack_die "could not read the state of ${STACK_ID}"
}

# stack_record_update <jq arguments...>: rewrites the record in place.
stack_record_update() {
  jq "$@" "$REC" > "${REC}.tmp" && mv "${REC}.tmp" "$REC" || stack_die "could not write ${REC}"
}

# stack_check_offers <human true|false>: every member's latest offer still lets
# an agent merge it and is still the built head, and so is its branch; it has
# not landed since, and its own final gate has not refused it since the build.
# Used by `open`, the readiness check and the last read before the merge. Local
# reads only. The caller defines `fail` and sets PROTECTED_MATCH.
stack_check_offers() {
  local human="$1" i t offer got
  for ((i = 0; i < M_N; i++)); do
    t="${M_TICKET[$i]}"
    offer="$(stack_cjs offer "$ROOT" "$t")" || offer=""
    if [ -z "$offer" ]; then
      fail "${t} has no offer in its current run: offer it again and rebuild"
      continue
    fi
    if [ "$(printf '%s' "$offer" | jq -r '.agent_merge == true')" != true ]; then
      if [ "$human" = true ]; then
        echo "NOTE ${t} is reserved: a human merges this stack" >&2
      else
        PROTECTED_MATCH=1
        echo "RESERVED ${t}: its latest offer says no agent may merge it" >&2
      fi
    fi
    got="$(printf '%s' "$offer" | jq -r '.head // ""')"
    [ "$got" = "${M_HEAD[$i]}" ] || fail "${t} was offered again at ${got}, the stack holds ${M_HEAD[$i]}: rebuild the stack"
    got="$(git -C "$ROOT" rev-parse --verify --quiet "refs/heads/${M_BRANCH[$i]}^{commit}" 2>/dev/null)"
    [ "$got" = "${M_HEAD[$i]}" ] || fail "${t}: its branch ${M_BRANCH[$i]} is at ${got:-no commit}, the stack holds ${M_HEAD[$i]}: offer it again and rebuild the stack"
    got="$(stack_cjs landed-since-offer "$ROOT" "$t")" || got="its event log cannot be read"
    [ -z "$got" ] || fail "${t} has landed since its last offer, or that cannot be told (${got}): close this stack"
    got="$(stack_cjs late-refusal "$ROOT" "$t" "$STACK_ID" "${M_HEAD[$i]}")" || got="its event log cannot be read"
    [ -z "$got" ] || fail "${t}: its own final gate does not hold (${got}): fix it, offer it again and rebuild the stack, or have the owner clear it"
  done
}

# The run's own worktree and branch, at the built top. Local changes are not
# looked at here.
stack_require_worktree() {
  local here run_phys branch
  here="$(cd "$1" 2>/dev/null && pwd -P)" || stack_die "no worktree at $1"
  run_phys="$(cd "$RUN_WORKTREE" 2>/dev/null && pwd -P)" || stack_die "the stack's worktree is missing: ${RUN_WORKTREE}"
  [ "$here" = "$run_phys" ] || stack_die "not ${STACK_ID}'s worktree: this is ${here}, the run's is ${run_phys}"
  branch="$(git -C "$run_phys" symbolic-ref --short -q HEAD 2>/dev/null)" || stack_die "HEAD is detached; expected ${RUN_BRANCH}"
  [ "$branch" = "$RUN_BRANCH" ] || stack_die "the worktree is on ${branch}, the run's branch is ${RUN_BRANCH}"
  [ "$(git -C "$run_phys" rev-parse HEAD 2>/dev/null)" = "$TOP" ] \
    || stack_die "HEAD is not the built top ${TOP}: nothing is committed on a stack. If a rebuild was killed, or something was committed here, run: git -C ${run_phys} reset --hard ${TOP} (and then repeat), or stack.sh close ${STACK_ID}"
}

# --- GitHub ------------------------------------------------------------------

# stack_api <gh api arguments...>: stdout of gh, or its error text on failure.
stack_api() { (cd "$ROOT" && gh_json api "$@"); }

# stack_pr_view <number>: sets PRV. Returns gh's exit code.
stack_pr_view() {
  PRV="$(cd "$ROOT" && gh_json pr view "$1" --json number,state,headRefOid,headRefName,baseRefName,isCrossRepository,isDraft,mergeCommit,mergeable,mergeStateStatus,reviewDecision)"
}

# stack_judge_state <json>: can this PR be merged now? The test a single ticket
# gets (check-merge-readiness.sh), for every member. 0 yes; 2 GitHub is still
# working it out; 1 no. STACK_STATE_MESSAGE says why. A missing field refuses,
# and only CLEAN, MERGEABLE and no outstanding review pass.
stack_judge_state() {
  local status mergeable review
  STACK_STATE_MESSAGE="GitHub's answer has no mergeable, mergeStateStatus or reviewDecision"
  printf '%s' "$1" | jq -e 'has("reviewDecision") and ((.reviewDecision | type) as $t | $t == "string" or $t == "null")
    and (.mergeable | type) == "string" and (.mergeStateStatus | type) == "string"' >/dev/null 2>&1 || return 1
  status="$(printf '%s' "$1" | jq -r '.mergeStateStatus')"
  mergeable="$(printf '%s' "$1" | jq -r '.mergeable')"
  review="$(printf '%s' "$1" | jq -r '.reviewDecision // ""')"
  case "$review" in
    ""|APPROVED) ;;
    *) STACK_STATE_MESSAGE="branch protection requires human review (${review})"; return 1 ;;
  esac
  case "$mergeable" in
    MERGEABLE|UNKNOWN) ;;
    *) STACK_STATE_MESSAGE="it has a conflict (${mergeable})"; return 1 ;;
  esac
  case "$status" in
    CLEAN) [ "$mergeable" = MERGEABLE ] && return 0 ;;
    UNKNOWN) ;;
    BEHIND|DIRTY|UNSTABLE|BLOCKED) STACK_STATE_MESSAGE="not mergeable: ${status}"; return 1 ;;
    *) STACK_STATE_MESSAGE="mergeability not yet determined: ${status}"; return 1 ;;
  esac
  STACK_STATE_MESSAGE="mergeability not yet determined: ${status} (${mergeable})"
  return 2
}
# prv <jq expression>: one field of PRV; "null" for a missing boolean.
prv() { printf '%s' "$PRV" | jq -r "$1" 2>/dev/null; }

# stack_branch_prs <branch>: the pull requests of this repository's OWN branch,
# as [{number, state: OPEN|MERGED|CLOSED, head, base}]. Never `gh pr list
# --head`: that matches the branch name alone, so anyone's fork of a public
# repository could offer a pull request of the same name. `head=<owner>:<branch>`
# cannot return a fork's, and each answer's repository is checked all the same.
# Prints a FAIL line and returns 1 if the answer cannot be trusted.
stack_branch_prs() {
  local encoded raw
  encoded="$(jq -rn --arg b "$1" '$b | @uri')" && [ -n "$encoded" ] || { echo "FAIL could not encode the branch $1" >&2; return 1; }
  raw="$(stack_api "repos/{owner}/{repo}/pulls?head={owner}:${encoded}&state=all&per_page=100")" \
    || { echo "FAIL could not list the pull requests of $1 via gh: $(printf '%s' "$raw" | tr '\n' ' ' | cut -c1-200)" >&2; return 1; }
  printf '%s' "$raw" | jq -e --arg b "$1" 'type == "array" and length < 100 and all(.[];
      (.number | type) == "number" and (.state == "open" or .state == "closed") and has("merged_at")
      and .head.ref == $b and (.head.sha | type) == "string" and (.base.ref | type) == "string"
      and (.head.repo.full_name | type) == "string" and (.base.repo.full_name | type) == "string")' >/dev/null 2>&1 \
    || { echo "FAIL GitHub's list of the pull requests of $1 lacks a field, is too long to be whole, or is not for that branch" >&2; return 1; }
  printf '%s' "$raw" | jq -c '[.[] | select(.head.repo.full_name == .base.repo.full_name)
    | {number, state: (if .merged_at != null then "MERGED" elif .state == "open" then "OPEN" else "CLOSED" end), head: .head.sha, base: .base.ref}]'
}

stack_below_ref() { if [ "$1" -eq 0 ]; then printf '%s' "$REC_BASE_BRANCH"; else printf '%s' "${M_REF[$(($1 - 1))]}"; fi; }

# stack_compare_github [final]: GitHub's stack and every PR against the record.
# Prints one FAIL line per difference and returns 1. `final`, the last read
# before the merge request, also judges each PR's state and reviews.
stack_compare_github() {
  local bad=0 raw i n want got final="${1:-}"
  _sf() { echo "FAIL $*" >&2; bad=1; }
  [ -n "$REC_NUMBER" ] || { _sf "${STACK_ID} has no GitHub stack recorded: run stack.sh open ${STACK_ID}"; return 1; }
  raw="$(stack_api "repos/{owner}/{repo}/stacks/${REC_NUMBER}")" \
    || { _sf "could not query the stack via gh: $(printf '%s' "$raw" | tr '\n' ' ' | cut -c1-200)"; return 1; }
  [ "$(printf '%s' "$raw" | jq -r '.open' 2>/dev/null)" = true ] || _sf "GitHub's stack ${REC_NUMBER} is not open"
  got="$(printf '%s' "$raw" | jq -r '.base.ref // ""' 2>/dev/null)"
  [ "$got" = "$REC_BASE_BRANCH" ] || _sf "GitHub's stack ${REC_NUMBER} is on '${got}', not on ${REC_BASE_BRANCH}"
  want="$(IFS=,; printf '%s' "${M_PR[*]}")"
  got="$(printf '%s' "$raw" | jq -r '[.pull_requests[].number] | map(tostring) | join(",")' 2>/dev/null)"
  [ "$got" = "$want" ] || _sf "GitHub's stack holds the pull requests [${got}], the record has [${want}]"
  for ((i = 0; i < M_N; i++)); do
    n="${M_PR[$i]}"
    got="$(printf '%s' "$raw" | jq -r --argjson n "${n:-0}" '.pull_requests[] | select(.number == $n) | .head.sha // ""' 2>/dev/null)"
    [ "$got" = "${M_COMMIT[$i]}" ] || _sf "PR #${n} (${M_TICKET[$i]}): the stack's head is '${got}', not the recorded ${M_COMMIT[$i]}"
    stack_pr_view "$n" || { _sf "could not query PR #${n} via gh: $(printf '%s' "$PRV" | tr '\n' ' ' | cut -c1-200)"; continue; }
    [ "$(prv '.state // ""')" = OPEN ] || _sf "PR #${n} (${M_TICKET[$i]}) is $(prv '.state // "in an unknown state"'), not open"
    [ "$(prv '.isDraft')" = false ] || _sf "PR #${n} (${M_TICKET[$i]}) is a draft, or gh did not say"
    [ "$(prv '.isCrossRepository')" = false ] || _sf "PR #${n} (${M_TICKET[$i]}) comes from another repository, or gh did not say"
    got="$(prv '.headRefOid // ""')"
    [ "$got" = "${M_COMMIT[$i]}" ] || _sf "PR #${n} (${M_TICKET[$i]}): head is '${got}', not the recorded ${M_COMMIT[$i]}"
    got="$(prv '.headRefName // ""')"
    [ "$got" = "${M_REF[$i]}" ] || _sf "PR #${n} (${M_TICKET[$i]}): branch is '${got}', not ${M_REF[$i]}"
    got="$(prv '.baseRefName // ""')"
    [ "$got" = "$(stack_below_ref "$i")" ] || _sf "PR #${n} (${M_TICKET[$i]}): base is '${got}', not $(stack_below_ref "$i")"
    if [ -n "$final" ]; then
      stack_judge_state "$PRV" || _sf "PR #${n} (${M_TICKET[$i]}): ${STACK_STATE_MESSAGE}"
    fi
  done
  return "$bad"
}

# stack_check_base <worktree>: the fetched base is exactly the commit below the
# bottom one. 0 yes, 1 error, 6 the base moved (STACK_BASE_MESSAGE says how).
stack_check_base() {
  local bottom="${M_COMMIT[0]}" rc parent
  pr_base_contained "$1" "$REC_BASE_BRANCH" "$bottom"
  rc=$?
  if [ $rc -eq 6 ]; then
    STACK_BASE_MESSAGE="$(printf '%s\n' "$PR_BASE_MESSAGE" | sed '$d')"$'\n'"rebuild needed: stack.sh rebuild ${STACK_ID}"
    return 6
  fi
  [ $rc -eq 0 ] || { STACK_BASE_MESSAGE="$PR_BASE_MESSAGE"; return 1; }
  parent="$(git -C "$1" rev-list --parents -n 1 "$bottom" 2>/dev/null)"
  if [ "$parent" != "${bottom} ${PR_BASE_SHA}" ]; then
    STACK_BASE_MESSAGE="BASE-MOVED base=${PR_BASE_SHA} head=${TOP} missing=0"$'\n'"the stack was not built on the current ${REC_BASE_BRANCH}; rebuild needed: stack.sh rebuild ${STACK_ID}"
    return 6
  fi
  return 0
}

# --- what landed ---------------------------------------------------------------

# stack_landed_on_base <i> <commit> <branch it was merged into>: is that commit
# on the base? GitHub's "merged" does not say so: an upper PR's base is the
# branch below it. Call it after stack_fetch_base, which must follow the read of
# the PR. 0 yes; 1 no, it went to another branch; 2 cannot tell. For 1 and 2
# STACK_LAND_MESSAGE says so. A PR that landed with its stack may still name the
# branch below, so 1 needs proof: that branch holds the commit, or the commit
# sits on the stack's own commit below, which a landed one never does.
stack_landed_on_base() {
  local pr="PR #${M_PR[$1]} (${M_TICKET[$1]})" away=0
  if [ -z "$2" ]; then
    STACK_LAND_MESSAGE="${pr} is merged, but GitHub gave no merge commit, so nothing is recorded: run stack.sh landed ${STACK_ID} again later"
    return 2
  fi
  git -C "$ROOT" merge-base --is-ancestor "$2" "refs/remotes/origin/${REC_BASE_BRANCH}" 2>/dev/null && return 0
  if [ -n "$3" ] && [ "$3" != "$REC_BASE_BRANCH" ]; then
    if git -C "$ROOT" fetch --no-tags origin "+refs/heads/$3:refs/remotes/origin/$3" >/dev/null 2>&1 \
      && git -C "$ROOT" merge-base --is-ancestor "$2" "refs/remotes/origin/$3" 2>/dev/null; then
      away=1
    elif [ "$1" -gt 0 ]; then
      # the branch may be gone: ask for the commit itself
      git -C "$ROOT" cat-file -e "$2^{commit}" 2>/dev/null || git -C "$ROOT" fetch --no-tags origin "$2" >/dev/null 2>&1
      git -C "$ROOT" merge-base --is-ancestor "${M_COMMIT[$(($1 - 1))]}" "$2" 2>/dev/null && away=1
    fi
  fi
  if [ "$away" -eq 0 ]; then
    STACK_LAND_MESSAGE="${pr} is merged as $2, but the fetched ${REC_BASE_BRANCH} does not hold that commit, so nothing is recorded: run stack.sh landed ${STACK_ID} again later"
    return 2
  fi
  STACK_LAND_MESSAGE="${pr} was merged into $3, not into ${REC_BASE_BRANCH}, so its ticket has not landed"
  return 1
}

# stack_read_landing: views every PR. Sets L_MERGED (count merged at the
# recorded head and on the base), L_OTHER (PRs merged at another head), L_AWAY
# (PRs merged into another branch than the base), L_AT[i] (1/0) and L_COMMIT[i].
# Returns 1, with STACK_LAND_MESSAGE, if any read is incomplete or it cannot be
# told whether a merged PR is on the base.
stack_read_landing() {
  local i state head merged=0 into=()
  L_MERGED=0; L_OTHER=""; L_AWAY=""; L_AT=(); L_COMMIT=(); STACK_LAND_MESSAGE=""
  for ((i = 0; i < M_N; i++)); do
    L_AT[i]=0; L_COMMIT[i]=""; into[i]=""
    [ -n "${M_PR[$i]}" ] || continue
    stack_pr_view "${M_PR[$i]}" \
      || { STACK_LAND_MESSAGE="could not query PR #${M_PR[$i]} via gh: $(printf '%s' "$PRV" | tr '\n' ' ' | cut -c1-200)"; return 1; }
    state="$(prv '.state // ""')"
    case "$state" in
      OPEN|CLOSED) continue ;;
      MERGED) ;;
      *) STACK_LAND_MESSAGE="gh gave no state for PR #${M_PR[$i]}"; return 1 ;;
    esac
    head="$(prv '.headRefOid // ""')"
    if [ "$head" != "${M_COMMIT[$i]}" ]; then
      L_OTHER="${L_OTHER}#${M_PR[$i]} at ${head:-an unknown head}, not ${M_COMMIT[$i]}; "
      continue
    fi
    L_AT[i]=1
    L_COMMIT[i]="$(prv '.mergeCommit.oid // ""')"
    into[i]="$(prv '.baseRefName // ""')"
    merged=1
  done
  [ "$merged" -eq 1 ] || return 0
  stack_fetch_base || stack_fetch_base \
    || { STACK_LAND_MESSAGE="could not fetch origin/${REC_BASE_BRANCH}, so it is not known what landed and nothing is recorded: run stack.sh landed ${STACK_ID} again"; return 1; }
  for ((i = 0; i < M_N; i++)); do
    [ "${L_AT[$i]}" = 1 ] || continue
    stack_landed_on_base "$i" "${L_COMMIT[$i]}" "${into[$i]}"
    case $? in
      0) L_MERGED=$((L_MERGED + 1)) ;;
      1) L_AT[i]=0; L_AWAY="${L_AWAY:+${L_AWAY}; }${STACK_LAND_MESSAGE}" ;;
      *) return 1 ;;
    esac
  done
  return 0
}

stack_fetch_base() {
  git -C "$ROOT" fetch --no-tags origin "+refs/heads/${REC_BASE_BRANCH}:refs/remotes/origin/${REC_BASE_BRANCH}" >/dev/null 2>&1
}

# stack_record_landing <i>: the member's stack.landed, once.
stack_record_landing() {
  local i="$1" t="${M_TICKET[$1]}" pr="${M_PR[$1]}"
  [ "$(stack_cjs has-landed "$ROOT" "$t" "$STACK_ID" "$pr")" = yes ] && return 0
  [ -n "${L_COMMIT[$i]}" ] || { echo "NOTE ${t}: GitHub gave no merge commit, so no landing is recorded; run stack.sh landed ${STACK_ID}"; return 0; }
  stack_emit stack.landed "ticket=${t}" "stack=${STACK_ID}" "pr=${pr}" "commit=${L_COMMIT[$i]}" \
    "head=${M_HEAD[$i]}" "stack_head=${M_COMMIT[$i]}" \
    || echo "NOTE ${t}: the landing could not be recorded; run stack.sh landed ${STACK_ID}"
}

# stack_record_stack_landing <true|false> <i>: the stack's own stack.landed, up
# to member i. `head` is the built top, the tip of the stack's local branch.
stack_record_stack_landing() {
  local complete="$1" i="$2" pr="${M_PR[$2]}" partial=""
  [ "$complete" = true ] || partial=partial
  [ "$(stack_cjs has-landed "$ROOT" "$STACK_ID" "$STACK_ID" "$pr" ${partial:+"$partial"})" = yes ] && return 0
  [ -n "${L_COMMIT[$i]}" ] || return 0
  stack_emit stack.landed "ticket=${STACK_ID}" "stack=${STACK_ID}" "pr=${pr}" "commit=${L_COMMIT[$i]}" \
    "head=${TOP}" "complete=${complete}" \
    || echo "NOTE the landing of ${STACK_ID} could not be recorded; run stack.sh landed ${STACK_ID}"
}

# stack_report_landed: every PR is merged at its recorded head (L_* are read).
# Compares what landed with those heads, records it and prints the report:
#   MERGED stack= commit= base= method=squash
#   RACED ... / RACE-CHECK unknown   if the base moved under the merge
#   LANDED ticket= pr= commit= head=  per ticket
stack_report_landed() {
  local i prev="$REC_BASE" raced=0 unknown="" c ours="" others landed_tree audited_tree
  stack_fetch_base || stack_fetch_base
  echo "MERGED stack=${STACK_ID} commit=${L_COMMIT[$((M_N - 1))]:-unknown} base=${REC_BASE} method=squash"
  for ((i = 0; i < M_N; i++)); do
    c="${L_COMMIT[$i]}"
    if [ -z "$c" ] || ! git -C "$ROOT" cat-file -e "${c}^{commit}" 2>/dev/null; then
      unknown="the merge commit of ${M_TICKET[$i]} (${c:-none given}) is not in this repository"
      break
    fi
    [ "$(git -C "$ROOT" rev-list --parents -n 1 "$c" 2>/dev/null)" = "${c} ${prev}" ] || raced=1
    # the audited head's own tree, not the record's note of it
    # Two trees that cannot be read are not equal trees (CON-352).
    landed_tree="$(git -C "$ROOT" rev-parse "${c}^{tree}" 2>/dev/null)" || landed_tree=""
    audited_tree="$(git -C "$ROOT" rev-parse "${M_COMMIT[$i]}^{tree}" 2>/dev/null)" || audited_tree=""
    { [ -n "$landed_tree" ] && [ "$landed_tree" = "$audited_tree" ]; } || raced=1
    ours="${ours} ${c}"
    prev="$c"
  done
  if [ -n "$unknown" ]; then
    echo "RACE-CHECK unknown: ${unknown}"
  elif [ "$raced" -ne 0 ]; then
    echo "RACED the commits on ${REC_BASE_BRANCH} are not the audited ones on the checked base; they were never tested this way:"
    others="$(git -C "$ROOT" log --format='%H %s' "${REC_BASE}..${prev}" 2>/dev/null)"
    for c in $ours; do others="$(printf '%s\n' "$others" | grep -v "^${c} " || true)"; done
    if [ -n "$others" ]; then
      printf '%s\n' "$others" | head -n 10
    else
      echo "(no other commit was found, but a landed tree differs from its audited head's)"
    fi
  fi
  for ((i = 0; i < M_N; i++)); do
    echo "LANDED ticket=${M_TICKET[$i]} pr=${M_PR[$i]} commit=${L_COMMIT[$i]:-unknown} head=${M_COMMIT[$i]}"
    stack_record_landing "$i"
  done
  stack_record_stack_landing true $((M_N - 1))
}
