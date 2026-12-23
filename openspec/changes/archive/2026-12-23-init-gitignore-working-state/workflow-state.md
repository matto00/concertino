# Workflow State — CON-233

TICKET_ID: CON-233
CHANGE_NAME: init-gitignore-working-state
WORKTREE_PATH: /home/matt/Development/concertino/.concertino/worktrees/bug/init-gitignore-working-state/CON-233
BRANCH: bug/init-gitignore-working-state/CON-233
REVIEW_BASE_BRANCH: main
REVIEW_BASE_REMOTE: origin
PHASE: Delivery
EXECUTOR_RUNS: 2
EVAL_CYCLES: 1
DEV_PORT: 5480
BACKEND_PORT: 8387
EXECUTOR_AGENT_ID: —
EVALUATOR_AGENT_ID: —
LAST_EVAL_VERDICT: —
LAST_EVAL_REPORT: —
SKEPTIC_CYCLE: 0
LAST_SKEPTIC_VERDICT: —
AGENT_MERGE: true
BASE_UPDATES: 0
TICKET_TYPE: feature
DESIGN_QUESTIONS: null
SPEED: default
EXECUTION_CYCLES: 3
SKEPTIC_DESIGN_ROUNDS: 3
SKEPTIC_FINAL_ROUNDS: 2
DEBUG_ATTEMPTS: 2
MODELS: {"orchestrator":"sonnet","executor":"sonnet","evaluator":"sonnet","skeptic":"sonnet","auditor":"sonnet"}
SECOND_FINAL_GATE_SKEPTIC: false
EVALUATOR_CLEAN_WORKTREE: false
PENDING_ESCALATION: null
CONSTRAINTS: [{"id":"C1","text":"Run uptime and free -g before every test run and every 3 minutes during long ones; tests under nice -n 19, at most 2 parallel workers, long suites in chunks, shell suites in the foreground; pause and poll if 1-minute load > 10 or available memory < 8 GB.","agreed_at":"planning","retired":false},{"id":"C2","text":"Never kill a process, never use timeout wrappers, never look up parent/child processes. Never touch helio or tessera.service, the CON-157/CON-222/CON-225 worktrees or PRs #170/#180/#181. Never read or print secrets files or dump the environment. Edit files only with Write/Edit. No Linear writes. A refused tool call is parked and reported, never retried another way.","agreed_at":"planning","retired":false},{"id":"C3","text":"Tests use scratch repos only; never run init against, or edit the .gitignore of, a real repository outside this worktree (never ~/Development/concertino-sandbox).","agreed_at":"planning","retired":false}]
CONSTRAINT_REVIEWS: [{"verdict_seq":0,"gate":"planning","round":1,"verdict":"n/a","promoted":["C1","C2","C3"]},{"verdict_seq":1,"gate":"design","round":1,"verdict":"REFUTE","promoted":[]},{"verdict_seq":2,"gate":"design","round":2,"verdict":"CONFIRM","promoted":[]},{"verdict_seq":3,"gate":"final","round":1,"verdict":"CONFIRM","promoted":[]}]
SKEPTIC_VERDICTS_TOTAL: 3
