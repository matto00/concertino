## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- Cwd guard: `assert-cwd.sh` printed `READY ... branch=bug/report-numbers-count-evidence-store/CON-256`.
- `prior-reports.sh ... skeptic-design` printed `READY count=0`.
- HEAD is `b49638d4348674437d8c01500d0deaf8849be710`; only the change dir is untracked, so no source has changed yet.
- Read ticket.md, proposal.md, design.md, tasks.md, the spec delta, and the current spec `openspec/specs/gate-report-numbering/spec.md`. The delta restates the whole modified requirement and keeps its scenarios.
- Linear CON-256, CON-270, CON-259, CON-240, CON-251: the acceptance criteria in ticket.md match them. The folding-in of CON-270/CON-259 is not in CON-256's Linear description; it is taken from ticket.md.
- Read `next-report-number.sh`, `persist-evidence.sh`, `lib/git-child-env.sh`, the existing test, and the stack caller (`stack-world.sh`, `stack.test.sh` R2.6). The persisted layout is as design.md states. The stack review dir `.concertino/runs/<STACK>/review` persists to `evidence/.concertino/runs/<STACK>/review/...`, so the suffix match covers it.
- Evidence store of the main checkout: the `evaluation-*`/`skeptic-*` files found sit under `openspec/changes/<name>/` or `.../changes/archive/<date>-<name>/`. 1777 files, 927 folders, none unreadable. Listing that many names in bash is feasible.
- `bin/concertino sync` accepts `--config` and `--out` (usage header), and `scripts/concertino/lib/git-child-env.sh` is already a tracked rendered file.
- AC coverage: evidence N=3 gives 4 (task 1.2, test 2.1); persisted and removed report 1 gives 2 (2.1, `--no-clobber` unchanged by non-goal); archived folder in tree and store (1.1, 1.2, 2.1). Arguments and output are unchanged, so no role edit is needed.

### Stated selection criterion
"never offer a number that a report of this change already used; keep the arguments and output, so installed role files keep working." (design.md, Goals)

### Verdict: CONFIRM

No placeholders, contradictions, or uncovered acceptance criteria that block implementation.

### Non-blocking notes
1. design.md decision 3 lists the unreadable cases from `runs` downward. If `.concertino` itself exists but cannot be searched, a plain `-e`/`-d` test on `.concertino/runs` is false and reads as "no store", a silent fallback the owner constraint forbids. Check `.concertino` too.
2. A report lying flat in `runs/<T>/evidence/` (or below the change folder) is not counted, because its folder does not end in the change's relative path. I saw no such report in this repo's store. "In doubt count it" could justify counting it; if it stays excluded, say so in the script header.
3. Task 2.1 tests an unreadable evidence folder only. The spec also requires failure for an unreadable run folder, nested folder and archive folder; a case for the archive folder would cover the separate code path.
4. The existing "unexpected pre-existing target" case stubs `basename`. A rewrite that stops calling `basename` in the scan makes that case fail for a reason unrelated to the behaviour.
5. CON-270 also lists "re-rendered into helio by concertino sync". That is a post-merge step in another project and not in ticket.md's criteria; mention it at delivery.
