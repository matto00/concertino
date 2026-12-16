#!/usr/bin/env python3
"""Mutation runs for CON-236 (task 4.4).

Each mutation damages ONE refusal or check in a scratch copy of core/scripts and
runs the suite that proves it, through CONCERTINO_TEST_SCRIPTS_DIR. A mutation
is killed when the suite fails; one that survives is a refusal nothing tests.
The real core/scripts is never touched.

Usage (one test process at a time, by design):
  nice -n 19 python3 mutations.py <worktree> <scratch-dir> [only-id ...]
"""
import os
import re
import shutil
import subprocess
import sys

WT = os.path.abspath(sys.argv[1])
SCRATCH = os.path.abspath(sys.argv[2])
ONLY = sys.argv[3:]

MP, RD, PERM, MERGEABLE = 'merge-pr.test.sh', 'check-merge-readiness.test.sh', 'check-agent-merge-permission.test.sh', 'check-pr-mergeable.test.sh'

# (id, what is damaged, file under core/scripts, old text, new text, suite)
M = [
  ('M01-last-check-removed', 'the last containment check before the merge (the one CON-236 asks for)',
   'merge-pr.sh',
   'pr_base_contained "$WORKTREE" "$PR_BASE" "$AUDITED_HEAD"\nCONTAIN_RC=$?\nif [ "$CONTAIN_RC" -eq 6 ]; then\n  printf \'%s\\n\' "$PR_BASE_MESSAGE" >&2\n  exit 6\nelif [ "$CONTAIN_RC" -ne 0 ]; then\n  die "$PR_BASE_MESSAGE"\nfi\n',
   '', MP),
  ('M02-last-check-error-ignored', 'a failed fetch or compare at the last check is treated as a pass',
   'merge-pr.sh',
   'elif [ "$CONTAIN_RC" -ne 0 ]; then\n  die "$PR_BASE_MESSAGE"\nfi\n\n# --- 7',
   'fi\n\n# --- 7', MP),
  ('M03-pin-removed', 'gh pr merge without --match-head-commit',
   'merge-pr.sh', '"--${METHOD}" --match-head-commit "$AUDITED_HEAD"', '"--${METHOD}"', MP),
  ('M04-head-moved-check-removed', 'local HEAD need not equal the audited head',
   'merge-pr.sh', 'if [ "$LOCAL_HEAD" != "$AUDITED_HEAD" ]; then', 'if false; then', MP),
  ('M05-own-worktree-check-removed', 'the run may be merged from any directory',
   'merge-pr.sh', 'if [ "$TOP_PHYS" != "$RUN_PHYS" ]; then', 'if false; then', MP),
  ('M06-own-branch-check-removed', 'the worktree may be on any branch',
   'merge-pr.sh', 'if [ "$CURRENT_BRANCH" != "$BRANCH" ]; then', 'if false; then', MP),
  ('M07-permission-always-skipped', 'the permission check never runs',
   'merge-pr.sh', 'if [ "$SKIP_PERMISSION" -eq 0 ]; then', 'if false; then', MP),
  ('M08-codex-skip-ignores-claudecode', 'a codex run inside Claude Code skips the permission check',
   'merge-pr.sh', 'codex|opencode) [ -z "${CLAUDECODE:-}" ] && SKIP_PERMISSION=1 ;;', 'codex|opencode) SKIP_PERMISSION=1 ;;', MP),
  ('M09-unknown-harness-skips', 'an unknown or missing harness skips the permission check',
   'merge-pr.sh', 'codex|opencode) [ -z "${CLAUDECODE:-}" ] && SKIP_PERMISSION=1 ;;', 'codex|opencode) [ -z "${CLAUDECODE:-}" ] && SKIP_PERMISSION=1 ;;\n  unknown|"") SKIP_PERMISSION=1 ;;', MP),
  ('M10-readiness-code-ignored', 'the readiness exit code is not acted on',
   'merge-pr.sh', 'if [ "$READY_RC" -ne 0 ]; then\n  exit "$READY_RC"\nfi', 'if false; then\n  exit "$READY_RC"\nfi', MP),
  ('M11-state-check-removed', 'a closed pull request is not refused',
   'merge-pr.sh', '  *) die "the pull request is ${PR_STATE:-in an unknown state}, not open" ;;', '  *) ;;', MP),
  ('M12-draft-check-removed', 'a draft is not refused',
   'merge-pr.sh', '[ "$PR_DRAFT" = "false" ] || die "the pull request is a draft"', ':', MP),
  ('M13-fork-check-removed', 'a pull request from a fork is not refused',
   'merge-pr.sh', '[ "$PR_FORK" = "false" ] || die "the pull request comes from another repository; not merging it"', ':', MP),
  ('M14-head-name-check-removed', 'a pull request for another branch is not refused',
   'merge-pr.sh', '[ "$PR_HEAD_NAME" = "$BRANCH" ] || die', ': ||', MP),
  ('M15-gh-repo-not-unset', 'GH_REPO and GH_HOST stay in the environment',
   'merge-pr.sh', 'unset GH_REPO GH_HOST\n', '', MP),
  ('M16-extra-args-allowed', 'more than two arguments are accepted',
   'merge-pr.sh', 'if [ "$#" -ne 2 ]; then', 'if [ "$#" -lt 2 ]; then', MP),
  ('M17-short-sha-allowed', 'a shortened or uppercase SHA is accepted',
   'merge-pr.sh', '[[ "$AUDITED_HEAD" =~ ^[0-9a-f]{40}$ ]]', '[[ "$AUDITED_HEAD" =~ ^[0-9a-fA-F]{7,40}$ ]]', MP),
  ('M18-state-from-exit-code', 'the merge command\'s exit code decides, not GitHub\'s state',
   'merge-pr.sh', 'case "$STATE" in\n  MERGED)', 'if [ "$MERGE_RC" -eq 0 ]; then STATE=MERGED; fi\ncase "$STATE" in\n  MERGED)', MP),
  ('M19-failed-command-means-failed', 'a merge command that failed after merging is reported as not merged',
   'merge-pr.sh', 'case "$STATE" in\n  MERGED)', 'if [ "$MERGE_RC" -ne 0 ]; then STATE=OPEN; fi\ncase "$STATE" in\n  MERGED)', MP),
  ('M20-second-call-runs-merge', 'an already merged pull request is not recognised',
   'merge-pr.sh', '    if [ "$PR_HEAD" = "$AUDITED_HEAD" ]; then', '    if false; then', MP),
  ('M21-merged-other-head-accepted', 'merged at another head is reported as merged',
   'merge-pr.sh', '    die "the pull request is already merged at', '    report_merged "$PR_LANDED" ""; exit 0; die "the pull request is already merged at', MP),
  ('M22-race-never-reported', 'the tree comparison always says equal',
   'merge-pr.sh', 'if [ "$landed_tree" = "$head_tree" ]; then', 'if true; then', MP),
  ('M23-race-always-reported', 'the tree comparison always says different',
   'merge-pr.sh', 'if [ "$landed_tree" = "$head_tree" ]; then', 'if false; then', MP),
  ('M24-race-lists-own-commits', 'the squash and merge list starts at the merge base, not the checked base',
   'merge-pr.sh', '"${checked_base}..${landed}^1"', '"${AUDITED_HEAD}..${landed}"', MP),
  ('M25-rebase-list-unfiltered', 'the rebase list keeps the replayed commits of the PR',
   'merge-pr.sh', "git log --cherry-pick --right-only --format='%H %s' \"${AUDITED_HEAD}...${landed}\"", "git log --right-only --format='%H %s' \"${AUDITED_HEAD}...${landed}\"", MP),
  ('M26-queue-counts-as-merged', 'success with the pull request still open is reported as merged',
   'merge-pr.sh', '    if [ "$MERGE_RC" -eq 0 ]; then\n      die "gh pr merge returned success', '    if [ "$MERGE_RC" -eq 0 ]; then\n      report_merged "" ""; exit 0; die "gh pr merge returned success', MP),
  ('M27-method-ignored', 'every merge is a squash',
   'merge-pr.sh', '"--${METHOD}"', '"--squash"', MP),
  ('M28-auto-added', 'gh pr merge gets --auto',
   'merge-pr.sh', '"--${METHOD}" --match-head-commit', '"--${METHOD}" --auto --match-head-commit', MP),
  ('R01-readiness-containment-removed', 'condition 0 of the readiness check is gone',
   'check-merge-readiness.sh', 'if [ "$BASE0_RC" -eq 6 ]; then', 'if false; then', RD),
  ('R02-readiness-error-passes', 'an error in condition 0 (fetch failed) is not a failure',
   'check-merge-readiness.sh', 'elif [ "$BASE0_RC" -ne 0 ]; then\n  fail "$PR_BASE_MESSAGE"\n  exit 1\nfi', 'fi', RD),
  ('R03-readiness-base-guessed', 'a missing base name falls back to main',
   'lib/pr-reconcile.sh', '  if [ -z "$PR_BASE_NAME" ]; then\n    PR_BASE_MESSAGE="no base branch name', '  [ -z "$PR_BASE_NAME" ] && PR_BASE_NAME=main\n  if [ -z "$PR_BASE_NAME" ]; then\n    PR_BASE_MESSAGE="no base branch name', RD),
  ('R04-readiness-after-ci', 'the containment check is made after the CI wait, not before',
   'check-merge-readiness.sh', 'if ! pr_base_name "$WORKTREE_PATH" "$BRANCH"; then\n  fail "$PR_BASE_MESSAGE"\n  exit 1\nfi\nBASE0_HEAD', 'if ! ci_gate_wait "$WORKTREE_PATH" "$BRANCH"; then exit 1; fi\nif ! pr_base_name "$WORKTREE_PATH" "$BRANCH"; then\n  fail "$PR_BASE_MESSAGE"\n  exit 1\nfi\nBASE0_HEAD', RD),
  ('R05-readiness-pushes', 'the readiness check merges the base and pushes again',
   'check-merge-readiness.sh', 'if [ "$BASE0_RC" -eq 6 ]; then\n  printf', 'if [ "$BASE0_RC" -eq 6 ]; then\n  git -C "$WORKTREE_PATH" merge --no-edit "origin/${PR_BASE_NAME}" >/dev/null 2>&1; git -C "$WORKTREE_PATH" push origin "HEAD:${BRANCH}" >/dev/null 2>&1\n  printf', RD),
  ('L01-ancestor-compare-inverted', 'any base counts as contained',
   'lib/pr-reconcile.sh', '  git -C "$worktree" merge-base --is-ancestor "$PR_BASE_SHA" "$head_sha" 2>/dev/null\n  rc=$?', '  git -C "$worktree" merge-base --is-ancestor "$PR_BASE_SHA" "$head_sha" 2>/dev/null\n  rc=0', RD),
  ('L02-fetch-retry-removed', 'a lock collision on the fetch is not retried',
   'lib/pr-reconcile.sh', '    sleep "${CONCERTINO_FETCH_RETRY_SEC:-2}"\n    out="$(git -C "$worktree" fetch --no-tags origin "+refs/heads/${base_ref}:refs/remotes/origin/${base_ref}" 2>&1)"\n    rc=$?\n', '', MP),
  ('L03-fetch-error-ignored', 'a failed fetch is not an error',
   'lib/pr-reconcile.sh', '  if [ $rc -ne 0 ]; then\n    PR_BASE_MESSAGE="could not fetch', '  if false; then\n    PR_BASE_MESSAGE="could not fetch', RD),
  ('L04-missing-commits-not-named', 'the BASE-MOVED report names no commit',
   'lib/pr-reconcile.sh', "  shown=\"$(git -C \"$worktree\" log -n 10 --format='%H %s' \"${head_sha}..${PR_BASE_SHA}\" 2>/dev/null)\"", '  shown=""', RD),
  ('P01-third-rule-not-required', 'the merge script rule is not required',
   'check-agent-merge-permission.sh', '  "$MERGE_SCRIPT_RULE"\n)', ')', PERM),
  ('P02-deny-scan-skipped', 'deny and ask rules are not looked at',
   'check-agent-merge-permission.sh', 'SCAN_FILES=("$SETTINGS" "$LOCAL_SETTINGS")', 'SCAN_FILES=()', PERM),
  ('P03-ask-ignored', 'an ask rule does not count',
   'lib/merge-settings.cjs', "['deny', 'ask'].forEach", "['deny'].forEach", PERM),
  ('P04-user-file-not-read', 'the user settings.json is not read',
   'check-agent-merge-permission.sh', '[ -n "${HOME:-}" ] && SCAN_FILES+=("${HOME}/.claude/settings.json")', ':', PERM),
  ('P05-config-dir-not-read', '$CLAUDE_CONFIG_DIR/settings.json is not read',
   'check-agent-merge-permission.sh', '[ -n "${CLAUDE_CONFIG_DIR:-}" ] && SCAN_FILES+=("${CLAUDE_CONFIG_DIR}/settings.json")', ':', PERM),
  ('P06-local-file-not-read-for-deny', 'settings.local.json is not read for deny rules',
   'check-agent-merge-permission.sh', 'SCAN_FILES=("$SETTINGS" "$LOCAL_SETTINGS")', 'SCAN_FILES=("$SETTINGS")', PERM),
  ('P07-unparseable-file-passes', 'a settings file that cannot be parsed is skipped',
   'lib/merge-settings.cjs', "return { error: 'cannot be parsed as JSON: '", "return { findings: [], error0: 'cannot be parsed as JSON: '", PERM),
  ('P08-local-rule-not-accepted', 'the merge rule in settings.local.json is not accepted',
   'check-agent-merge-permission.sh', '[ "$rule" = "$MERGE_SCRIPT_RULE" ] && [ -f "$LOCAL_SETTINGS" ]', '[ "$rule" = "$MERGE_SCRIPT_RULE" ] && false', PERM),
  ('P09-narrow-rule-not-covering', 'a narrow rule that begins with gh pr merge does not count',
   'lib/merge-settings.cjs', "if (pattern.indexOf('gh pr merge') === 0) return true;", '', PERM),
  ('P10-sync-advised-when-off', 'the fix always says to run concertino sync',
   'check-agent-merge-permission.sh', 'CONFIG_ENABLED="false"\n', 'CONFIG_ENABLED="true"\n', PERM),
  ('U01-unknown-arg-accepted', 'check-pr-mergeable.sh accepts any flag',
   'check-pr-mergeable.sh', '    -*) echo "FAIL unknown argument: ${arg} (${USAGE})" >&2; exit 1 ;;', '    -*) ;;', MERGEABLE),
  ('U02-update-without-flag', 'the base is merged and pushed without --update-base',
   'check-pr-mergeable.sh', 'if [ "$UPDATE_BASE" -eq 1 ]; then', 'if true; then', MERGEABLE),
  ('U03-conflict-not-aborted', 'a conflicting base merge is left in progress',
   'lib/pr-reconcile.sh', '    git -C "$worktree" merge --abort >/dev/null 2>&1 || true\n    echo "update base:', '    echo "update base:', MERGEABLE),
  ('U04-update-rebases', 'the update force-pushes instead of merging',
   'lib/pr-reconcile.sh', 'push_out="$(git -C "$worktree" push origin "HEAD:${branch}" 2>&1)"\n  if [ $? -ne 0 ]; then\n    echo "update base:', 'push_out="$(git -C "$worktree" push --force origin "HEAD:${branch}" 2>&1)"\n  if [ $? -ne 0 ]; then\n    echo "update base:', MERGEABLE),
  # ---- cycle 2 ----
  ('C2-01-stale-state-kept', 'a failed last state read keeps an older read',
   'merge-pr.sh', '  STATE=""\n  LANDED=""\n  AFTER_RAW=', '  AFTER_RAW=', MP),
  ('C2-02-base-reread-compare-removed', 'the re-read base name may differ from the first',
   'merge-pr.sh', 'if [ "$BASE_NOW" != "$PR_BASE" ]; then', 'if false; then', MP),
  ('C2-03-base-reread-unreadable-ignored', 'a base name that cannot be read again is replaced by the first',
   'merge-pr.sh', 'BASE_RAW="$(pr_json "$PR_NUMBER" baseRefName)" \\\n  || die "could not read the pull request\'s base branch again before the last check: $(printf \'%s\' "$BASE_RAW" | cut -c1-200)"\nBASE_NOW="$(printf \'%s\' "$BASE_RAW" | jq -r \'.baseRefName // ""\' 2>/dev/null)"\n[ -n "$BASE_NOW" ] || die "no base branch name in gh\'s answer when read again before the last check; not guessing one"',
   'BASE_RAW="$(pr_json "$PR_NUMBER" baseRefName)" || BASE_RAW=""\nBASE_NOW="$(printf \'%s\' "$BASE_RAW" | jq -r \'.baseRefName // ""\' 2>/dev/null)"\n[ -n "$BASE_NOW" ] || BASE_NOW="$PR_BASE"', MP),
  ('C2-04-base-reread-removed', 'the base name is not read again before the last check',
   'merge-pr.sh', 'BASE_RAW="$(pr_json "$PR_NUMBER" baseRefName)"', 'BASE_RAW="$(printf \'{"baseRefName":"%s"}\' "$PR_BASE")"', MP),
  ('C2-05-state-after-fetch-skipped', 'after a failed command and a moved base, BASE-MOVED is returned without a second state read',
   'merge-pr.sh', '        *) die "gh pr merge failed and the pull request\'s state could not be confirmed afterwards; it may have merged, check by hand" ;;', '        *) ;;', MP),
  ('C2-06-own-landing-check-removed', 'a base commit with the audited head\'s own content still counts as a moved base',
   'merge-pr.sh', 'die "gh pr merge failed, and a commit on ${PR_BASE} has exactly', 'true "gh pr merge failed, and a commit on ${PR_BASE} has exactly', MP),
  ('C2-07-merged-after-fetch-ignored', 'a MERGED read after the fetch is not reported as merged',
   'merge-pr.sh', '        MERGED)\n          report_merged "$(printf \'%s\' "$AGAIN_RAW"', '        XMERGED)\n          report_merged "$(printf \'%s\' "$AGAIN_RAW"', MP),
  ('C2-08-fork-default', 'a missing isCrossRepository reads as not a fork',
   'merge-pr.sh', "jq -r '.isCrossRepository' ", "jq -r '.isCrossRepository // false' ", MP),
  ('C2-09-draft-default', 'a missing isDraft reads as not a draft',
   'merge-pr.sh', "jq -r '.isDraft' ", "jq -r '.isDraft // false' ", MP),
  ('C2-10-base-moved-after-failed-command-removed', 'the BASE-MOVED answer after a failed merge command is removed',
   'merge-pr.sh', '      printf \'%s\\n\' "$PR_BASE_MESSAGE" >&2\n      exit 6\n    fi\n    die "gh pr merge failed', '      printf \'%s\\n\' "$PR_BASE_MESSAGE" >&2\n      exit 1\n    fi\n    die "gh pr merge failed', MP),
  ('C2-11-closed-reported-as-merged', 'CLOSED after the merge command is reported as merged',
   'merge-pr.sh', '  CLOSED)\n    die "the pull request is CLOSED', '  CLOSED)\n    exit 0\n    die "the pull request is CLOSED', MP),
  ('C2-12-stale-check-base-requeried', 'condition 3b asks gh for the base name a second time',
   'check-merge-readiness.sh', 'C3_BASE_REF="$PR_BASE_NAME"', 'C3_BASE_REF="$(gh pr view "$BRANCH" --json baseRefName 2>/dev/null | jq -r .baseRefName)"', RD),
  ('C2-13-stale-check-base-falls-back-to-main', 'condition 3b falls back to main',
   'check-merge-readiness.sh', 'C3_BASE_REF="$PR_BASE_NAME"', 'C3_BASE_REF="${CONCERTINO_BASE_BRANCH:-main}"', RD),
  ('C2-14-protected-path-base-falls-back-to-main', 'the protected-path check falls back to main',
   'check-merge-readiness.sh', 'PP_BASE_REF="$PR_BASE_NAME"', 'PP_BASE_REF="${CONCERTINO_BASE_BRANCH:-main}"', RD),
  ('C4-01-ancestry-error-is-a-pass', 'pr_base_contained returns 0 when git merge-base --is-ancestor fails with an error',
   'lib/pr-reconcile.sh', '  if [ $rc -ne 1 ]; then\n    PR_BASE_MESSAGE="could not compare', '  if [ $rc -ne 1 ]; then\n    return 0\n    PR_BASE_MESSAGE="could not compare', MP),
  ('C4-02-first-run-start-used', 'merge-pr.sh uses the first run.start instead of the last',
   'merge-pr.sh', '| last\n', '| first\n', MP),
  ('C4-03-merged-state-ignored-readiness', 'pr_base_name treats MERGED and CLOSED like OPEN (readiness)',
   'lib/pr-reconcile.sh', '    OPEN) ;;\n    MERGED|CLOSED)', '    OPEN|MERGED|CLOSED) ;;\n    NEVER)', RD),
  ('C4-04-merged-state-ignored-update-base', 'pr_base_name treats MERGED and CLOSED like OPEN (--update-base)',
   'lib/pr-reconcile.sh', '    OPEN) ;;\n    MERGED|CLOSED)', '    OPEN|MERGED|CLOSED) ;;\n    NEVER)', MERGEABLE),
  ('C4-05-missing-state-passes', 'a missing state is let through',
   'lib/pr-reconcile.sh', '    *)\n      PR_BASE_MESSAGE="the pull request\'s state is missing', '    *)\n      return 0\n      PR_BASE_MESSAGE="the pull request\'s state is missing', RD),
  ('C4-06-no-state-reread-before-exit-6', 'merge-pr.sh does not read the state again before exit 6',
   'merge-pr.sh', 'if [ "$LAST_STATE" = "MERGED" ]; then', 'if false; then', MP),
  ('C4-07-failed-push-never-retried', 'pr_update_base_once does not push an unpushed merge on the next call',
   'lib/pr-reconcile.sh', '    if [ "$(git -C "$worktree" rev-list --parents -n 1 HEAD', '    if false && [ "$(git -C "$worktree" rev-list --parents -n 1 HEAD', MERGEABLE),
  ('C5-01-merged-head-comparison-removed', 'finish_merged no longer compares the merged head with the audited head',
   'merge-pr.sh', 'if [ -z "$head" ] || [ "$head" != "$AUDITED_HEAD" ]; then', 'if false; then', MP),
  ('C5-02-missing-merged-head-accepted', 'finish_merged accepts a missing head',
   'merge-pr.sh', 'if [ -z "$head" ] || [ "$head" != "$AUDITED_HEAD" ]; then', 'if [ -n "$head" ] && [ "$head" != "$AUDITED_HEAD" ]; then', MP),
  ('C3-01-last-check-moved-before-readiness', 'the whole last-check block (base re-read, fetch, containment) runs before the readiness call',
   'merge-pr.sh', '@@MOVE_LAST_CHECK@@', '', MP),
]

if os.path.isdir(os.path.join(SCRATCH, 'mut')):
  shutil.rmtree(os.path.join(SCRATCH, 'mut'))
os.makedirs(os.path.join(SCRATCH, 'mut'))

def run_suite(scripts_dir, suite):
  env = dict(os.environ)
  env['CONCERTINO_TEST_SCRIPTS_DIR'] = scripts_dir
  p = subprocess.run(['nice', '-n', '19', 'bash', os.path.join(WT, 'test', 'scripts', suite)],
                     cwd=WT, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, universal_newlines=True)
  fails = re.findall(r'^  FAIL (\S+)', p.stdout, re.M)
  summary = re.findall(r'(\d+) passed, (\d+) failed', p.stdout)
  return p.returncode, fails, (summary[-1] if summary else None)

print('# CON-236 mutation runs (one mutation per refusal; each is run against its own suite)')
print('# baseline first: the unmodified scripts must pass every suite')
for suite in (MP, RD, PERM, MERGEABLE):
  rc, fails, summ = run_suite(os.path.join(WT, 'core', 'scripts'), suite)
  print('BASELINE %-40s exit=%d passed/failed=%s' % (suite, rc, summ))
  sys.stdout.flush()

survivors = []
for (mid, what, rel, old, new, suite) in M:
  if ONLY and mid not in ONLY:
    continue
  root = os.path.join(SCRATCH, 'mut', mid)
  scripts = os.path.join(root, 'core', 'scripts')
  shutil.copytree(os.path.join(WT, 'core', 'scripts'), scripts)
  os.symlink(os.path.join(WT, 'lib'), os.path.join(root, 'lib'))
  path = os.path.join(scripts, rel)
  text = open(path).read()
  if old == '@@MOVE_LAST_CHECK@@':
    a = text.index('BASE_RAW="$(pr_json')
    b = text.index('# --- 7: merge')
    block = text[a:b]
    text = text[:a] + text[b:]
    k = text.index('# --- 4: every readiness')
    text = text[:k] + block + text[k:]
    old = block
    new = ''
    open(path, 'w').write(text)
    rc, fails, summ = run_suite(scripts, suite)
    verdict = 'KILLED' if rc != 0 else 'SURVIVED'
    if rc == 0: survivors.append(mid)
    print('MUTATION %s: %s' % (mid, what))
    print('  suite %s exit=%d passed/failed=%s -> %s' % (suite, rc, summ, verdict))
    if fails:
      print('  failing cases: ' + ', '.join(fails[:10]) + (' ... (%d in all)' % len(fails) if len(fails) > 10 else ''))
    sys.stdout.flush()
    shutil.rmtree(root)
    continue
  if text.count(old) < 1:
    print('MUTATION %s: COULD NOT APPLY (text not found) -- %s' % (mid, what))
    survivors.append(mid + ' (not applied)')
    continue
  open(path, 'w').write(text.replace(old, new, 1))
  rc, fails, summ = run_suite(scripts, suite)
  verdict = 'KILLED' if rc != 0 else 'SURVIVED'
  if rc == 0:
    survivors.append(mid)
  print('MUTATION %s: %s' % (mid, what))
  print('  suite %s exit=%d passed/failed=%s -> %s' % (suite, rc, summ, verdict))
  if fails:
    print('  failing cases: ' + ', '.join(fails[:10]) + (' ... (%d in all)' % len(fails) if len(fails) > 10 else ''))
  sys.stdout.flush()
  shutil.rmtree(root)

print('SURVIVORS: ' + (', '.join(survivors) if survivors else 'none'))
