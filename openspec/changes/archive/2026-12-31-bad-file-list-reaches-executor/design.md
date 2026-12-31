## Context

The guard already has a change-nothing mode (`DRY_RUN=1`) that returns the verdict the real run would. Today every refusal is exit `1`.

Decisions 3 to 5 are newer than the design review. An earlier version of this change used a helper that read other spellings of a list to decide who should fix it. Each evaluation round found further spellings it got wrong, and the owner decided to remove it and use the rule below.

## Decisions

### 1. One parser, one script

The pre-review check is the squash script itself:

```
DRY_RUN=1 scripts/concertino/squash-branch.sh <worktree> <remote> <branch> check <change-dir>
```

No second reading of the accepted form exists, so check and squash cannot disagree. Which paths are accepted is unchanged. `concertino next` can call the same line later.

### 2. Exit codes

| exit | first word of the `FAIL` line | meaning |
| --- | --- | --- |
| 0 | | the squash would accept the list |
| 3 | `FAIL LIST-FORMAT` | the refused list is not written in the documented form, or is badly handed over |
| 4 | `FAIL LIST-UNDECLARED` | a file is not declared, or changed after the last review |
| 1 | `FAIL` (as today) | anything else: merge-base, missing worktree, commit hook |

`3` also covers the two existing hand-over refusals (list on disk but not staged; index and worktree differ): the executor stages it, and the next run judges the contents.

### 3. Which of 3 and 4

The documented form is one line per changed file:

```
- `full/path/of/a/changed/file` — rationale
```

A line is in that form when it starts with `- ` and one backtick span that is exactly the path of a staged file, followed by the end of the line or by ` — ` and a rationale. Blank lines are ignored. Every other line is not: a heading, a sentence, a wrapped line, another marker, a brace form, a glob, a bare file name, a line annotation.

After the guard has already decided to refuse the list:

- any line is not in the documented form: `3`;
- every line is, or there is no list: `4`.

This is judged on lines only. Nothing tries to work out which file a line meant, and nothing new is accepted or expanded.

### 4. Before the reviews

The check runs **before each evaluator spawn or resume of a ticket's own run, as long as Delivery step 3 (the archive) has never run for this change**. The archive writes `openspec/specs/**` and files under `openspec/changes/archive/`, which no list declares. So the check never runs for a gate that runs again after the archive, in a `fold-in` reopen, in a stack's review, or in a stack fault fix in an archived member.

`3` or `4`: the executor is resumed with the output, **once**. It writes the list in the documented form; a changed file that no line declares it either adds (the reviews that follow see it) or takes out of the branch, and it names each in its return. If the next check still refuses, or on exit `1`, it is a `BLOCKER` for the owner.

### 5. At the squash

The orchestrator runs the same check first, in Delivery step 2, before the committing squash, with `REVIEWED_RUN` (decision 6). "The commit wait" stays as it is.

- `0`: squash through the commit wait, as today.
- `3`: resume the executor once, list only: it rewrites what the list already says in the documented form, and a file the list says nothing about stays out. The orchestrator confirms that `git diff --name-only <old HEAD> HEAD` shows only the list, then runs the check again. Any refusal then, or any other changed file, is a `BLOCKER` for the owner.
- `4` or `1`: `BLOCKER` for the owner, as today.

### 6. A file changed after the last review goes to the owner

However the list is written. The Delivery run of the check passes `REVIEWED_RUN=<TICKET_ID>`. The script reads the reviewed commit from the run's recorded verdicts through `lib/gate-verdicts.cjs`: the final gate's `head_sha` when that gate passed or was cleared, else the evaluator's (a stack member has no final gate). A refused file that differs between that commit and the index gives exit `4`, with a message that says so. No readable reviewed commit is also `4`. The two hand-over refusals come before any file is judged, so with `REVIEWED_RUN` they answer `3` only when every staged file outside the change directory is as the reviewed commit has it; otherwise `4`.

The stale check is not enough for this: it ignores `openspec/` (except specs), and it compares commits, so a file only staged is not seen.

## Risks

- A list with any other line, a heading for example, is answered `3` even when the only real fault is an undeclared file. It costs one return to the executor; the next check stops at the owner.
- At the squash the executor is told not to add a file the list says nothing about. That is an instruction; the guard itself cannot tell. Such a file was part of the reviewed change (decision 6).
