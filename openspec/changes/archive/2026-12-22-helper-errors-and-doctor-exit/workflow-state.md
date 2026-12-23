# Workflow State — CON-217

TICKET_ID: CON-217
CHANGE_NAME: helper-errors-and-doctor-exit
WORKTREE_PATH: /home/matt/Development/concertino/.concertino/worktrees/bug/helper-stderr-doctor-contract/CON-217
BRANCH: bug/helper-stderr-doctor-contract/CON-217
REVIEW_BASE_BRANCH: main
REVIEW_BASE_REMOTE: origin
PHASE: Delivery
EXECUTOR_RUNS: 3
EVAL_CYCLES: 0
DEV_PORT: 5464
BACKEND_PORT: 8371
EXECUTOR_AGENT_ID: —
EVALUATOR_AGENT_ID: —
LAST_EVAL_VERDICT: —
LAST_EVAL_REPORT: —
SKEPTIC_CYCLE: 2
LAST_SKEPTIC_VERDICT: —
AGENT_MERGE: true
BASE_UPDATES: 0
TICKET_TYPE: feature
DESIGN_QUESTIONS: null
SPEED: default
EXECUTION_CYCLES: 3
SKEPTIC_DESIGN_ROUNDS: 3
SKEPTIC_FINAL_ROUNDS: 3
DEBUG_ATTEMPTS: 2
MODELS: {"orchestrator":"sonnet","executor":"sonnet","evaluator":"sonnet","skeptic":"sonnet","auditor":"sonnet"}
SECOND_FINAL_GATE_SKEPTIC: false
EVALUATOR_CLEAN_WORKTREE: false
SKEPTIC_VERDICTS_TOTAL: 6
CONSTRAINTS: [{"id":"C1","text":"Before every test run, and at least every 3 minutes during long ones, check uptime and free -g; run tests under nice -n 19 with at most 2 parallel workers, in chunks; pause in-turn if 1-minute load > 10 or available memory < 8 GB.","agreed_at":"planning","retired":false},{"id":"C2","text":"Never kill any process (including via timeout wrappers) and never look up process parents or children; run shell suites in the foreground with long per-call timeouts (600000); if something stalls, park and report PIDs.","agreed_at":"planning","retired":false},{"id":"C3","text":"Edit files only with the Write/Edit tools (no heredoc rewrites, python edits, sed -i, or git apply); work only in this ticket's worktree and the main checkout; never touch the CON-157 worktree, PR #170, helio, or tessera.service; no Linear writes.","agreed_at":"planning","retired":false}]
CONSTRAINT_REVIEWS: [{"gate":"planning","round":1,"verdict":"n/a","promoted":["C1","C2","C3"]},{"verdict_seq":1,"gate":"design","round":1,"verdict":"REFUTE","promoted":[]},{"verdict_seq":2,"gate":"design","round":2,"verdict":"REFUTE","promoted":[]},{"verdict_seq":3,"gate":"design","round":3,"verdict":"CONFIRM","promoted":[]},{"verdict_seq":4,"gate":"final","round":1,"verdict":"REFUTE","promoted":[]},{"verdict_seq":5,"gate":"final","round":2,"verdict":"REFUTE","promoted":[]},{"verdict_seq":6,"gate":"final","round":3,"verdict":"CONFIRM","promoted":[]}]
LAST_EVAL_VERDICT_AT_HEAD: 35bceba PASS (evaluation-2.md)
RESOLVED_ESCALATION: {"answer":"extend-final-gate","channel":"chat","answered_at":1798006729104,"note":"one extension only; a further REFUTE parks","kind":"final-gate","question":"Final gate REFUTEd twice (budget exhausted): grant one more fix round, deliver as is, or halt?","options":["proceed-to-delivery","extend-final-gate","halt"],"report":"openspec/changes/helper-errors-and-doctor-exit/skeptic-final-2.md","raised_at":1798006411245}
