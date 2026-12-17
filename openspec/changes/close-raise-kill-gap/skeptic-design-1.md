## Skeptic Report — design gate (round 1, skeptic-design-1.md)

Reviewed at baddb9ab32b0afe0eb95797d64d6652e6d9fe24f plus the uncommitted change dir. bash 5.3.20.

### What I verified (with evidence)

I read the artifacts and the real `core/scripts/emit-event.sh`, then built a throwaway prototype of Decisions 1 to 3 in the gitignored scratch directory (removed afterwards) and drove it with a BASH_ENV/DEBUG sweep.

- **Root cause.** Raise at 1251, node processes at 1258-1259, trap at 1317; `trap - TERM INT` at 1081 and 1120 before the answered write. All as the design says.
- **The DEBUG sweep works.** BASH_ENV, `functrace`, `$BASH_SUBSHELL` = 0 and `$LINENO` fire once at a chosen line, for TERM and INT, and the trap then runs the handler. About 57 to 75 points per case.
- **Phase logic works.** Results as raised/timeout/answered, always valid JSON:
  - plain, oversized and leftover-answer cases: 0/0/0 before the append, 1/1/0 from the append on
  - stored answer: 1/0/1 with exit 0 and the answer printed at every point in and around `try_resolve_from`; 1/1/0 earlier
  - leftover answer: never recorded
  - INT followed directly by a second INT: never more than one timeout
- **Nested handler.** The second signal runs the handler inside the handler, and the inner one finishes and exits, as claimed. The handler also runs correctly inside nested functions with locals, called from an `if`.
- **The append.** A signal sent just before the `printf` in `writing` gives the raise and its timeout, as disclosed.
- **`openspec validate close-raise-kill-gap --type change`**: valid.
- **False: "later signals are ignored, also by the child processes, which inherit that" (Decision 2 step 1).** Node does not keep an inherited ignore. Under `trap '' TERM INT`, a node child that gets TERM still dies.
  - Reproduced on the prototype, 3 of 3 runs: `escalation.answered` with the question's id is in the log; TERM to the waiter; a second TERM to its process group while the step 2 log check (node) runs. Log afterwards: `raised answered timeout`. Control without the second signal: `raised answered`.
  - The dead check returns empty output, which reads as "no closing event". That breaks acceptance criterion 3 and the spec's "Further signals SHALL NOT add an event".
  - `try_resolve` in step 3 has the same weakness: its node dies, the stored answer reads as absent, and a timeout is written.
  - The planned two-signals test would not see this if it signals only the script's own pid.

### Verdict: REFUTE

The shape of the fix is right. One premise is false and leads to an event the ticket forbids. The correction is a few lines.

### Change Requests

1. **design.md Decision 2 (steps 1 to 3), and tasks 2.2, 3.1 and 3.2.** Remove the claim that children ignore the signals, and make the closing path safe when a child dies.
   - The log check must distinguish "checked, none found" from "the check did not finish". Either use a tool that keeps the inherited ignore (shell or `grep` on the log; the raise and answer lines are flat JSON written by this script), or have node print an explicit word for both results and repeat a bounded number of times when neither word arrives. Say what is written if it still fails.
   - The same must hold for the `try_resolve` call in step 3: a killed node must not read as "no answer stored".
   - Add a test: an answer is in the log (and one case with an answer only stored), the first signal starts the handler, and a second signal goes to the **process group** while a child of the handler is held. Expect no timeout. It must fail with a check that treats empty output as "none found".

### Non-blocking notes

- Decision 3 has the same cause on a smaller scale. With `trap ''`, a group signal while the `sub_questions` answers are printed kills that node: exit 0 and empty stdout (reproduced on the isolated pipeline). The event is correct in the log. Print without node, or exit non-zero when the print fails.
- The sweep must signal only lines reached in the same mode. Lines first reached through the deadline are never reached when the test waits, and the call then runs on until killed. Record and replay with the same settings, and have the suite check that the signal was really sent at each point.
- Sweep cost: 57 points took about 200 s here, part of it the wasted waits above. Keep the full sweep to one signal and a few cases, or `npm test` grows by many minutes.
- The node wrapper, if it is a bash script, also inherits BASH_ENV. The `$0` guard must exclude it.
- INT cannot be trapped when it is already ignored at start, as for background jobs without job control. Start the script with `set -m`, as the waiter suite does.
- Step 2 for a raise without an id: say which raise is "this raise" while `OWN_RAISE_N` is unset. "The latest raise without an id" is enough.
- Step 2 matches by id only. An answered event without an id, for a question that has one, would still be followed by a timeout. The roles now record through `concertino answer`, so this is an edge case; one sentence in the design is enough.
- At the deadline, step 2 exits 1 without printing when `concertino answer` logged the answer in the last second. No event is wrong. State it in the design.
- Spec wording: "or `escalation.answered` when an answer to it was already stored" does not hold before polling starts (Decision 2 step 3). Limit it to a call that has begun to poll.
