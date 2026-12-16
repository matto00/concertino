# Workflow State: CON-207

TICKET_ID: CON-207
CHANGE_NAME: ci-zero-checks-not-green
WORKTREE_PATH: /home/matt/Development/concertino/.concertino/worktrees/bug/ci-zero-checks-not-green/CON-207
BRANCH: bug/ci-zero-checks-not-green/CON-207
REVIEW_BASE_BRANCH: main
REVIEW_BASE_REMOTE: origin
PHASE: Delivery
CYCLE: 2
DEV_PORT: 5454
BACKEND_PORT: 8361
EXECUTOR_AGENT_ID: acc0b79130148d187
EVALUATOR_AGENT_ID: a3a9a4a0bbd81c62d
LAST_EVAL_VERDICT: PASS
LAST_EVAL_REPORT: evaluation-2.md
SKEPTIC_CYCLE: 1
LAST_SKEPTIC_VERDICT: CONFIRM
AGENT_MERGE: false
TICKET_TYPE: feature
DESIGN_QUESTIONS: null
SPEED: default
EXECUTION_CYCLES: 3
SKEPTIC_DESIGN_ROUNDS: 3
SKEPTIC_FINAL_ROUNDS: 2
DEBUG_ATTEMPTS: 2
MODELS: {"orchestrator":"opus","executor":"sonnet","evaluator":"opus","skeptic":"opus","auditor":"sonnet"}
SECOND_FINAL_GATE_SKEPTIC: false
EVALUATOR_CLEAN_WORKTREE: false
PENDING_ESCALATION: null
CONSTRAINTS: [{"id":"C1","text":"Red first: each new refusal is shown failing before the fix (raw output committed), and has a mutation that makes its test fail.","agreed_at":"planning","retired":false},{"id":"C2","text":"Tests stub `gh`; no real PR is touched. One test process at a time, under `nice -n 19`.","agreed_at":"planning","retired":false}]
CONSTRAINT_REVIEWS: [{"gate":"planning","round":1,"verdict":"n/a","promoted":["C1","C2"]},{"verdict_seq":1,"gate":"design","round":1,"verdict":"CONFIRM","promoted":[]},{"verdict_seq":2,"gate":"final","round":1,"verdict":"CONFIRM","promoted":[]}]
SKEPTIC_VERDICTS_TOTAL: 2
