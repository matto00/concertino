'use strict';

// CON-221: a run's two execution counters in words: evaluator FAIL verdicts
// (what EXECUTION_CYCLES bounds) and executor spawns/resumes (bounded by
// nothing). `compact` is the form for narrow rows. '' when neither is known;
// the caller then shows a pre-CON-221 `cycle` as it always did, which is not a
// budget figure.
function counters(evalCycles, executorRuns, compact) {
  const parts = [];
  if (evalCycles != null) parts.push((compact ? 'f' : 'eval fails ') + evalCycles);
  if (executorRuns != null) parts.push((compact ? 'r' : 'exec runs ') + executorRuns);
  return parts.join(compact ? ' ' : ' · ');
}

module.exports = { counters };
