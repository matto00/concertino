'use strict';

// Why `next` and a recorded run disagreed, by kind. The replay puts each kind
// under the first entry that matches it; one that matches none is reported as
// unexplained, so every entry names where the run stood or why next spoke, not
// only what each side did. `said` and `did` are what next and the run did,
// `context` where the run stood, `why` next's reason.
//
// `shown: true` marks an entry whose claim rests on events the log holds. Every
// other category is a judgement the log cannot confirm.

const CATEGORIES = { next: 'bug in next', run: 'bug in that run', rule: 'unwritten rule' };

const EXPLAINED = [
  { said: /^planning$/, why: /design gate is not passed/, category: 'run', shown: true,
    text: 'Building started, or went on, with no passed design gate on record: the gate was skipped, or cleared by an answer worded unlike the options used today. next answers with a setup or planning step there.' },
  { said: /^wait for answer$/, why: /escalation is open/, category: 'run', shown: true,
    text: 'The run went on while a question it had raised had no recorded answer: it worked past the question, or took an answer in chat and did not record it.' },
  { said: /^raise$/, context: /^after an answer \(other\)/, why: /review refused/, category: 'rule',
    text: 'The owner answered with an option that has no fixed name (before CON-340), so it cannot be read as a grant. next asks again with today\'s names.' },
  { said: /^raise$/, context: /^after an answer \(extend-/, why: /review refused/, category: 'run',
    text: 'A round was granted by name, and the refusals on record still reach the limit with it: the run had gone past its limit before it asked.' },
  { said: /^raise$/, context: /^after (evaluator FAIL|skeptic final REFUTE)/, category: 'run',
    text: 'The review rounds were used up and the run went on without asking. Old logs record no limits, so a project with higher limits than the default reads the same.' },
  { said: /^executor$/, did: /^raise$/, context: /^after (evaluator FAIL|skeptic final REFUTE)/, category: 'rule',
    text: 'After a refusal the orchestrator put a question to the owner (scope, a contradiction, an extra round asked for early). That is judgement: next would send the refusal to the executor.' },
  { said: /^executor$/, did: /^(evaluator|skeptic\/final|delivery)$/, why: /refused|refusal|question was answered/, category: 'run',
    text: 'A review, or delivery, went on after a refusal or an executor\'s question with no executor run on record: the code was changed by something the log does not show as an executor.' },
  { said: /^executor$/, did: /^evaluator$/, why: /plan was reviewed again/, category: 'next',
    text: 'The plan was reviewed again and the run went on to a review without an executor. next assumes a plan confirmed again adds work, which is not always so: a second look at an unchanged plan needs none.' },
  { said: /^executor$/, did: /^(evaluator|skeptic\/final|delivery)$/, why: /asked about the executor's work/, category: 'next',
    text: 'A question put after an executor came back was answered and the run did not send the executor. next sends every such answer to the executor, though some answers need no work.' },
  { why: /has no report/, category: 'run', shown: true,
    text: 'The latest verdict names no report, so it is no verdict, and the run went on as if it were one.' },
  { why: /returned without a verdict/, category: 'run', shown: true,
    text: 'A reviewer came back with no verdict on record and the run went on without one.' },
  { said: /^evaluator$/, did: /^executor$/, why: /question was answered/, category: 'rule',
    text: 'After answering a reviewer\'s question the orchestrator sent the executor instead: whether an answer needs a code change is judgement no rule states.' },
  { said: /^evaluator$/, did: /^(skeptic\/final|delivery)$/, why: /executor returned|code changed|do not cover|not reviewed by the evaluator/, category: 'run',
    text: 'Code changed after the evaluator\'s last pass and the run went to the final review or to delivery without it (the order rule since December).' },
  { said: /^evaluator$/, did: /^executor$/, context: /^after a executor with no verdict/, category: 'run',
    text: 'An executor was run again with nothing on record since the last one: taken to have come back unfinished or been lost. The old log records no return result and no commit, so this cannot be confirmed.' },
  { said: /^evaluator$/, did: /^executor$/, context: /^after (pr|an answer|skeptic (final|design) CONFIRM)/, category: 'rule',
    text: 'The executor was run again before the evaluator had seen its last change, after an answer, a confirmation or a pull request. The log does not say what it was sent to do.' },
  { said: /^evaluator$/, did: /^raise$/, context: /^after (a executor|pr|skeptic final CONFIRM|an answer|auditor)/, category: 'rule',
    text: 'The orchestrator asked the owner something before the review (a blocked command, a scope or environment question). The log does not record that the executor came back blocked.' },
  { said: /^skeptic\/final$/, did: /^executor$/, why: /evaluator passed/, category: 'next',
    text: 'A gap in next: after an evaluator pass the executor was sent back first, to apply the review\'s notes or meet a failed check. next applies a `Fix before merge` list only after the final confirmation, and has no step for a failed check.' },
  { said: /^skeptic\/final$/, did: /^(evaluator|delivery|raise)$/, why: /evaluator passed/, category: 'rule',
    text: 'After an evaluator pass the run did something else first (a second look, a base update, a question). Old logs record no commits, so why cannot be told.' },
  { said: /^delivery$/, did: /^executor$/, why: /both reviews/, category: 'next',
    text: 'A gap in next: both reviews had passed and the executor was run again (notes on a confirmation, a failed check, a newer base). next has a step for a recorded `Fix before merge` list, which these logs lack, and none for the rest.' },
  { said: /^delivery$/, did: /^(evaluator|skeptic\/final)$/, why: /both reviews/, category: 'rule',
    text: 'Both reviews had passed and a review was run again, most likely after a commit no executor made (a base merge). Old logs record no commits.' },
  { said: /^delivery$/, did: /^raise$/, why: /both reviews/, category: 'rule',
    text: 'A delivery question with a review gate\'s options, raised after both reviews had passed.' },
];

const test = (re, value) => !re || re.test(value);

function explain(row) {
  return EXPLAINED.findIndex((e) => test(e.said, row.said) && test(e.did, row.did)
    && test(e.context, row.context) && test(e.why, row.why));
}

module.exports = { CATEGORIES, EXPLAINED, explain };
