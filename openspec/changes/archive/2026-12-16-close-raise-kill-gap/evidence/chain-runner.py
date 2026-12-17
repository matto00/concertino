#!/usr/bin/env python3
"""CON-309 task 3.5: run the `npm test` chain of package.json one `&&` element at a time, each exactly as
package.json has it (sh -c, from the repo root, nice -n 19), one process at a time, recording every exit code."""
import json, os, subprocess, sys, tempfile, time

root = sys.argv[1]
out = sys.argv[2]
env = dict(os.environ)
env.setdefault('TMPDIR', tempfile.mkdtemp())   # must not be inside a git checkout
parts = json.load(open(os.path.join(root, 'package.json')))['scripts']['test'].split(' && ')
summary = open(out, 'w')
bad = 0
t0 = time.time()
for i, cmd in enumerate(parts, 1):
    t = time.time()
    r = subprocess.run(['nice', '-n', '19', 'sh', '-c', cmd], cwd=root, env=env, capture_output=True, text=True)
    tail = [l for l in (r.stdout + r.stderr).splitlines() if l.strip()][-2:]
    line = '[%02d/%d] exit %d  %5.1fs  %s' % (i, len(parts), r.returncode, time.time() - t, cmd[:110])
    summary.write(line + '\n')
    for l in tail: summary.write('        | ' + l[:160] + '\n')
    if r.returncode != 0:
        bad += 1
        summary.write('        FAILED; full output follows\n' + (r.stdout + r.stderr)[-6000:] + '\n')
    summary.flush()
summary.write('TOTAL: %d parts, %d failed, %.0fs\n' % (len(parts), bad, time.time() - t0))
summary.write('DONE\n')
summary.close()
