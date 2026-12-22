// concertino:sync v0.1.5 — do not edit by hand. Source: core/scripts/lib/repo-selectors.cjs (the next sync overwrites local edits)
'use strict';
// CON-295: the environment for a child `git` or `gh` that must work on the checkout
// it is run from. Every GIT_* variable is dropped (git exports them into hooks, and an
// inherited GIT_DIR beats the directory), and so are GH_REPO and GH_HOST, which point gh
// at another repository or host. A prefix strip, not a list, as git-child-env.sh does.

function withoutRepoSelectors(env) {
  const out = {};
  for (const k of Object.keys(env || {})) {
    if (k.startsWith('GIT_') || k === 'GH_REPO' || k === 'GH_HOST') continue;
    out[k] = env[k];
  }
  return out;
}

module.exports = { withoutRepoSelectors };
