# CON-367: A suggestion's text can never run as a command during follow-up triage

## Description

Text from a suggested follow-up reaches the triage script as plain text, whatever characters it holds.

**Why:** The orchestrator's instructions have it write the suggestion into a shell command in double quotes. A backtick or `$(...)` in the text would run as a command on the owner's machine. Suggestions come from reviewers, who may quote a ticket, a page or code written by someone else. `read from code` at 415cda0, never seen in a run.

**Done when**

* A description or file list with backticks, `$(...)`, quotes and newlines reaches `triage-followup.sh` unchanged, and nothing in it runs. (fails today)
* The same holds for every other place in the role instructions where text from a reviewer, a ticket or a page goes into a shell command; the plan lists the places checked.
* A test fails when such a place is added with the text inside double quotes.

**Must not**

* Drop or alter characters of the suggestion the owner sees.

**Decide:** none
**Surfaces:** untrusted input

## Agent notes (as of 415cda0, may be stale; not binding)

`core/roles/orchestrator.md`, "Run the triage script": `description="<one-line description>"` and `files="<...>"`. The escalation steps pass `question="..."` and `context="$CONTEXT"`; the second is a variable and safe, the first is text the agent writes. CON-332 fixed the same kind of fault in the GitHub filing text, CON-353 is a small relative. Writing the text to a file with the Write tool and passing the file's path is one way.
