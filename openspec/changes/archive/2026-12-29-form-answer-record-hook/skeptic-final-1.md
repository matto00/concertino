## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed HEAD `a3523d14a958dab9354296766db891e7846bda1e` against base `ca96e61cb2712f535452b5f33be8de5ba5c6bcb3`
(resolve-review-base.sh, rc 0). No UI is involved.

### What I verified (with evidence)

- Full suite, run once (`node --test --test-concurrency=2` plus the shell chain, `nice -n 19`, temp HOME and
  `CLAUDE_CONFIG_DIR`): exit 0; node `tests 5005 / pass 5005 / fail 0 / skipped 0`.
- `claude plugin validate` on a `git archive` copy (temp HOME): passed with warnings; it lists both AskUserQuestion
  hooks beside `modules`. The copy has no `node_modules` and the hook ran from it (the package has no dependencies).
- Acceptance criteria:
  1. `ask` registers and prints the input; an omitted option is refused (`lib/ask/register.js`, `omitted` check;
     `test/ask.test.js`). Printed input inspected from a temp project.
  2. A gate-passing option shows `lib/ask/policy.json`'s text; `--means` is refused; the hook's `openRaise` also rejects
     a registration with another description. These are the only two gate tokens in `gate-verdicts.cjs`.
  3. Hook probe: option or free text, raw answer, notes, `head_sha`, `form_session`, `tool_use_id` recorded, one
     `escalation.answered` with `answer_source=form-hook`; the record file is verbatim for a string with newlines, quotes
     and control characters; a 9000-byte answer leaves the text out of the event, which stays valid JSON.
  4. Two tickets in one form, free text, afk timeout, no answers: covered by `test/ask-record.test.js` (in the 5005).
     A dismissed form fires no PostToolUse (CON-327 findings).
  5. Doctor fail and warn: `lib/cli/ask-doctor.js` and `test/ask-doctor.test.js` (in the 5005).
- Must not: no current answer path is removed. Readers that close or clear on `escalation.answered` skip `form-hook`
  (`gate-verdicts.cjs`, `reducer.js`, `escalations.js`, `metrics.js`, `emit-event.sh` `log_state`); `git grep` found no
  other state-changing reader.
- Mutations on a scratch copy: with the `gate-verdicts.cjs` skip disabled 2 reader tests fail; with the reducer skip
  removed 1 fails; with the plain `events.jsonl` check removed the path test "a link at .../events.jsonl records
  nothing" fails. No process of mine was left behind.
- Security finding (d55504d). Same probe on `4e5b7e1` and on HEAD, temp directories only:

  | Case | 4e5b7e1 | HEAD |
  | --- | --- | --- |
  | Model-named checkout holding only a registration | wrote | nothing |
  | Run folder is a link | wrote outside | nothing |
  | `events.jsonl` is a link | target grew | nothing |

  On HEAD also: a `.git` file pointing at another repo and a relative source are refused; `core.fsmonitor` in the named
  repo did not run. The only path under the named folder that `emit-event.sh` writes for this event kind is the run
  folder's `events.jsonl`, which is checked, and `CONCERTINO_NO_PROJECT_ENV=1` stops it sourcing the folder's env file.
  The fix holds within what the design accepts (same-user forgery, check-then-write race).
- Docs: `docs/form-answers.md` states that a same-user agent can forge a record or prepare a checkout that passes, and
  that a link swapped in after the check can redirect the write. I found no claim of protection the code does not give.
- No local path or email address in the added lines of the diff.

### Verdict: CONFIRM

### Non-blocking notes

- A dangling link planted at the record file name makes the hook say "already recorded" although nothing was recorded
  (`lib/ask/record.js`, the `EEXIST` branch in `recordOne`). Nothing is written through the link. `isPlainFile(file)`
  before answering `repeat` would make the message true.
- Free text typed exactly as an option label cannot be told apart from choosing it; the payload carries only the string.
  The docs could say so.
- The upper-case ticket guard (`lib/ask/common.js`) has no test of its own (also noted by the evaluator).
- Payloads are synthetic. After the plugin update, check one real terminal form and one desktop form.
