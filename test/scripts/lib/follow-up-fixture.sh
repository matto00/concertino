#!/usr/bin/env bash
# CON-295: a consumer repo for the follow-up policy tests. Source it after
# tmp-scratch.sh, with ROOT set to the concertino checkout.
#
#   fu_consumer <provider> [policy-json]   prints a new consumer repo: git repo on
#                                          main, rendered by the real `concertino
#                                          sync`, everything committed, scripts/
#                                          concertino/ and .concertino/ ignored
#   fu_ticket <repo> <ID> <priority> <labels-inline>   writes tickets/<ID>.md
#   fu_setup <repo> <ID> <branch>          runs the repo's own setup-worktree.sh;
#                                          stderr in $FU_ERR, stdout in $FU_OUT
#
# Nothing here reaches a tracker. No test sets a real key.

FU_POLICY_DEFAULT='{"parkedLabel":"parked","neverParkLabels":["Bug"]}'
FU_IGNORE='/.concertino/
/scripts/concertino/
/.claude/agents/concertino-*.md
/.claude/commands/concertino-*.md'

fu_g() { git -C "$1" -c user.email=t@t.test -c user.name=t "${@:2}"; }

fu_consumer() {
  local provider="$1" policy="${2-$FU_POLICY_DEFAULT}" d
  d="$(mktemp -d)"
  git -C "$d" init -q -b main
  printf '%s\nconcertino.config.json\n' "$FU_IGNORE" > "$d/.gitignore"
  node -e '
    const fs = require("fs");
    const c = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
    delete c["$schema"];
    c.harnesses = ["claude-code"];
    c.worktree.envFiles = [];
    c.worktree.hooks = [];
    c.ticketProvider = { kind: process.argv[3], idExample: "CON-1", followUpLabel: "Follow-up" };
    if (process.argv[4]) c.ticketProvider.followUpPolicy = JSON.parse(process.argv[4]);
    fs.writeFileSync(process.argv[2], JSON.stringify(c, null, 2) + "\n");
  ' "$ROOT/config/examples/generic.json" "$d/concertino.config.json" "$provider" "$policy"
  mkdir -p "$d/tickets"
  fu_g "$d" add .gitignore
  fu_g "$d" commit -q -m init
  ( cd "$d" && node "$ROOT/bin/concertino" sync --out="$d" --config="$d/concertino.config.json" ) >/dev/null 2>&1
  fu_g "$d" add -A
  fu_g "$d" commit -q --allow-empty -m rendered
  printf '%s' "$d"
}

fu_ticket() {
  local repo="$1" id="$2" priority="$3" labels="$4"
  mkdir -p "$repo/tickets"
  {
    printf -- '---\ntitle: A ticket\nstate: backlog\n'
    [ -n "$priority" ] && printf 'priority: %s\n' "$priority"
    [ -n "$labels" ] && printf 'labels: %s\n' "$labels"
    printf -- '---\nBody.\n'
  } > "$repo/tickets/$id.md"
}

FU_ERR=""; FU_OUT=""
fu_setup() {
  local errf outf; errf="$(mktemp)"; outf="$(mktemp)"
  ( cd "$1" && env -u CODEX_SANDBOX -u CODEX_SANDBOX_NETWORK_DISABLED -u OPENCODE CLAUDECODE=1 \
      "$1/scripts/concertino/setup-worktree.sh" "$2" "$3" ) >"$outf" 2>"$errf"
  local rc=$?
  FU_ERR="$(cat "$errf")"; FU_OUT="$(cat "$outf")"
  return $rc
}
