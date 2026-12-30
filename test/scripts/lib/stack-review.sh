# shellcheck shell=bash
# CON-362: what the stack-review-*.test.sh files share (CON-323's security
# review of the PR-stack path). Source it after lib/tmp-scratch.sh.
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/stack-world.sh"

refused() { # <label> <rc> <needle>: refused, no merge request, main unmoved
  check "$1 exits $2" "$RC" "$2"
  has "$1 says why" "$3" "$ERR"
  check "$1 sent no merge request" "$(merge_calls)" "0"
  check "$1 left main alone" "$(origin_main)" "$BEFORE"
}
merges() { merge STACK-1; check "$1: control merges" "$RC:$(merge_calls)" "0:1"; [ "$RC" = 0 ] || echo "       $ERR"; }
fresh() { ready_world; BEFORE="$(origin_main)"; cp "$GHD/state.json" "$W/state.ok"; }
restore() { cp "$W/state.ok" "$GHD/state.json"; }
sha_of() { rec STACK-1 ".members[$1].commit"; }
gates() { run "$(swt STACK-1)" "$S/check-gate-verdicts.sh" "$(swt STACK-1)" STACK-1 openspec "$(git -C "$(swt STACK-1)" rev-parse HEAD)" origin/main; }
# run a hook just before the Nth next call that matches the exact arguments
hook_next() { # <args> <n> <script>
  local seen; seen="$(al_grep_count "$GHD/calls.log" -x -F -e "$1")"
  hook "$1" $((seen + $2)) "$3"
}
edit_state_hook() { # <file> <jq filter>
  printf '#!/usr/bin/env bash\njq %q %q > %q && mv %q %q\n' "$2" "$GHD/state.json" "$GHD/state.tmp" "$GHD/state.tmp" "$GHD/state.json" > "$1"
}

state_case() { # <label> <jq filter> <needle>: in a world of its own
  fresh; gh_state "$2"
  merge STACK-1
  refused "$1" 1 "$3"
  done_world
}

# a hook script that runs the given command with the world's helpers
hook_script() { # <file> <command line>
  { echo '#!/usr/bin/env bash'; declare -f web_merge origin_ref plain_merge
    printf 'GHD=%q; ORIGIN=%q; SEED=%q\n%s\n' "$GHD" "$ORIGIN" "$SEED" "$2"; } > "$1"
}
# an ordinary squash merge of a PR that is in no stack any more, into its base
plain_merge() { # <pr>
  local ref into c
  ref="$(jq -r --arg n "$1" '.prs[$n].headRefName' "$GHD/state.json")"
  into="$(jq -r --arg n "$1" '.prs[$n].baseRefName' "$GHD/state.json")"
  git -C "$SEED" fetch -q origin
  c="$(git -C "$SEED" commit-tree "$(git -C "$SEED" rev-parse "origin/$ref^{tree}")" -p "$(origin_ref "$into")" -m "squash of #$1")"
  git -C "$SEED" push -q origin "$c:refs/heads/$into"
  jq --arg n "$1" --arg c "$c" --arg h "$(origin_ref "$ref")" '.prs[$n].state = "MERGED" | .prs[$n].headRefOid = $h | .prs[$n].mergeCommit = {oid: $c}' \
    "$GHD/state.json" > "$GHD/state.tmp" && mv "$GHD/state.tmp" "$GHD/state.json"
}
STACK_GET='api repos/{owner}/{repo}/stacks/3'
UNSTACK='api -X POST repos/{owner}/{repo}/stacks/3/unstack'
