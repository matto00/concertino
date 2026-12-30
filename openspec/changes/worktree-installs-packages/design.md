## Context

`setup-worktree.sh` already loops over `CONCERTINO_LINK_MODULES` (`worktree.linkModules`): skip if the folder exists, else `cp -al` from the main checkout when the two lock files are byte-equal, else `npm ci`, and every failure is a `note:` (CON-323 made it fatal for stacks only, through `CONCERTINO_STRICT_MODULES`). The project that hit the bug names two subfolders and not its root, so lanes used the main checkout's root packages.

## Goals / Non-Goals

**Goals:** the four acceptance criteria, using the existing setting.

**Non-Goals:** installing for pnpm, yarn or bun (their folders behave as today); auto-installing unnamed folders; guarding scratch folders outside `.concertino/scratch/`; changing role files or `render.js`; changing how `worktree.hooks` run.

## Decisions

1. **Reuse `worktree.linkModules`; no new setting.** It is "the places the project names". A second setting would need merging rules and would collide with the config files two open PRs are changing.

2. **Per named folder `M` (parent `P`), in the worktree.** An **npm folder** is one whose `P` has a `package.json` and a `package-lock.json` or `npm-shrinkwrap.json`. The steps, in order:
   - Not an npm folder: nothing is copied or installed, with a note, as today. Decision 2a says when a missing lock file is nevertheless a failure.
   - An install marker for `M` is pending (decision 4): remove `M` (a symlink is removed, never followed) and populate again.
   - `M` exists: keep it, install nothing. A `node_modules` with no entry but dot entries (a tool's `.cache` or `.vite`) does not exist for this purpose when the lock file requires a package: it is removed and populated. Decisions 2a and 6 use the same test (2a, with no lock file, always).
   - `M` is a `node_modules` and the lock file lists no packages: nothing to install, say so.
   - Otherwise copy with `cp -al` when the lock files are equal **and** (for a `node_modules`) the installed-tree check of decision 3 says match; else `npm ci` in `P`. A folder with another name cannot be checked, so equal lock files are enough for it, as today.
   - A failed `npm ci`, a lock file changed by it, or a `node_modules` still absent afterwards when required packages are listed: remove the partial `M` and exit with `FAIL npm ci failed for <M> ...`, naming the log file and the fix. The marker stays.

2a. **A named `node_modules` with no lock file at all.** After the hooks (which may install it): if `M` is absent, `P/package.json` declares `dependencies` or `devDependencies`, and neither `P` nor any folder above it inside the worktree has a lock file of any package manager (`package-lock.json`, `npm-shrinkwrap.json`, `yarn.lock`, `pnpm-lock.yaml`, `bun.lock`, `bun.lockb`), setup fails: `FAIL <M> is missing: no lock file in <P>. Commit a package-lock.json, or remove <M> from worktree.linkModules`. The project named the place and its packages are missing (criterion 1). A pnpm, yarn or bun project has its own lock file and is unaffected, as is a workspace member whose lock file sits above it.

3. **Check the installed tree before copying** (`lib/installed-tree.cjs`, used by `setup-worktree.sh` and by `stack.sh`'s `refresh_modules`). For every `node_modules/...` entry of the lock file's `packages` (links skipped), the installed `package.json` must have that version; an entry marked `optional` or `devOptional` may be absent; a package in `node_modules/.package-lock.json` that the lock file does not list is a mismatch. A lock file without `packages`, unreadable JSON, or one that lists any package under a `node_modules` outside `P/node_modules` (an npm workspaces tree, which copying `M` alone would leave incomplete) is unverifiable, which means `npm ci` (slower, never wrong). Without this, a main checkout changed by a stray `npm install --no-save`, or not reinstalled after a pull, is copied into every lane. It must report a match on a normally installed tree; the executor verifies this against a real project read-only, because a false mismatch would turn every setup into a full `npm ci`.

4. **A pending marker, not a success marker.** Before populating `M`, setup writes a file in the worktree's git directory and removes it only after success. A killed or failed setup leaves it, so the next run redoes that folder. It has a second reader: `assert-phase.sh setup` fails while any marker is pending, naming the folder and the fix (run `setup-worktree.sh` again). This matters on a re-run, where an earlier `run.start` is still in the log and the gate scripts would otherwise accept the worktree. A success marker would force a reinstall of every worktree made before this change and of every folder an agent installed by hand.

   **Stale markers.** The marker records its `M`. Before the loop, on every run (also when `linkModules` is empty), setup goes through all pending markers of the worktree. A marker whose `M` is no longer named, or is no longer an npm folder on this branch, can never be redone: setup removes that partial `M` (only inside the worktree; a symlink is removed, never followed), removes the marker and says so. Every marker that survives a successful setup run has therefore been cleared by an install, so `assert-phase.sh setup` can fail on any pending marker, and "run `setup-worktree.sh` again" always works, also after the folder was removed from `linkModules`.

   `setup-worktree.sh` and `stack.sh` choose the lock file the same way (`package-lock.json` or `npm-shrinkwrap.json`, shrinkwrap first as npm does), in one shared place. A failure message for a folder that also has another package manager's lock file says to remove it from `linkModules` or delete the leftover npm lock file.

5. **`CONCERTINO_STRICT_MODULES` goes away**: strict is now the only behaviour for a named npm folder. `stack.sh` stops setting it.

6. **Unnamed folders warn, never fail.** After the hooks (which may install), for every tracked `package-lock.json` or `npm-shrinkwrap.json` outside `node_modules` whose lock lists packages and whose folder has no `node_modules` in the worktree and is not named: print one line starting `WARNING` with the folder, what happens (the main checkout's packages are used) and the fix (add `<folder>/node_modules` to `worktree.linkModules`, run `concertino sync`). Failing would break existing projects on their next setup; installing unasked would run package scripts nobody opted into.

7. **Package scripts.** `npm ci` runs the install scripts of the lock file's packages and of the project itself, as a developer's own install does. It runs with `GIT_*` variables unset, like the hooks, so a `prepare` script cannot write into another repository; `stack.sh`'s `refresh_modules` does the same. Output goes to a log file under the repository's common git directory, which is never committed and survives `stack.sh build` removing a failed worktree; setup prints its path on failure and does not echo its contents.

8. **Guard file.** When the main checkout has a `package.json` or a `node_modules` at its root (the only case npm can walk up into it), setup writes `.concertino/scratch/package.json` there unless anything already exists at that path. Its content is valid JSON with `"private": true`, a name, and a `description` saying that it stops `npm install` in scratch folders from changing the main checkout. It repeats the root `package.json`'s `"type"` when there is one, so scripts under scratch are read as before. It must be ignored by git: if the repository does not ignore it, setup also writes `.concertino/scratch/.gitignore` (only if none exists) covering both files, checks again, and if it is still not ignored removes what it wrote and says so. A guard failure is a note, never a setup failure. It is written after the follow-up dispatch check, so a refused ticket still writes nothing.

9. **Time.** Each populated folder prints `note: installed <M> (<copied|npm ci>) in <n>s`. The docs record measured times for a real-size tree (check, copy, and `npm ci` only if it can be run from the local cache without network in a temporary folder with its own `package.json`; otherwise say it was not measured).

## Risks / Trade-offs

- [The check rejects a healthy tree] → verified on a real project; the fallback is only slower.
- [A version check does not catch edited file contents] → accepted; same as `npm` itself.
- [A named folder that fails to install today starts failing setup] → intended by criterion 1; the message names the folder, the log, and that removing it from `linkModules` restores borrowing.
- [`cp -al` shares file contents with the main checkout] → unchanged behaviour.
- [A project whose fixtures carry lock files gets warnings] → a note only.

## Migration Plan

Takes effect at the next `concertino sync`. A project that named nothing sees at most warnings and the guard file. Rollback is a sync of the previous version; the guard file and markers are harmless.
