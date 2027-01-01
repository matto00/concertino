#!/usr/bin/env bash
# Shell tests for core/scripts/persist-evidence.sh. Run: bash test/scripts/persist-evidence.test.sh
set -uo pipefail

# CON-181: scope every mktemp/mktemp -d call in this file to a scratch
# TMPDIR removed on exit -- see test/scripts/lib/tmp-scratch.sh.
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/tmp-scratch.sh"
trap con181_cleanup_scratch EXIT

SCRIPT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)/core/scripts/persist-evidence.sh"
PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); echo "  ok   $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  FAIL $1"; echo "       $2"; }
check(){ if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected [$3] got [$2]"; fi; }
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/assert.sh" || exit 1

# Each test runs in a throwaway git repo so the script's main-checkout
# resolution is exercised for real.
new_repo() {
  local d; d="$(mktemp -d)"
  git -C "$d" init -q
  git -C "$d" commit -q --allow-empty -m init
  printf '%s' "$d"
}

echo "persist-evidence.sh"

# --- copies the artifact into the MAIN checkout's evidence dir, not the worktree ---
REPO="$(new_repo)"
git -C "$REPO" worktree add -q "$REPO/wt" -b feat 2>/dev/null
printf 'hello proposal\n' > "$REPO/wt/proposal.md"
OUT="$(cd "$REPO/wt" && "$SCRIPT" TICKET-1 "$REPO/wt/proposal.md")"
RC=$?
REF="$(printf '%s' "$OUT" | sed -n 's/^READY ref=//p')"
check "exit 0 on success"        "$RC" "0"
check "READY line printed"       "$([ -n "$REF" ] && echo yes || echo no)" "yes"
check "ref lands in main checkout's evidence dir" \
  "$REF" "$REPO/.concertino/runs/TICKET-1/evidence/proposal.md"
check "ref file exists"          "$([ -f "$REF" ] && echo yes || echo no)" "yes"
check "ref content matches source" "$(cat "$REF")" "hello proposal"
check "not copied into the worktree" \
  "$([ -f "$REPO/wt/.concertino/runs/TICKET-1/evidence/proposal.md" ] && echo yes || echo no)" "no"
rm -rf "$REPO"

# --- ref survives the worktree being removed (the whole point of the script) ---
REPO="$(new_repo)"
git -C "$REPO" worktree add -q "$REPO/wt" -b feat 2>/dev/null
printf 'design content\n' > "$REPO/wt/design.md"
OUT="$(cd "$REPO/wt" && "$SCRIPT" TICKET-2 "$REPO/wt/design.md")"
REF="$(printf '%s' "$OUT" | sed -n 's/^READY ref=//p')"
git -C "$REPO" worktree remove --force "$REPO/wt"
check "ref still exists after worktree removal" "$([ -f "$REF" ] && echo yes || echo no)" "yes"
check "ref still readable after worktree removal" "$(cat "$REF" 2>/dev/null)" "design content"
rm -rf "$REPO"

# --- missing source fails without printing a READY line --------------------
REPO="$(new_repo)"
OUT="$(cd "$REPO" && "$SCRIPT" TICKET-3 "$REPO/does-not-exist.md" 2>/tmp/persist-evidence-test-err)"
RC=$?
check "exit non-zero on missing source" "$([ "$RC" -ne 0 ] && echo yes || echo no)" "yes"
check "no READY line on failure" "$(printf '%s' "$OUT" | grep -c '^READY')" "0"
check "FAIL printed to stderr" "$(grep -c '^FAIL' /tmp/persist-evidence-test-err)" "1"
rm -f /tmp/persist-evidence-test-err
rm -rf "$REPO"

# --- re-running is idempotent: overwrites with current content -------------
REPO="$(new_repo)"
printf 'v1\n' > "$REPO/report.md"
OUT1="$(cd "$REPO" && "$SCRIPT" TICKET-4 "$REPO/report.md")"
REF1="$(printf '%s' "$OUT1" | sed -n 's/^READY ref=//p')"
printf 'v2\n' > "$REPO/report.md"
OUT2="$(cd "$REPO" && "$SCRIPT" TICKET-4 "$REPO/report.md")"
REF2="$(printf '%s' "$OUT2" | sed -n 's/^READY ref=//p')"
check "same ref path across re-runs" "$REF2" "$REF1"
check "re-run reflects the current source content" "$(cat "$REF2")" "v2"
rm -rf "$REPO"

# --- a traversal-shaped TICKET_ID fails without touching the filesystem ----
REPO="$(new_repo)"
printf 'secret\n' > "$REPO/source.md"
BEFORE="$(find "$REPO" -type f | sort)"
OUT="$(cd "$REPO" && "$SCRIPT" '../../../../escape' "$REPO/source.md" 2>/tmp/persist-evidence-test-err)"
RC=$?
AFTER="$(find "$REPO" -type f | sort)"
check "exit non-zero on traversal-shaped TICKET_ID" "$([ "$RC" -ne 0 ] && echo yes || echo no)" "yes"
check "no READY line on traversal-shaped TICKET_ID" "$(printf '%s' "$OUT" | grep -c '^READY')" "0"
check "FAIL printed to stderr on traversal-shaped TICKET_ID" "$(grep -c '^FAIL' /tmp/persist-evidence-test-err)" "1"
check "no new file created outside the runs directory" "$AFTER" "$BEFORE"
check "no runs directory created at all" "$([ -d "$REPO/.concertino/runs" ] && echo yes || echo no)" "no"
# A well-formed sibling ticket id still succeeds in the same run.
OUT2="$(cd "$REPO" && "$SCRIPT" CON-14 "$REPO/source.md")"
RC2=$?
REF2="$(printf '%s' "$OUT2" | sed -n 's/^READY ref=//p')"
check "well-formed sibling ticket id still succeeds" "$RC2" "0"
check "well-formed sibling ticket id ref exists" "$([ -f "$REF2" ] && echo yes || echo no)" "yes"
rm -f /tmp/persist-evidence-test-err
rm -rf "$REPO"

# --- two same-named artifacts from different directories don't collide -----
REPO="$(new_repo)"
git -C "$REPO" worktree add -q "$REPO/wt" -b feat 2>/dev/null
mkdir -p "$REPO/wt/specs/ticket-id-path-safety" "$REPO/wt/specs/evidence-telemetry"
printf 'ticket-id-path-safety delta\n' > "$REPO/wt/specs/ticket-id-path-safety/spec.md"
printf 'evidence-telemetry delta\n' > "$REPO/wt/specs/evidence-telemetry/spec.md"
OUT_A="$(cd "$REPO/wt" && "$SCRIPT" TICKET-5 "$REPO/wt/specs/ticket-id-path-safety/spec.md")"
RC_A=$?
REF_A="$(printf '%s' "$OUT_A" | sed -n 's/^READY ref=//p')"
OUT_B="$(cd "$REPO/wt" && "$SCRIPT" TICKET-5 "$REPO/wt/specs/evidence-telemetry/spec.md")"
RC_B=$?
REF_B="$(printf '%s' "$OUT_B" | sed -n 's/^READY ref=//p')"
check "collision case: first call exits 0"  "$RC_A" "0"
check "collision case: second call exits 0" "$RC_B" "0"
check "collision case: refs are distinct" "$([ "$REF_A" != "$REF_B" ] && echo yes || echo no)" "yes"
check "collision case: first ref exists"  "$([ -f "$REF_A" ] && echo yes || echo no)" "yes"
check "collision case: second ref exists" "$([ -f "$REF_B" ] && echo yes || echo no)" "yes"
check "collision case: first ref has its own content"  "$(cat "$REF_A")" "ticket-id-path-safety delta"
check "collision case: second ref has its own content" "$(cat "$REF_B")" "evidence-telemetry delta"
check "collision case: first ref matches worktree-relative path" \
  "$REF_A" "$REPO/.concertino/runs/TICKET-5/evidence/specs/ticket-id-path-safety/spec.md"
check "collision case: second ref matches worktree-relative path" \
  "$REF_B" "$REPO/.concertino/runs/TICKET-5/evidence/specs/evidence-telemetry/spec.md"
rm -rf "$REPO"

# --- a source outside any git working tree fails rather than risking a collision --
OUTSIDE="$(mktemp -d)"
printf 'no repo here\n' > "$OUTSIDE/spec.md"
OUT="$(cd "$OUTSIDE" && "$SCRIPT" TICKET-6 "$OUTSIDE/spec.md" 2>/tmp/persist-evidence-test-err)"
RC=$?
check "exit non-zero when source is outside any git working tree" "$([ "$RC" -ne 0 ] && echo yes || echo no)" "yes"
check "no READY line when source is outside any git working tree" "$(printf '%s' "$OUT" | grep -c '^READY')" "0"
check "FAIL printed to stderr when source is outside any git working tree" "$(grep -c '^FAIL' /tmp/persist-evidence-test-err)" "1"
rm -f /tmp/persist-evidence-test-err
rm -rf "$OUTSIDE"

# --- --no-clobber with no existing destination succeeds like the default ---
REPO="$(new_repo)"
printf 'first write\n' > "$REPO/report.md"
OUT="$(cd "$REPO" && "$SCRIPT" TICKET-7 "$REPO/report.md" --no-clobber)"
RC=$?
REF="$(printf '%s' "$OUT" | sed -n 's/^READY ref=//p')"
check "--no-clobber, no existing dest: exit 0"      "$RC" "0"
check "--no-clobber, no existing dest: ref exists"  "$([ -f "$REF" ] && echo yes || echo no)" "yes"
check "--no-clobber, no existing dest: content matches" "$(cat "$REF")" "first write"
rm -rf "$REPO"

# --- --no-clobber + identical existing content is a no-op success ----------
REPO="$(new_repo)"
printf 'same content\n' > "$REPO/report.md"
OUT1="$(cd "$REPO" && "$SCRIPT" TICKET-8 "$REPO/report.md" --no-clobber)"
REF1="$(printf '%s' "$OUT1" | sed -n 's/^READY ref=//p')"
OUT2="$(cd "$REPO" && "$SCRIPT" TICKET-8 "$REPO/report.md" --no-clobber)"
RC2=$?
REF2="$(printf '%s' "$OUT2" | sed -n 's/^READY ref=//p')"
check "--no-clobber, identical re-run: exit 0"        "$RC2" "0"
check "--no-clobber, identical re-run: same ref"      "$REF2" "$REF1"
check "--no-clobber, identical re-run: content intact" "$(cat "$REF2")" "same content"
rm -rf "$REPO"

# --- --no-clobber + differing existing content fails, destination untouched -
REPO="$(new_repo)"
printf 'sub-run 1 report\n' > "$REPO/report.md"
OUT1="$(cd "$REPO" && "$SCRIPT" TICKET-9 "$REPO/report.md" --no-clobber)"
REF1="$(printf '%s' "$OUT1" | sed -n 's/^READY ref=//p')"
printf 'sub-run 2 report (different)\n' > "$REPO/report.md"
OUT2="$(cd "$REPO" && "$SCRIPT" TICKET-9 "$REPO/report.md" --no-clobber 2>/tmp/persist-evidence-test-err)"
RC2=$?
check "--no-clobber, differing content: exit non-zero" "$([ "$RC2" -ne 0 ] && echo yes || echo no)" "yes"
check "--no-clobber, differing content: no READY line" "$(printf '%s' "$OUT2" | grep -c '^READY')" "0"
check "--no-clobber, differing content: FAIL on stderr" "$(grep -c '^FAIL' /tmp/persist-evidence-test-err)" "1"
check "--no-clobber, differing content: destination unchanged" "$(cat "$REF1")" "sub-run 1 report"
rm -f /tmp/persist-evidence-test-err
rm -rf "$REPO"

# --- omitting --no-clobber still unconditionally overwrites (regression) ---
REPO="$(new_repo)"
printf 'v1\n' > "$REPO/report.md"
OUT1="$(cd "$REPO" && "$SCRIPT" TICKET-10 "$REPO/report.md")"
REF1="$(printf '%s' "$OUT1" | sed -n 's/^READY ref=//p')"
printf 'v2 (different)\n' > "$REPO/report.md"
OUT2="$(cd "$REPO" && "$SCRIPT" TICKET-10 "$REPO/report.md")"
RC2=$?
check "no flag: exit 0 despite differing content" "$RC2" "0"
check "no flag: destination overwritten"          "$(cat "$REF1")" "v2 (different)"
rm -rf "$REPO"

# --- an unrecognized third argument fails loudly rather than being ignored -
REPO="$(new_repo)"
printf 'content\n' > "$REPO/report.md"
OUT="$(cd "$REPO" && "$SCRIPT" TICKET-11 "$REPO/report.md" --bogus-flag 2>/tmp/persist-evidence-test-err)"
RC=$?
check "unknown third arg: exit non-zero" "$([ "$RC" -ne 0 ] && echo yes || echo no)" "yes"
check "unknown third arg: no READY line" "$(printf '%s' "$OUT" | grep -c '^READY')" "0"
check "unknown third arg: FAIL on stderr" "$(grep -c '^FAIL' /tmp/persist-evidence-test-err)" "1"
rm -f /tmp/persist-evidence-test-err
rm -rf "$REPO"

# --- the persisted copy preserves the source's mtime, not the copy time ----
# (CON-160: `cp -f` alone stamps the copy time, discarding the original
# capture time that evidence review relies on.)
REPO="$(new_repo)"
printf 'captured earlier\n' > "$REPO/screenshot.png"
touch -d "2020-01-01 00:00:00" "$REPO/screenshot.png"
NOW_EPOCH="$(date +%s)"
SRC_MTIME="$(stat -c %Y "$REPO/screenshot.png")"
OUT="$(cd "$REPO" && "$SCRIPT" TICKET-12 "$REPO/screenshot.png")"
REF="$(printf '%s' "$OUT" | sed -n 's/^READY ref=//p')"
DEST_MTIME="$([ -f "$REF" ] && stat -c %Y "$REF" || echo "MISSING")"
check "mtime preservation: source backdated well before the copy ran" \
  "$([ "$SRC_MTIME" -lt "$NOW_EPOCH" ] && echo yes || echo no)" "yes"
check "mtime preservation: destination mtime matches source mtime" "$DEST_MTIME" "$SRC_MTIME"
rm -rf "$REPO"

# ===========================================================================
# CON-261: redaction of secret-shaped strings in the persisted copy.
# Every fake token is assembled at run time from pieces, so no secret scanner
# sees one in this repository. The values are invented.
# ===========================================================================
rep() { local n="$1" c="$2"; local out=""; while [ "$n" -gt 0 ]; do out="${out}${c}"; n=$((n-1)); done; printf '%s' "$out"; }
A40="$(rep 40 A)"; B36="$(rep 36 b)"; D20="$(rep 20 d)"

persist_text() {  # $1 = ticket, $2 = file content; prints READY line, sets REPO/REF/ERRF
  REPO="$(new_repo)"
  printf '%s' "$2" > "$REPO/report.md"
  ERRF="$REPO/err.txt"
  OUTP="$(cd "$REPO" && "$SCRIPT" "$1" "$REPO/report.md" 2>"$ERRF")"
  RCP=$?
  REF="$(printf '%s' "$OUTP" | sed -n 's/^READY ref=//p')"
}

redact_case() {  # $1 = label, $2 = secret value, $3 = expected kind
  persist_text TICKET-30 "$(printf 'before\nkey is %s end\nafter\n' "$2")"
  check "redaction ($1): exit 0" "$RCP" "0"
  check "redaction ($1): stdout is the single READY line" "$(al_grep_count_str "$OUTP" -e .)" "1"
  check "redaction ($1): copy holds the marker" "$(al_grep_count "$REF" -e "\[REDACTED:$3\]")" "1"
  check "redaction ($1): copy holds no secret" "$(al_grep_count "$REF" -F -e "$2")" "0"
  check "redaction ($1): the text around it is kept" "$(sed -n 1p "$REF")|$(sed -n 3p "$REF")" "before|after"
  check "redaction ($1): the source is unchanged" "$(al_grep_count "$REPO/report.md" -F -e "$2")" "1"
  check "redaction ($1): stderr never prints the value" "$(al_grep_count "$ERRF" -F -e "$2")" "0"
  check "redaction ($1): stderr gives a count" "$(al_grep_count "$ERRF" -i -e 'redact' | awk '{print ($1>0)?"yes":"no"}')" "yes"
  rm -rf "$REPO"
}

redact_case "anthropic"     "sk-ant-api03-${A40}"        "anthropic-key"
redact_case "openai"        "sk-proj-${A40}"             "openai-key"
redact_case "google secret" "GOCSPX-${A40}"              "google-client-secret"
redact_case "google api"    "AIza$(rep 35 Q)"            "google-api-key"
redact_case "github"        "ghp_${B36}"                 "github-token"
redact_case "aws"           "AKIA$(rep 16 7)"            "aws-access-key-id"
redact_case "slack"         "xoxb-${D20}-abc"            "slack-token"
redact_case "linear"        "lin_api_$(rep 40 k)"        "linear-key"
redact_case "resend"        "re_$(rep 30 z)"             "resend-key"

# --- PEM block, URL password, secret-named assignment ----------------------
persist_text TICKET-31 "$(printf 'x\n-----BEGIN %s KEY-----\nMIIBinvented\nlines\n-----END %s KEY-----\ny\n' 'PRIVATE' 'PRIVATE')"
check "redaction (pem): marker present" "$(grep -c '\[REDACTED:private-key\]' "$REF")" "1"
check "redaction (pem): body gone" "$(grep -c 'MIIBinvented' "$REF")" "0"
check "redaction (pem): surrounding lines kept" "$(sed -n 1p "$REF")|$(tail -n 1 "$REF")" "x|y"
rm -rf "$REPO"

persist_text TICKET-32 "$(printf 'url postgres://app:hunter2invented@db.local:5432/x ok\n')"
check "redaction (url password): marker" "$(grep -c 'postgres://app:\[REDACTED:url-password\]@db.local:5432/x' "$REF")" "1"
check "redaction (url password): value gone" "$(grep -c 'hunter2invented' "$REF")" "0"
rm -rf "$REPO"

persist_text TICKET-33 "$(printf 'export DB_PASSWORD=invented-pass-1\n+API_TOKEN="invented token 2 here"\nPLAIN_NAME=visible\nSHORT_SECRET=abc\nX_SECRET=$FROM_ENV\nY_TOKEN=<your-token>\nZ_API_KEY={{x}}\n')"
check "redaction (assignment): password masked" "$(grep -c '^export DB_PASSWORD=\[REDACTED:secret-assignment\]$' "$REF")" "1"
check "redaction (assignment): diff line masked" "$(grep -c '^+API_TOKEN=\[REDACTED:secret-assignment\]$' "$REF")" "1"
check "redaction (assignment): plain name kept" "$(grep -c '^PLAIN_NAME=visible$' "$REF")" "1"
check "redaction (assignment): short value kept" "$(grep -c '^SHORT_SECRET=abc$' "$REF")" "1"
check "redaction (assignment): variable reference kept" "$(grep -c '^X_SECRET=\$FROM_ENV$' "$REF")" "1"
check "redaction (assignment): placeholder kept" "$(grep -c '^Y_TOKEN=<your-token>$' "$REF")" "1"
check "redaction (assignment): template kept" "$(grep -c '^Z_API_KEY={{x}}$' "$REF")" "1"
rm -rf "$REPO"

# --- a file with no match is copied byte for byte and keeps its mtime -------
REPO="$(new_repo)"
printf 'no secrets here\nTOKEN mentioned in prose only\n' > "$REPO/clean.md"
touch -d "2020-01-01 00:00:00" "$REPO/clean.md"
OUT="$(cd "$REPO" && "$SCRIPT" TICKET-34 "$REPO/clean.md" 2>/dev/null)"
REF="$(printf '%s' "$OUT" | sed -n 's/^READY ref=//p')"
check "no match: byte-identical" "$(cmp -s "$REPO/clean.md" "$REF" && echo same || echo different)" "same"
check "no match: mtime kept" "$(stat -c %Y "$REF")" "$(stat -c %Y "$REPO/clean.md")"
rm -rf "$REPO"

# --- a file with a NUL byte is copied as is ---------------------------------
REPO="$(new_repo)"
printf 'a\0b sk-ant-api03-%s\n' "$A40" > "$REPO/bin.dat"
OUT="$(cd "$REPO" && "$SCRIPT" TICKET-35 "$REPO/bin.dat" 2>/dev/null)"
REF="$(printf '%s' "$OUT" | sed -n 's/^READY ref=//p')"
check "NUL byte: copied as is" "$(cmp -s "$REPO/bin.dat" "$REF" && echo same || echo different)" "same"
rm -rf "$REPO"

# --- redaction keeps the mtime of a secret-bearing source -------------------
REPO="$(new_repo)"
printf 'k sk-ant-api03-%s\n' "$A40" > "$REPO/old.md"
touch -d "2020-01-01 00:00:00" "$REPO/old.md"
OUT="$(cd "$REPO" && "$SCRIPT" TICKET-36 "$REPO/old.md" 2>/dev/null)"
REF="$(printf '%s' "$OUT" | sed -n 's/^READY ref=//p')"
check "redacted copy keeps the source mtime" "$(stat -c %Y "$REF")" "$(stat -c %Y "$REPO/old.md")"
rm -rf "$REPO"

# --- a redacted copy keeps the source's file mode ---------------------------
REPO="$(new_repo)"
printf 'k sk-ant-api03-%s\n' "$A40" > "$REPO/mode.md"
chmod 644 "$REPO/mode.md"
OUT="$(cd "$REPO" && "$SCRIPT" TICKET-60 "$REPO/mode.md" 2>/dev/null)"
REF="$(printf '%s' "$OUT" | sed -n 's/^READY ref=//p')"
check "redacted copy keeps the source mode (644)" "$(stat -c %a "$REF")" "644"
printf 'k sk-ant-api03-%s\n' "$A40" > "$REPO/mode2.md"
chmod 600 "$REPO/mode2.md"
OUT="$(cd "$REPO" && "$SCRIPT" TICKET-61 "$REPO/mode2.md" 2>/dev/null)"
REF="$(printf '%s' "$OUT" | sed -n 's/^READY ref=//p')"
check "redacted copy keeps the source mode (600)" "$(stat -c %a "$REF")" "600"
rm -rf "$REPO"

# --- a read-only source: masked, mode kept, and the raw text never reaches the destination
REPO="$(new_repo)"
printf 'k sk-ant-api03-%s\n' "$A40" > "$REPO/ro.md"
chmod 444 "$REPO/ro.md"
OUT="$(cd "$REPO" && "$SCRIPT" TICKET-62 "$REPO/ro.md" 2>/dev/null)"; RC=$?
REF="$(printf '%s' "$OUT" | sed -n 's/^READY ref=//p')"
check "444 source: succeeds" "$RC" "0"
check "444 source: the copy is masked" "$(grep -c "$A40" "$REF")" "0"
check "444 source: the copy has mode 444" "$(stat -c %a "$REF")" "444"
chmod 644 "$REPO/ro.md"
rm -rf "$REPO"

# --- a destination that cannot be written: FAIL, and nothing is left behind
REPO="$(new_repo)"
printf 'k sk-ant-api03-%s\n' "$A40" > "$REPO/nw.md"
mkdir -p "$REPO/.concertino/runs/TICKET-63/evidence"
chmod 555 "$REPO/.concertino/runs/TICKET-63/evidence"
OUT="$(cd "$REPO" && "$SCRIPT" TICKET-63 "$REPO/nw.md" 2>"$REPO/err.txt")"; RC=$?
check "unwritable destination: FAIL" "$([ "$RC" -ne 0 ] && echo yes || echo no)" "yes"
check "unwritable destination: no READY line" "$(printf '%s' "$OUT" | grep -c READY)" "0"
check "unwritable destination: nothing left in the evidence directory" "$(ls -A "$REPO/.concertino/runs/TICKET-63/evidence" | wc -l)" "0"
check "unwritable destination: no secret anywhere under the run directory" "$(grep -rlF "$A40" "$REPO/.concertino" 2>/dev/null | wc -l)" "0"
chmod 755 "$REPO/.concertino/runs/TICKET-63/evidence"
rm -rf "$REPO"

# --- an interrupted or failed persist never leaves raw bytes or a half file -----
# Each tool the final write uses is replaced in turn by a shim that fails. The
# invariant: whatever fails, no invented value exists anywhere under the run
# directory, an earlier good copy is exactly as it was, and no stray file remains.
# PERSIST_RED_SCRIPT points the block at an older script, to show it going red.
UNDER="${PERSIST_RED_SCRIPT:-$SCRIPT}"
SHIMS="$(mktemp -d)"
for t in cp touch chmod mv cat; do   # one directory per shim, so each failure is tried alone
  mkdir -p "$SHIMS/$t"; printf '#!/bin/sh\nexit 1\n' > "$SHIMS/$t/$t"; chmod +x "$SHIMS/$t/$t"
done
mkdir -p "$SHIMS/half"
cat > "$SHIMS/half/cp" <<'SH'
#!/bin/sh
# Writes half of the source to the destination, then fails (a full disk).
for a in "$@"; do prev="$last"; last="$a"; done
head -c 8 "$prev" > "$last"
exit 1
SH
chmod +x "$SHIMS/half/cp"
run_under() {  # $1 = shim dir, $2 = ticket, $3 = source; sets RC, OUT
  OUT="$(cd "$REPO" && PATH="$1:$PATH" "$UNDER" "$2" "$3" 2>/dev/null)"; RC=$?
}
evdir() { echo "$REPO/.concertino/runs/$1/evidence"; }

n=70
for shim in cp touch chmod mv cat; do
  n=$((n+1))
  REPO="$(new_repo)"
  printf 'k sk-ant-api03-%s\n' "$A40" > "$REPO/f.md"
  run_under "$SHIMS/$shim" "TICKET-$n" "$REPO/f.md"
  check "failing $shim: no invented value anywhere under the run directory" "$(grep -rlF "$A40" "$REPO/.concertino" 2>/dev/null | wc -l)" "0"
  check "failing $shim: nothing a reader could take for evidence is left" "$(find "$REPO/.concertino" -type f 2>/dev/null | wc -l)" "$([ "$RC" -eq 0 ] && echo 1 || echo 0)"
  rm -rf "$REPO"
done

# A read-only source: a copy-first order leaves the raw read-only copy behind when the overwrite fails.
REPO="$(new_repo)"
printf 'k sk-ant-api03-%s\n' "$A40" > "$REPO/ro2.md"; chmod 444 "$REPO/ro2.md"
run_under "$SHIMS/cat" TICKET-79 "$REPO/ro2.md"
check "read-only source, failing cat: no invented value under the run directory" "$(grep -rlF "$A40" "$REPO/.concertino" 2>/dev/null | wc -l)" "0"
run_under "/nonexistent-shim-dir" TICKET-79 "$REPO/ro2.md"
check "read-only source, no shim: succeeds with a masked copy at mode 444" "$RC|$(grep -rlF "$A40" "$REPO/.concertino" 2>/dev/null | wc -l)|$(stat -c %a "$(evdir TICKET-79)/ro2.md")" "0|0|444"
chmod 644 "$REPO/ro2.md"
rm -rf "$REPO"

REPO="$(new_repo)"
printf 'good old evidence\n' > "$REPO/g.md"
(cd "$REPO" && "$UNDER" TICKET-80 "$REPO/g.md" >/dev/null 2>&1)
DEST="$(evdir TICKET-80)/g.md"
BEFORE="$(cksum < "$DEST")|$(stat -c %Y "$DEST")|$(stat -c %a "$DEST")"
printf 'k sk-ant-api03-%s\n' "$A40" > "$REPO/g.md"
run_under "$SHIMS/half" TICKET-80 "$REPO/g.md"
check "half-written copy fails" "$([ "$RC" -ne 0 ] && echo yes || echo no)" "yes"
check "an earlier good copy keeps its bytes, mtime and mode" "$(cksum < "$DEST")|$(stat -c %Y "$DEST")|$(stat -c %a "$DEST")" "$BEFORE"
check "no stray file beside it" "$(ls -A "$(evdir TICKET-80)" | wc -l)" "1"
rm -rf "$REPO"

# A successful replace over a read-only earlier destination still works.
REPO="$(new_repo)"
printf 'k sk-ant-api03-%s v1\n' "$A40" > "$REPO/h.md"; chmod 444 "$REPO/h.md"
(cd "$REPO" && "$UNDER" TICKET-81 "$REPO/h.md" >/dev/null 2>&1)
chmod 644 "$REPO/h.md"; printf 'k sk-ant-api03-%s v2\n' "$A40" > "$REPO/h.md"; chmod 444 "$REPO/h.md"
OUT="$(cd "$REPO" && "$UNDER" TICKET-81 "$REPO/h.md" 2>/dev/null)"; RC=$?
DEST="$(evdir TICKET-81)/h.md"
check "replace over a read-only earlier copy: succeeds" "$RC" "0"
check "replace over a read-only earlier copy: new masked content, mode kept" "$(grep -c 'v2' "$DEST")|$(grep -cF "$A40" "$DEST")|$(stat -c %a "$DEST")" "1|0|444"
chmod 644 "$REPO/h.md"
rm -rf "$REPO" "$SHIMS"

# --- bytes outside a match are never altered (latin1 safe) ------------------
REPO="$(new_repo)"
printf 'caf\xc3\xa9 \xff\xfe tail sk-ant-api03-%s\nend\n' "$A40" > "$REPO/enc.md"
OUT="$(cd "$REPO" && "$SCRIPT" TICKET-37 "$REPO/enc.md" 2>/dev/null)"
REF="$(printf '%s' "$OUT" | sed -n 's/^READY ref=//p')"
EXPECT="$(printf 'caf\xc3\xa9 \xff\xfe tail [REDACTED:anthropic-key]\nend\n' | od -An -tx1 | tr -d ' \n')"
check "bytes around a match are kept" "$(od -An -tx1 "$REF" | tr -d ' \n')" "$EXPECT"
rm -rf "$REPO"

# --- --no-clobber retry of a secret-bearing source succeeds -----------------
REPO="$(new_repo)"
printf 'k sk-ant-api03-%s\n' "$A40" > "$REPO/r.md"
OUT1="$(cd "$REPO" && "$SCRIPT" TICKET-38 "$REPO/r.md" --no-clobber 2>/dev/null)"; RC1=$?
REF1="$(printf '%s' "$OUT1" | sed -n 's/^READY ref=//p')"
M1="$(stat -c %Y "$REF1")"; C1="$(cksum < "$REF1")"
sleep 1
OUT2="$(cd "$REPO" && "$SCRIPT" TICKET-38 "$REPO/r.md" --no-clobber 2>/dev/null)"; RC2=$?
check "--no-clobber redacted: first call ok"  "$RC1" "0"
check "--no-clobber redacted: retry ok"       "$RC2" "0"
check "--no-clobber redacted: same ref"       "$OUT2" "$OUT1"
check "--no-clobber redacted: nothing changed" "$(stat -c %Y "$REF1")|$(cksum < "$REF1")" "$M1|$C1"
printf 'different sk-ant-api03-%s\n' "$A40" > "$REPO/r.md"
OUT3="$(cd "$REPO" && "$SCRIPT" TICKET-38 "$REPO/r.md" --no-clobber 2>/dev/null)"; RC3=$?
check "--no-clobber redacted: differing source still fails" "$([ "$RC3" -ne 0 ] && echo yes || echo no)" "yes"
rm -rf "$REPO"

# --- when the redactor cannot run, persist fails and copies nothing ---------
REPO="$(new_repo)"
ISO="$(mktemp -d)"
cp "$SCRIPT" "$ISO/persist-evidence.sh"   # no redact-secrets.cjs beside it
mkdir -p "$ISO/lib" && cp "$(dirname "$SCRIPT")"/lib/ticket-id.{sh,cjs} "$ISO/lib/"
printf 'plain text\n' > "$REPO/x.md"
OUT="$(cd "$REPO" && "$ISO/persist-evidence.sh" TICKET-39 "$REPO/x.md" 2>"$REPO/err.txt")"; RC=$?
check "redactor missing: exit non-zero" "$([ "$RC" -ne 0 ] && echo yes || echo no)" "yes"
check "redactor missing: no READY line" "$(printf '%s' "$OUT" | grep -c '^READY')" "0"
check "redactor missing: FAIL on stderr" "$(grep -c '^FAIL' "$REPO/err.txt")" "1"
check "redactor missing: nothing copied" "$([ -e "$REPO/.concertino/runs/TICKET-39" ] && echo yes || echo no)" "no"
rm -rf "$REPO" "$ISO"

# --- INT and TERM during the write (a slow cp holds the script mid-write) ----
# The signal goes by exact PID to the one process this test started. perl resets the
# signal dispositions that a background job inherits as ignored, then execs the script,
# so the PID is the script's own. bash runs a trap after the foreground child ends,
# so the slow cp finishes first and the trap then removes the staged file.
mkdir -p "$SHIMS/slow"
cat > "$SHIMS/slow/cp" <<'SH'
#!/bin/sh
: > "$PERSIST_TEST_MARK"
sleep 1
exec /bin/cp "$@"
SH
chmod +x "$SHIMS/slow/cp"
for sig in INT TERM; do
  n=$((n + 1))
  REPO="$(new_repo)"
  printf 'k sk-ant-api03-%s\n' "$A40" > "$REPO/s.md"
  MARK="$REPO/mark"
  (cd "$REPO" && export PERSIST_TEST_MARK="$MARK" PATH="$SHIMS/slow:$PATH" \
     && exec perl -e '$SIG{INT}="DEFAULT"; $SIG{TERM}="DEFAULT"; exec @ARGV' "$UNDER" "TICKET-9$n" "$REPO/s.md" >"$REPO/out" 2>/dev/null) &
  PID=$!
  for _ in $(seq 1 100); do [ -e "$MARK" ] && break; sleep 0.05; done
  check "$sig: the write was reached" "$([ -e "$MARK" ] && echo yes || echo no)" "yes"
  kill -s "$sig" "$PID" 2>/dev/null
  wait "$PID"; RC=$?
  EXPECT_RC=$([ "$sig" = INT ] && echo 130 || echo 143)
  check "$sig: exit status $EXPECT_RC" "$RC" "$EXPECT_RC"
  check "$sig: no READY line" "$(grep -c '^READY' "$REPO/out")" "0"
  check "$sig: no invented value anywhere under the run directory" "$(grep -rlF "$A40" "$REPO/.concertino" 2>/dev/null | wc -l)" "0"
  check "$sig: nothing is left in the evidence directory" "$(find "$REPO/.concertino" -type f 2>/dev/null | wc -l)" "0"
  rm -rf "$REPO"
done

echo "  $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
