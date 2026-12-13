import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  classifySentence,
  countByKind,
  decisionsForIssue,
  extractCommentDecisions,
  resolutionDecision,
  splitSentences,
  trimQuote,
} from '../src/core/decisions.mjs';

describe('splitSentences', () => {
  it('splits on sentence endings', () => {
    assert.deepEqual(splitSentences('One. Two! Three?'), ['One.', 'Two!', 'Three?']);
  });

  it('splits on newlines', () => {
    assert.equal(splitSentences('first line\nsecond line').length, 2);
  });

  it('returns an empty array for blank text', () => {
    assert.deepEqual(splitSentences('   '), []);
  });
});

describe('trimQuote', () => {
  it('keeps short quotes intact', () => {
    assert.equal(trimQuote('short quote'), 'short quote');
  });

  it('adds an ellipsis when trimming', () => {
    const quote = trimQuote('a '.repeat(200), 40);
    assert.ok(quote.endsWith('…'));
    assert.ok(quote.length <= 41);
  });

  it('collapses newlines', () => {
    assert.equal(trimQuote('a\n\nb'), 'a b');
  });
});

describe('classifySentence', () => {
  it('detects an explicit decision', () => {
    const hit = classifySentence('We decided to keep the retry in the worker.');
    assert.equal(hit.kind, 'decision');
  });

  it('detects a decision phrased as "let\u2019s go with"', () => {
    assert.equal(classifySentence("Let's go with exponential backoff.").kind, 'decision');
  });

  it('detects a reversal', () => {
    assert.equal(classifySentence('We reverted the flag after the incident.').kind, 'reversal');
  });

  it('detects a decline', () => {
    assert.equal(classifySentence("Won't fix: the provider owns that timeout.").kind, 'declined');
  });

  it('detects a constraint', () => {
    assert.equal(classifySentence('The endpoint must reject duplicate keys.').kind, 'constraint');
  });

  it('detects korean decisions', () => {
    assert.equal(classifySentence('재시도는 워커에서 처리하기로 했습니다.').kind, 'decision');
  });

  it('detects korean declines', () => {
    assert.equal(classifySentence('이번 분기에는 지원하지 않기로 했습니다.').kind, 'declined');
  });

  it('ignores questions', () => {
    assert.equal(classifySentence('Should we decide now?'), null);
  });

  it('ignores neutral sentences', () => {
    assert.equal(classifySentence('Deployed to staging at 14:00.'), null);
  });
});

describe('extractCommentDecisions', () => {
  const comments = [
    {
      author: 'Mina Park',
      created: '2026-08-05T10:00:00.000Z',
      body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'We decided to store the idempotency key per attempt.' }] }] },
    },
    {
      author: 'Diego Ruiz',
      created: '2026-08-06T10:00:00.000Z',
      body: 'Later we reverted the 24h TTL to 96h.',
    },
    {
      author: 'Sam Ito',
      created: '2026-08-07T10:00:00.000Z',
      body: 'Looks good to me.',
    },
  ];

  it('extracts decisions from ADF and plain bodies', () => {
    const decisions = extractCommentDecisions({ issueKey: 'NRTH-1', comments });
    assert.equal(decisions.length, 2);
  });

  it('tags each decision with its issue and author', () => {
    const decisions = extractCommentDecisions({ issueKey: 'NRTH-1', comments });
    assert.ok(decisions.every((decision) => decision.issueKey === 'NRTH-1'));
    assert.ok(decisions.some((decision) => decision.author === 'Mina Park'));
  });

  it('orders reversals before plain decisions', () => {
    const decisions = extractCommentDecisions({ issueKey: 'NRTH-1', comments });
    assert.equal(decisions[0].kind, 'reversal');
  });

  it('respects the limit', () => {
    const many = Array.from({ length: 12 }, (_, index) => ({
      author: 'A',
      created: `2026-08-0${(index % 9) + 1}T10:00:00.000Z`,
      body: 'We decided to ship it.',
    }));
    assert.equal(extractCommentDecisions({ issueKey: 'X-1', comments: many }, { limit: 3 }).length, 3);
  });

  it('skips pasted logs longer than 600 characters', () => {
    const long = `We decided ${'x'.repeat(700)}`;
    const decisions = extractCommentDecisions({
      issueKey: 'X-2',
      comments: [{ author: 'A', created: '2026-08-01T00:00:00.000Z', body: long }],
    });
    assert.equal(decisions.length, 0);
  });
});

describe('resolutionDecision', () => {
  it('treats a Won\u2019t Do resolution as a decline', () => {
    const decision = resolutionDecision({ key: 'X-1', summary: 'Raise timeout', resolution: "Won't Do" });
    assert.equal(decision.kind, 'declined');
  });

  it('treats Fixed as a decision', () => {
    assert.equal(resolutionDecision({ key: 'X-1', summary: 'Fix', resolution: 'Fixed' }).kind, 'decision');
  });

  it('treats Duplicate as a decline', () => {
    assert.equal(resolutionDecision({ key: 'X-1', summary: 'Dup', resolution: 'Duplicate' }).kind, 'declined');
  });

  it('returns null when there is no resolution', () => {
    assert.equal(resolutionDecision({ key: 'X-1', summary: 'Open issue' }), null);
  });

  it('quotes the summary rather than the canned resolution text', () => {
    const decision = resolutionDecision({
      key: 'X-1',
      summary: 'Raise timeout',
      resolution: "Won't Do",
      resolutionDescription: 'Work is done',
    });
    assert.match(decision.quote, /Raise timeout/);
    assert.ok(!decision.quote.includes('Work is done'));
  });

  it('includes the resolution name', () => {
    const decision = resolutionDecision({ key: 'X-1', summary: 'Settlement export', resolution: 'Done' });
    assert.match(decision.quote, /Settlement export/);
  });
});

describe('decisionsForIssue', () => {
  it('drops the synthetic resolution line when a person wrote a decision', () => {
    const decisions = decisionsForIssue({
      issue: { key: 'X-1', summary: 'Retry storm', resolution: 'Fixed' },
      comments: [{ author: 'A', created: '2026-08-01T00:00:00.000Z', body: 'We decided to add jitter.' }],
    });
    assert.equal(decisions.length, 1);
    assert.equal(decisions[0].source, 'comment');
  });

  it('uses the resolution when there is nothing in the comments', () => {
    const decisions = decisionsForIssue({ issue: { key: 'X-1', summary: 'Retry storm', resolution: 'Fixed' } });
    assert.equal(decisions.length, 1);
    assert.equal(decisions[0].source, 'resolution');
  });

  it('deduplicates identical quotes', () => {
    const comment = { author: 'A', created: '2026-08-01T00:00:00.000Z', body: 'We decided to add jitter.' };
    const decisions = decisionsForIssue({ issue: { key: 'X-1' }, comments: [comment, comment] });
    assert.equal(decisions.length, 1);
  });

  it('returns an empty list without an issue', () => {
    assert.deepEqual(decisionsForIssue({ issue: null }), []);
  });
});

describe('countByKind', () => {
  it('counts each kind and includes zeroes', () => {
    const counts = countByKind([{ kind: 'decision' }, { kind: 'decision' }, { kind: 'declined' }]);
    assert.equal(counts.decision, 2);
    assert.equal(counts.declined, 1);
    assert.equal(counts.reversal, 0);
  });
});
