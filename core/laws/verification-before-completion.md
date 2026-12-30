---
name: verification-before-completion
description: Iron Law for completion claims — no claim without fresh verification evidence.
applies_to: executor, evaluator, skeptic
inspired_by: superpowers/verification-before-completion (https://github.com/obra/superpowers)
note: Inspired by superpowers; rewritten for Concertino. No runtime dependency.
---

# Verification Before Completion

## The Iron Law

**NO COMPLETION CLAIM WITHOUT FRESH VERIFICATION EVIDENCE.**

You may not state that something passes, builds, works, or is done until you have
**run the verifying command fresh, read its full output and exit code, and the
output matches the claim.** Paste the evidence. Assertion is not evidence.

## The gate function (every claim passes through this)

1. **IDENTIFY** the command that verifies the claim.
2. **RUN** it fresh and in full (not from memory of an earlier run).
3. **READ** the complete output and the exit code.
4. **VERIFY** the output actually matches the claim.
5. **ONLY THEN** state the claim — with the output pasted as evidence.

## Your verification commands

The commands that verify your project's claims are declared in
`concertino.config.json → gates`, each with a `name`, a `when` file-glob (so you
only run the gates for the areas you touched), and the `command` to run. The
rendered version of your agent role lists the concrete gates for this project.

| Claim                   | Required evidence                                                  |
| ----------------------- | ------------------------------------------------------------------ |
| A gate passes           | that gate's command output + exit code, matching the claim         |
| Bug fixed               | the original symptom's test/probe now passing (was failing before) |
| Regression test added   | the test fails before the fix and passes after — show both         |
| Acceptance criteria met | line-by-line checklist against actual observed output              |

Run only the gates whose `when` matches your changed files, enumerated via
the LIVE-resolved review base (CON-152 — never a hand-typed
`main`/`<base>` ref, which never moves for the life of the worktree):

```bash
BASE_SHA="$(scripts/concertino/resolve-review-base.sh "$WORKTREE_PATH" "$REVIEW_BASE_BRANCH" "$REVIEW_BASE_REMOTE")" \
  || { echo "BLOCKER: could not resolve the review diff base — see resolve-review-base.sh's stderr above"; exit 1; }
git diff --name-only --ignore-submodules=none "$BASE_SHA"...HEAD
```

(fields from `workflow-state.md`; the script falls back to its own config
defaults when they're absent.) **Check the exit status, always**: the
script prints exactly the SHA on success and nothing on failure — never
pipe through `sed`/`awk` or ignore a non-zero exit, either of which leaves
`BASE_SHA` empty and turns this into a silent no-op diff instead of a loud
error.

## Evidence rules

- Gate results in your return/handoff must be **pasted command output with exit
  codes**, not prose summaries. "Tests pass" is not evidence; the runner's
  summary line is.
- Never rely on a sub-agent's _report_ of success — verify independently. (This is
  why the evaluator calls the gates itself rather than trusting the executor.)
- A `REUSED` answer from `run-gate.sh` counts as fresh evidence once you have
  read the log it names: a script recorded that pass on this exact code. An
  agent's statement that something passed never does.

## Rules for trusting a check (R1-R4)

Fresh output is evidence only if the check that produced it could have said
otherwise. Each rule says when it applies.

- **R1. Show that the check can fail.** When a check is new or changed, or its
  ability to fail is itself the claim, break the thing it guards and see it
  report failure. Break the very artifact the check reads, not a source it was
  built or copied from. Use a scratch copy or disposable fixture, or revert and
  confirm the revert. Never leave the tree modified; a read-only role uses a
  disposable copy.
- **R2. Count what actually ran.** Whenever you rely on a passing check or test
  run, read how many assertions, tests or files it examined, and compare that
  with the expected number when one is known. A helper that passes when the file
  it should inspect is missing still prints a pass. If no count is printed, list
  what was examined (a verbose or list mode) or state that the count is unknown.
- **R3. Give every probe a positive control.** Whenever a claim rests on an
  ad-hoc probe reporting nothing wrong (no match, a zero count, or a success
  status from a command line you composed), first show that the same invocation
  can find a known-present instance. For a success status, show that the same
  command line reports failure on a known-bad input: a pipe, for example, reports
  the status of its last command. The project's declared gates are not ad-hoc
  probes.
- **R4. Name the consumer of the signal.** When a check is added or changed, or
  is called a gate, state who reads the result and what they do differently
  because of it. That consumer must actually act on it. A check whose exit status
  the caller ignores is not a gate, however clearly it prints the problem.

### What R1-R4 cover, and what they do not

| How a check misleads                                               | Coverage                                                                          |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------------- |
| It cannot fail, or nothing ran                                     | R1, R2                                                                            |
| The measurement is broken (a pipe swallows the exit status)        | R3, only when the control goes through the identical command line                 |
| A substituted or different tool returns nothing                    | R3                                                                                |
| Nobody acts on the signal                                          | R4                                                                                |
| It is empty only in some configurations (unset variable, missing prerequisite) | Not reliably covered: a control in one configuration says nothing about another |
| The assertion accepts an unrelated symptom                         | Not covered: a positive control matches too                                       |
| It reports failure although the action succeeded                   | Not covered: all four rules assume the risk is a false pass                       |
| You altered a different artifact than the check reads              | A misapplication of R1 or R3 (see R1)                                             |

These are known classes and the list is open. Satisfying all four rules does not
prove a check correct.

## Banned hedge language (STOP before using)

"should," "should be fine," "probably," "seems to," "I think it works," and
premature celebration ("Done!", "Perfect!", "All set!") **before** the evidence
exists. Run the command, read the output, then claim — never the reverse.
