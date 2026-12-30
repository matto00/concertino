## Context

`core/scripts/squash-branch.sh` turns backtick spans of the staged declaration into `DECLARED_LIST`. A span is added only when it matches `*/*` or `*.[A-Za-z0-9]*` (after the `:<line>` suffix is stripped); everything else falls into the `*)` arm, which adds nothing. A comment above that loop says a bare top-level name still matches directly; the code does not do that.

## Decisions

### D1: an extensionless name counts only as the whole path of a staged file

In the `*)` arm (no slash, no dotted extension), for an ELIGIBLE span, add the raw or the line-stripped form to the declared list only if it equals, as a whole line, an entry of `STAGED_FILES`. Because the span has no slash, this can only match a root file. Nothing else is added: no directory inheritance from an earlier path, and no change to `CURRENT_DIR`. The match is `grep -Fx` on a here-string (no pipe, so `pipefail` cannot turn a match into a miss), never for an empty string.

Alternative rejected: treating any extensionless span as a literal. It would change nothing for the verdict on unstaged names, but it would inflate the declared count and so turn a flags-only declaration into a "parsed" one.

### D2: position rules are the ones names with an extension already follow

A span counts when it is on a scanned line (a bullet that opens with a backtick, or a line that starts with a backtick and is chained by a trailing comma) and is eligible:

- the first span of the bullet: always;
- the first span of a continuation line: only if the text before and after it is nothing but space, commas, slashes and "and";
- any other span: only if the text before it (back to the previous span) is nothing but those.

So a name mentioned in a reason ("`a.js` - rebuilt the `Makefile`") does not count. A name that follows another span with only ",", "/" or "and" between them does count, even inside a reason ("... `x` and `LICENSE`"). That is today's behaviour for bare names with an extension and is kept, not widened or narrowed; D1 limits it to files that really changed.

The span must be the whole name: `rm Makefile`, `./Makefile` or `Makefile ` do not equal `Makefile`.

### D3: renames and deletions

The check is against the same `STAGED_FILES` list as every other name (`git diff --cached --name-only <merge-base>`). A deletion lists the deleted path, so it must be declared. A rename detected by git lists the new name only, so the new name must be declared; the old name stays unchecked, as today (CON-352).

### D4: a refusal says why

Text only; none of it changes what is accepted. Both refusal paths (unexpected files; no usable declaration) give the reasons.

- An unexpected `dir/Name` whose extensionless basename appears as a bare span: a name without slash and extension counts only as the whole path of a changed file and takes no directory, so write `dir/Name` in full. For such spans the diagnostic's prospective path is the span itself, never `CURRENT_DIR/span`.
- An unexpected extensionless root file that appears only inside a longer span: the name must stand alone in its backticks.
- The existing position reasons (prose line, dirty connector) also apply to extensionless names.
- Spans in the declaration that hold a brace form (`{a,b}`, `{1..3}`) or a glob (`*`, `?`, `[...]`, in a span that looks like a path) and are not themselves a staged file are listed once: braces and globs are not expanded, write each path in full.

The "no usable declaration" path gains one reason line per unexpected file. Its verdict and `--allow-empty-declaration` behaviour are unchanged.

## Risks

- A declaration that used to be "no usable declaration" (only an extensionless name) is now parsed, so under `--allow-empty-declaration` other undeclared files are now refused. That is stricter.
- `core/scripts` is copied to `scripts/concertino/`; the copy is re-rendered with `concertino sync` into the worktree only, or `rendered-scripts-drift` fails.
