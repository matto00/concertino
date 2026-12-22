# Workflow State — <TICKET_ID>

# Written by the orchestrator on every phase transition so a compacted or resumed
# session can recover. Holds ONLY ids/paths/counters — never prose procedure,
# except CONSTRAINTS, a bounded exception carrying short standing-constraint
# text (see the methodology-carryover spec) — every other field keeps the
# original invariant.

TICKET_ID: <id>
CHANGE_NAME: <name>
WORKTREE_PATH: <abs path>
BRANCH: <branch>
# CON-152: the review diff base's REMOTE/BRANCH coordinates, resolved once
# at Setup (defaulting to CONCERTINO_BASE_REMOTE/CONCERTINO_BASE_BRANCH,
# same as setup-worktree.sh) and safe to cache — unlike a SHA, a remote name
# and branch name don't go stale mid-run. The ACTUAL merge-base SHA is never
# cached here: every review-bearing role (executor's gate-selection diff,
# evaluator, skeptic, auditor) calls `resolve-review-base.sh "$WORKTREE_PATH"
# "$REVIEW_BASE_BRANCH" "$REVIEW_BASE_REMOTE"` LIVE, immediately before its
# own diff, and uses the SHA it prints right then. A cycle-1 design that
# cached the resolved SHA here reviewed a diff that silently grew (or, after
# a BEHIND auto-reconcile mid-run, silently SHRANK to hide the reconciled
# commits) every time the remote base branch moved after the cache was
# written — recomputing live is what actually closes CON-152, not caching
# harder. See resolve-review-base.sh's header for the incident.
REVIEW_BASE_BRANCH: <branch>
REVIEW_BASE_REMOTE: <remote>
PHASE: Setup | Planning | Execution | Evaluation | Delivery | Cleanup
# Enforced by PHASE_ORDER in lib/ui/reducer.js — keep both lists in sync.
# CON-221. Two counters that must never be read as each other.
# EXECUTOR_RUNS: every executor spawn or resume, for any reason. It records the
# shape of the run; no budget bounds it and nothing compares it with one.
# EVAL_CYCLES: evaluator FAIL verdicts. The only quantity EXECUTION_CYCLES
# bounds (check-cycle-budget.sh reads these two lines and nothing else). Never
# lowered; an owner grant raises EXECUTION_CYCLES instead. A file without
# EVAL_CYCLES is from before CON-221 and is converted, never read as 0 (see
# "Legacy state file" in the orchestrator role).
EXECUTOR_RUNS: <n>
EVAL_CYCLES: <n>
DEV_PORT: <port>
BACKEND_PORT: <port>
EXECUTOR_AGENT_ID: <id-or-name>
EVALUATOR_AGENT_ID: <id-or-name>
LAST_EVAL_VERDICT: PASS | FAIL | BLOCKER | —
LAST_EVAL_REPORT: <path or —>
# SKEPTIC_CYCLE: final-gate REFUTE rounds, the quantity SKEPTIC_FINAL_ROUNDS
# bounds. (Design-gate rounds are the `round` of the design CONSTRAINT_REVIEWS
# entries.)
SKEPTIC_CYCLE: <n>
LAST_SKEPTIC_VERDICT: CONFIRM | REFUTE | BLOCKER | —
# CON-185: LAST_EVAL_VERDICT and LAST_SKEPTIC_VERDICT are this file's own
# accounting, never the record the scripts judge. A gate counts only through
# the run's events.jsonl: the reviewer's own `verdict` event after the last
# `run.start`, with a `ref` that names a report that exists. A second
# `setup-worktree.sh` writes a new `run.start`, after which all three gates
# must run again; read lost ports from the last `run.start` instead.
# Resolved once at Setup (per-run override wins over agentMerge.enabled config
# default) and never recomputed — survives compaction/resume like every other
# run-level decision here.
AGENT_MERGE: true | false
# CON-236. How many times the base branch was merged into the PR branch after
# an auditor `BASE-MOVED` verdict (agent-merge runs only). Limit 3, then an
# escalation; `update-again` resets it to 0. Absent from an existing file
# reads as 0 (never a parse failure).
BASE_UPDATES: <n> | 0
# design-ticket-type (CON-100). Resolved once at Setup, alongside AGENT_MERGE:
# label `type:design` (exact match) wins; else title prefix `[DESIGN] `; else
# `feature`. Never recomputed later in the run.
TICKET_TYPE: design | feature
# design-ticket-type (CON-100). One entry per open question a design ticket's
# Planning raised: its answer, the "Triaging a suggested follow-up" verdict
# (fold-in|standalone|discard), and, once actioned, a reference to the result
# (a merged PR link for fold-in, a new ticket id for standalone, or null for
# discard/unactioned) — so a resumed/compacted session recovers exactly which
# questions were raised, answered, and triaged. null for TICKET_TYPE: feature.
DESIGN_QUESTIONS: [{"question":"...","answer":"...","verdict":"fold-in|standalone|discard","action_ref":"..."}] | null
# --- delivery-speed-presets (CON-22) — resolved once at Setup from
# setup-worktree.sh's extended READY contract (speed=/budgets=/models=/
# second_final_gate_skeptic=/evaluator_clean_worktree=), never recomputed —
# every role reads the bound it needs from here instead of a sync-time-baked
# {{var:budgets.X}} constant, since a speed's numbers vary per invocation.
SPEED: fast | default | slow
EXECUTION_CYCLES: <n>
SKEPTIC_DESIGN_ROUNDS: <n>
SKEPTIC_FINAL_ROUNDS: <n>
DEBUG_ATTEMPTS: <n>
# Per-role resolved model (Claude Code only — see core/roles/orchestrator.md's
# per-spawn model override instruction). Codex's model is fixed at the last
# `concertino sync`, not re-resolved per invocation — this field is still
# written on Codex for audit/reference, just not read for a per-spawn override.
MODELS: {"orchestrator":"<model>","executor":"<model>","evaluator":"<model>","skeptic":"<model>","auditor":"<model>"}
# slow-only flags — false at every other speed; see core/roles/evaluator.md /
# core/roles/orchestrator.md for how each is used.
SECOND_FINAL_GATE_SKEPTIC: true | false
EVALUATOR_CLEAN_WORKTREE: true | false
# escalation-bubble-up (CON-76). Set only while a --raise-only escalation is
# outstanding and this orchestrator has returned control to its parent,
# waiting to be SendMessage-resumed with the resolution. null otherwise.
PENDING_ESCALATION: {"question":"...","options":"...","context_ref":"...","raised_at":<ms>,"kind":"planning|blocker|budget|followup|final-gate"} | null
# --- methodology-carryover (CON-161). CONSTRAINTS: standing methodology
# constraints agreed at Planning or a design-gate/final-gate skeptic verdict,
# binding for the rest of the run, mirrored as `- [C<n>] <text>` bullets under
# tasks.md's `## Standing Constraints` section. Never deleted — a superseded
# or expired constraint is marked retired: true instead, and resuming roles
# skip retired entries. Absent from an existing file reads as [] (never a
# parse failure).
CONSTRAINTS: [{"id":"C<n>","text":"...","agreed_at":"planning|design-gate|final-gate","retired":false}] | []
# CONSTRAINT_REVIEWS: one entry per skeptic verdict at the design/final gate
# (every round, CONFIRM and REFUTE alike) plus one entry per Planning
# ESCALATION resolution that promotes a constraint (gate: "planning",
# verdict: "n/a", excluded from SKEPTIC_VERDICTS_TOTAL). `promoted` lists any
# CONSTRAINTS ids newly written as a result of that verdict/resolution
# (empty if none). Absent from an existing file reads as [] (never a parse
# failure).
CONSTRAINT_REVIEWS: [{"verdict_seq":<n>,"gate":"design|final|planning","round":<n>,"verdict":"CONFIRM|REFUTE|n/a","promoted":["C<n>",...]}] | []
# SKEPTIC_VERDICTS_TOTAL: incremented immediately after every skeptic spawn
# returns (design gate or final gate), independent of promotion — a count of
# skeptic spawns only, never incremented for a planning-gate review entry.
# Absent from an existing file reads as 0 (never a parse failure).
SKEPTIC_VERDICTS_TOTAL: <n> | 0
