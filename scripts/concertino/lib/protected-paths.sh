#!/usr/bin/env bash
# concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/lib/protected-paths.sh (the next sync overwrites local edits)
# lib/protected-paths.sh (CON-323): the one check of `agentMerge.protectedPaths`,
# moved unchanged out of check-merge-readiness.sh (CON-193, CON-222) so that the
# stack scripts use the same code. Source it; it defines functions only.
#
# The caller defines `fail <text>` and sets PROTECTED_MATCH=0 before a call.
#
# protected_paths_load <main checkout> <repo root of these scripts>
#   Sets PROTECTED_PATTERNS from the main checkout's config. A value that is not
#   an array prints PROTECTED and sets PROTECTED_MATCH=1; anything unreadable or
#   malformed is reported through `fail`, and leaves no pattern loaded.
#
# protected_paths_match <git dir> <from> <to> [label]
#   One "PROTECTED <path><label>" line on stderr per path in from..to that
#   matches a loaded pattern, and PROTECTED_MATCH=1. A moved, added or removed
#   submodule also matches a pattern that points inside it (CON-359).

PROTECTED_PATTERNS=()

# protected_pattern_reaches <pattern> <path>: the pattern can name something at
# or below the path. Compared segment by segment, without the empty and `.`
# segments, which git drops too. A segment with `**` (git can read it across
# `/`, as in `vend**`) or with more than a plain `[abc]` class (a class can hold
# a `/`) reaches everything that starts with its literal beginning.
protected_pattern_reaches() (
  LC_ALL=C
  plain='^([^][*]|[*]|\[[A-Za-z0-9_-]+\])*$'
  mapfile -d / -t parts < <(printf '%s' "$1")
  want=()
  for seg in "${parts[@]}"; do
    [ -z "$seg" ] || [ "$seg" = . ] || want+=("$seg")
  done
  mapfile -d / -t have < <(printf '%s' "$2")
  for i in "${!want[@]}"; do
    [ "$i" -lt "${#have[@]}" ] || return 0
    seg="${want[i]}"
    if [[ "$seg" == *'**'* || ! "$seg" =~ $plain ]]; then
      [[ "${have[i]}" == "${seg%%[*?[]*}"* ]]
      return
    fi
    # unquoted: the segment of the pattern is a glob
    [[ "${have[i]}" == $seg ]] || return 1
  done
  [ "${#want[@]}" -ge "${#have[@]}" ]
)

# protected_paths_submodules <git dir> <from> <to> <label> <names git matched>:
# git reports a moved submodule as one path, so its pathspec matches nothing
# for a pattern that points inside. Adds those matches; removes none.
protected_paths_submodules() {
  local dir="$1" from="$2" to="$3" label="$4" listed="$5" raw meta path pat name
  if ! raw="$(mktemp)"; then
    fail "protectedPaths check could not create a temporary file"
    return
  fi
  if ! git -C "$dir" diff --raw -z --no-renames --ignore-submodules=none "$from" "$to" > "$raw" 2>/dev/null; then
    fail "protectedPaths check could not list the changed submodules"
  fi
  while IFS= read -r -d '' meta && IFS= read -r -d '' path; do
    # ":<old mode> <new mode> ...": 160000 is a submodule.
    case "$meta" in ':160000 '*|':'??????' 160000 '*) ;; *) continue ;; esac
    for pat in "${PROTECTED_PATTERNS[@]}"; do
      protected_pattern_reaches "$pat" "$path" || continue
      # the name as git prints it, like the lines of the matches above
      if ! name="$(git -C "$dir" diff --name-only --ignore-submodules=none "$from" "$to" -- ":(literal)${path}" 2>/dev/null)"; then
        fail "protectedPaths check could not name the submodule ${path}"
        break
      fi
      name="${name%%$'\n'*}"
      if [[ $'\n'"$listed" != *$'\n'"$name"$'\n'* ]]; then
        PROTECTED_MATCH=1
        echo "PROTECTED ${name}${label}" >&2
      fi
      break
    done
  done < "$raw"
  rm -f "$raw"
}

protected_paths_load() {
  local ROOT="$1" REPO_ROOT="$2" PP_JSON PP_RC PP_OK pp_bad_entry
  PROTECTED_PATTERNS=()
  PP_JSON="$(node -e '
    try {
      const fs = require("fs");
      const path = require("path");
      const cfgPath = path.join(process.argv[1], "concertino.config.json");
      if (!fs.existsSync(cfgPath)) { process.stdout.write(JSON.stringify({ ok: true, patterns: [] })); process.exit(0); }
      const raw = fs.readFileSync(cfgPath, "utf8");
      const cfg = JSON.parse(raw);
      // CON-222: only a missing key means "no protection requested". Any
      // present non-array (null included) is exit 3 with the value, never an
      // empty list. Decided before the require below, so it needs no lib/.
      let pp = cfg.agentMerge ? cfg.agentMerge.protectedPaths : undefined;
      if (pp === undefined) pp = [];
      if (!Array.isArray(pp)) {
        const got = JSON.stringify(pp);
        process.stdout.write(got.length > 200 ? got.slice(0, 200) + "..." : got);
        process.exit(3);
      }
      // CON-193 (round 4, self-caught regression — the require below
      // used to run UNCONDITIONALLY, before this length check): only
      // resolve/require lib/config.js (and thus isPlainRelativeGlob)
      // when there is something to validate. In a project that HAS a
      // concertino.config.json (the ordinary case) but has not set
      // protectedPaths, `pp` is `[]` here and there is nothing to
      // validate — this is the SAME no-op guarantee the missing-
      // config-file branch above already gives, just one JSON key
      // deeper. A consuming repo never receives concertino`s own
      // `lib/` (only `scripts/concertino/*.sh` and role/law templates
      // are rendered into it) — REPO_ROOT there has no `lib/config.js`
      // at all, so an unconditional `require` threw for EVERY project
      // with agentMerge enabled and ANY concertino.config.json,
      // regardless of protectedPaths, which is a much bigger break
      // than the round-3 defect this predicate exists to close.
      if (pp.length === 0) {
        process.stdout.write(JSON.stringify({ ok: true, patterns: [] }));
        process.exit(0);
      }
      const { isPlainRelativeGlob } = require(path.join(process.argv[2], "lib", "config.js"));
      const bad = [];
      pp.forEach((entry, i) => {
        if (typeof entry !== "string" || !isPlainRelativeGlob(entry)) bad.push({ i, entry: String(entry) });
      });
      if (bad.length) {
        process.stdout.write(JSON.stringify({ ok: false, bad }));
      } else {
        process.stdout.write(JSON.stringify({ ok: true, patterns: pp }));
      }
    } catch (e) {
      process.stderr.write(String((e && e.message) || e));
      process.exit(2);
    }
  ' "$ROOT" "$REPO_ROOT" 2>&1)"
  PP_RC=$?
  if [ $PP_RC -eq 3 ]; then
    # CON-222: protection was requested and cannot be read. A human merges.
    PROTECTED_MATCH=1
    echo "PROTECTED agentMerge.protectedPaths is present but not an array (got: $(printf '%s' "$PP_JSON" | tr '\n' ' ')) in ${ROOT}/concertino.config.json; this names a config value, not a path" >&2
  elif [ $PP_RC -ne 0 ]; then
    # Decision 3, run-time fail-closed arm: an unreadable or unparseable
    # config, or an unresolvable/unrequirable lib/config.js, refuses
    # rather than proceeding as though nothing were protected.
    fail "could not read/validate agentMerge.protectedPaths from main checkout config (${ROOT}/concertino.config.json) using ${REPO_ROOT}/lib/config.js: $(printf '%s' "$PP_JSON" | tr '\n' ' ' | cut -c1-200)"
  else
    # CON-323: every read of the answer is checked. A jq that fails here used
    # to leave no pattern loaded, which reads as "nothing is protected".
    PP_OK="$(printf '%s' "$PP_JSON" | jq -r '.ok' 2>/dev/null)" || PP_OK=""
    if [ "$PP_OK" = "true" ]; then
      local pp_list
      if ! pp_list="$(printf '%s' "$PP_JSON" | jq -r '.patterns[]?' 2>/dev/null)"; then
        fail "could not read agentMerge.protectedPaths (jq failed); not proceeding as though nothing were protected"
      elif [ -n "$pp_list" ]; then
        mapfile -t PROTECTED_PATTERNS <<< "$pp_list"
      fi
    else
      # One or more entries failed lib/config.js's own
      # isPlainRelativeGlob (the SAME predicate collectConfigIssues
      # uses) — name every offending entry, exactly as
      # collectConfigIssues would, and fail closed rather than
      # proceeding with only the valid subset.
      local pp_named=0
      while IFS= read -r pp_bad_entry; do
        pp_named=1
        fail "protectedPaths pattern is malformed (not a plain relative glob, per lib/config.js's isPlainRelativeGlob): ${pp_bad_entry}"
      done < <(printf '%s' "$PP_JSON" | jq -r '.bad[]?.entry' 2>/dev/null)
      [ "$pp_named" -eq 1 ] || fail "could not read agentMerge.protectedPaths (jq failed); not proceeding as though nothing were protected"
    fi
  fi
}

protected_paths_match() {
  local WORKTREE_PATH="$1" PP_MB="$2" VERIFIED_HEAD="$3" label="${4:-}"
  local pat PP_MATCH_OUT PP_MATCH_RC pp_path pp_listed=""
  for pat in "${PROTECTED_PATTERNS[@]}"; do
    # CON-193 (skeptic-final-3.md, standing constraint C4): the
    # plain-glob accept/reject decision for `$pat` was ALREADY
    # made above, once, by `lib/config.js`'s isPlainRelativeGlob
    # (via the `node -e` call) — this loop does not re-derive it.
    # A pattern reaching this point has already passed that
    # single predicate.
    #
    # The ONE bash-side check that remains is deliberately NOT
    # delegated: an unclosed `[` character class. This is not a
    # "what characters does a plain glob use" question (which
    # is exactly the question rounds 1-3 kept getting wrong in
    # bash) — it is "does GIT's OWN pathspec engine treat this
    # syntactically-valid-by-our-rules string as matching
    # nothing," which is a property of git's parser, not of our
    # allow-list. `isPlainRelativeGlob` does not check bracket
    # balance either (design.md Decision 3 / spec "malformed
    # glob fails closed": git's `:(glob)` magic accepts an
    # unclosed character class and silently matches nothing —
    # measured behavior, unrelated to which characters are
    # "safe"). `LC_ALL=C` is pinned around this one remaining
    # `[[ =~ ]]` use so it cannot repeat round 3's mistake: the
    # test itself is a negated single-character class
    # (`[^]]*$`, "anything but a closing bracket"), which is not
    # a collating range and should not be locale-sensitive, but
    # pinning the locale here removes any doubt rather than
    # relying on that reasoning holding forever.
    if (LC_ALL=C; [[ "$pat" =~ \[[^]]*$ ]]); then
      fail "protectedPaths pattern is malformed (unclosed '['): ${pat}"
      continue
    fi
    PP_MATCH_OUT="$(git -C "$WORKTREE_PATH" diff --name-only --ignore-submodules=none "$PP_MB" "$VERIFIED_HEAD" -- ":(glob)${pat}" 2>&1)"
    PP_MATCH_RC=$?
    if [ $PP_MATCH_RC -ne 0 ]; then
      fail "protectedPaths pattern is unusable (git rejected it): ${pat}: $(printf '%s' "$PP_MATCH_OUT" | tr '\n' ' ' | cut -c1-200)"
      continue
    fi
    if [ -n "$PP_MATCH_OUT" ]; then
      PROTECTED_MATCH=1
      pp_listed+="${PP_MATCH_OUT}"$'\n'
      while IFS= read -r pp_path; do
        [ -n "$pp_path" ] && echo "PROTECTED ${pp_path}${label}" >&2
      done <<< "$PP_MATCH_OUT"
    fi
  done
  [ "${#PROTECTED_PATTERNS[@]}" -eq 0 ] \
    || protected_paths_submodules "$WORKTREE_PATH" "$PP_MB" "$VERIFIED_HEAD" "$label" "$pp_listed"
}
