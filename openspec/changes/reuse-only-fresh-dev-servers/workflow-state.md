# Workflow State — CON-155

TICKET_ID: CON-155
CHANGE_NAME: reuse-only-fresh-dev-servers
WORKTREE_PATH: /home/matt/Development/concertino/.concertino/worktrees/bug/stale-server-reuse-freshness/CON-155
BRANCH: bug/stale-server-reuse-freshness/CON-155
REVIEW_BASE_BRANCH: main
REVIEW_BASE_REMOTE: origin
PHASE: Delivery
CYCLE: 2
DEV_PORT: 5402
BACKEND_PORT: 8309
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
CONSTRAINTS: [{"id":"C1","text":"Tests only under nice -n 19, at most 2 workers, after checking uptime/free; wait while load>10 or available<8GB","agreed_at":"planning","retired":false},{"id":"C2","text":"Never run start/stop-servers against helio or any real JVM/sbt/npm dev server; never signal a process you did not start","agreed_at":"planning","retired":false}]
CONSTRAINT_REVIEWS: [{"gate":"planning","round":1,"verdict":"n/a","promoted":["C1","C2"]},{"verdict_seq":1,"gate":"design","round":1,"verdict":"REFUTE","promoted":[]},{"verdict_seq":2,"gate":"design","round":2,"verdict":"CONFIRM","promoted":[]},{"verdict_seq":3,"gate":"final","round":1,"verdict":"CONFIRM","promoted":[]}]
SKEPTIC_VERDICTS_TOTAL: 3
