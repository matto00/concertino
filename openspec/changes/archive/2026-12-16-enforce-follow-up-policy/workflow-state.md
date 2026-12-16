# Workflow State — CON-295

TICKET_ID: CON-295
CHANGE_NAME: enforce-follow-up-policy
WORKTREE_PATH: /home/matt/Development/concertino/.concertino/worktrees/feature/follow-up-policy-enforcement/CON-295
BRANCH: feature/follow-up-policy-enforcement/CON-295
REVIEW_BASE_BRANCH: main
REVIEW_BASE_REMOTE: origin
PHASE: Delivery
CYCLE: 7
DEV_PORT: 5542
BACKEND_PORT: 8449
EXECUTOR_AGENT_ID: a3c210eb7c0319c87
EVALUATOR_AGENT_ID: ab32fe834482ec0c7
LAST_EVAL_VERDICT: PASS
LAST_EVAL_REPORT: evaluation-10.md
SKEPTIC_CYCLE: 4
LAST_SKEPTIC_VERDICT: CONFIRM
AGENT_MERGE: false
TICKET_TYPE: feature
DESIGN_QUESTIONS: null
SPEED: default
EXECUTION_CYCLES: 7
SKEPTIC_DESIGN_ROUNDS: 3
SKEPTIC_FINAL_ROUNDS: 4
DEBUG_ATTEMPTS: 2
MODELS: {"orchestrator":"opus","executor":"sonnet","evaluator":"opus","skeptic":"opus","auditor":"none"}
SECOND_FINAL_GATE_SKEPTIC: false
EVALUATOR_CLEAN_WORKTREE: false
PENDING_ESCALATION: null
CONSTRAINTS: [{"id":"C1","text":"Red first, raw output committed; each refusal has a mutation","agreed_at":"planning","retired":false},{"id":"C2","text":"No test reaches a real tracker or GitHub; one test process at a time, nice -n 19","agreed_at":"planning","retired":false},{"id":"C3","text":"Never read or print env files or environment dumps; no pkill/pgrep/killall; quoted heredocs only","agreed_at":"planning","retired":false},{"id":"C4","text":"Write only in the worktree and the two scratch directories","agreed_at":"planning","retired":false},{"id":"C5","text":"Every claim of enforcement names the code that enforces it","agreed_at":"planning","retired":false}]
CONSTRAINT_REVIEWS: [{"gate":"planning","round":1,"verdict":"n/a","promoted":["C1","C2","C3","C4","C5"]},{"verdict_seq":1,"gate":"design","round":1,"verdict":"REFUTE","promoted":[]},{"verdict_seq":2,"gate":"design","round":2,"verdict":"CONFIRM","promoted":[]},{"verdict_seq":3,"gate":"final","round":1,"verdict":"REFUTE","promoted":[]},{"verdict_seq":4,"gate":"final","round":2,"verdict":"REFUTE","promoted":[]},{"verdict_seq":5,"gate":"final","round":3,"verdict":"REFUTE","promoted":[]},{"verdict_seq":6,"gate":"final","round":4,"verdict":"CONFIRM","promoted":[]}]
SKEPTIC_VERDICTS_TOTAL: 6
