import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildIndex, findRelated, jaccard, matchScore, overlap, recencyFactor, scorePair, similarPairs } from '../src/core/similarity.mjs';

const issue = (overrides) => ({
  key: 'X-1',
  summary: '',
  text: '',
  labels: [],
  components: [],
  parent: null,
  updated: '2026-08-01T00:00:00.000Z',
  resolution: null,
  ...overrides,
});

describe('jaccard', () => {
  it('returns 1 for identical sets', () => {
    assert.equal(jaccard(['a', 'b'], ['b', 'a']), 1);
  });

  it('returns 0 for disjoint sets', () => {
    assert.equal(jaccard(['a'], ['b']), 0);
  });

  it('is case insensitive', () => {
    assert.equal(jaccard(['Payments'], ['payments']), 1);
  });

  it('returns 0 when either side is empty', () => {
    assert.equal(jaccard([], ['a']), 0);
  });
});

describe('overlap', () => {
  it('keeps the first list order', () => {
    assert.deepEqual(overlap(['b', 'a'], ['a', 'b']), ['b', 'a']);
  });
});

describe('recencyFactor', () => {
  const now = Date.parse('2026-09-01T00:00:00.000Z');

  it('scores fresh issues near 1', () => {
    assert.ok(recencyFactor('2026-08-31T00:00:00.000Z', now) > 0.95);
  });

  it('never drops below 0.6', () => {
    assert.ok(recencyFactor('2019-01-01T00:00:00.000Z', now) >= 0.6);
  });

  it('handles missing dates', () => {
    assert.equal(recencyFactor(null, now), 0.6);
  });
});

describe('scorePair', () => {
  const a = issue({ key: 'A', summary: 'Webhook retries deliver duplicate charges', text: 'provider retry duplicate charge idempotency', labels: ['payments'], components: ['Payments API'] });
  const b = issue({ key: 'B', summary: 'Duplicate charge from webhook retry', text: 'retry duplicate charge refund idempotency', labels: ['payments'], components: ['Payments API'] });
  const c = issue({ key: 'C', summary: 'Dashboard colours are wrong', text: 'css colour palette dashboard', labels: ['frontend'], components: ['Dashboard'], parent: 'EPIC-9' });
  const index = buildIndex([a, b, c]);

  it('scores closely related issues above unrelated ones', () => {
    const related = scorePair(a, b, index);
    const unrelated = scorePair(a, c, index);
    assert.ok(related.score > unrelated.score);
  });

  it('explains itself with reasons', () => {
    const { reasons } = scorePair(a, b, index);
    assert.ok(reasons.some((reason) => reason.startsWith('shared terms')));
    assert.ok(reasons.some((reason) => reason.startsWith('same label')));
    assert.ok(reasons.some((reason) => reason.startsWith('same component')));
  });

  it('returns zero for the same key', () => {
    assert.equal(scorePair(a, a, index).score, 0);
  });

  it('labels strength bands', () => {
    assert.equal(scorePair(a, b, index).strength, 'high');
    assert.equal(scorePair(a, c, index).strength, 'none');
  });

  it('detects a shared parent', () => {
    const p = issue({ key: 'P', summary: 'parent', parent: 'EPIC-1' });
    const q = issue({ key: 'Q', summary: 'other', parent: 'EPIC-1' });
    const idx = buildIndex([p, q]);
    assert.ok(scorePair(p, q, idx).reasons.includes('same epic/parent'));
  });

  it('stays inside 0..1', () => {
    for (const other of [b, c]) {
      const { score } = scorePair(a, other, index);
      assert.ok(score >= 0 && score <= 1);
    }
  });
});

describe('matchScore', () => {
  it('stretches the useful band without leaving 0..1', () => {
    assert.equal(matchScore(0), 0);
    assert.ok(matchScore(0.3) > 0.45 && matchScore(0.3) < 0.55);
    assert.ok(matchScore(1) < 1);
  });

  it('is monotonic', () => {
    let previous = -1;
    for (const raw of [0, 0.1, 0.2, 0.3, 0.5, 0.8]) {
      const value = matchScore(raw);
      assert.ok(value > previous);
      previous = value;
    }
  });

  it('guards against junk input', () => {
    assert.equal(matchScore(undefined), 0);
    assert.equal(matchScore(-1), 0);
    assert.ok(matchScore(4) <= 1);
  });
});

describe('findRelated', () => {
  const target = issue({ key: 'T', summary: 'Refund retries create negative balances', text: 'refund retry idempotency negative balance', labels: ['payments'], components: ['Payments API'] });
  const close = issue({ key: 'A', summary: 'Capture retries create duplicate charges', text: 'capture retry idempotency duplicate charge', labels: ['payments'], components: ['Payments API'], resolution: 'Fixed' });
  const openish = issue({ key: 'B', summary: 'Dashboard refund button is misaligned', text: 'button alignment dashboard stylesheet', labels: ['frontend'], components: ['Dashboard'] });
  const far = issue({ key: 'C', summary: 'Settlement export colours', text: 'settlement export styling', labels: ['finance'], components: ['Reporting'] });

  it('ranks the closest issue first', () => {
    const related = findRelated(target, [close, openish, far], { now: Date.parse('2026-09-01T00:00:00.000Z') });
    assert.equal(related[0].issue.key, 'A');
  });

  it('excludes the target itself', () => {
    const related = findRelated(target, [target, close], { now: Date.parse('2026-09-01T00:00:00.000Z') });
    assert.ok(related.every((entry) => entry.issue.key !== 'T'));
  });

  it('respects the limit', () => {
    const related = findRelated(target, [close, openish, far], { limit: 1, now: Date.parse('2026-09-01T00:00:00.000Z') });
    assert.equal(related.length, 1);
  });

  it('drops candidates under the minimum score', () => {
    const related = findRelated(target, [far], { minScore: 0.4, now: Date.parse('2026-09-01T00:00:00.000Z') });
    assert.equal(related.length, 0);
  });

  it('marks decided candidates', () => {
    const related = findRelated(target, [close], { now: Date.parse('2026-09-01T00:00:00.000Z') });
    assert.equal(related[0].decided, true);
  });

  it('lifts decided candidates over identical open ones', () => {
    const twin = { ...close, key: 'D', resolution: null };
    const related = findRelated(target, [close, twin], { now: Date.parse('2026-09-01T00:00:00.000Z') });
    assert.equal(related[0].issue.key, 'A');
  });
});

describe('similarPairs', () => {
  it('returns pairs above the threshold', () => {
    const a = issue({ key: 'A', summary: 'duplicate charge retry', text: 'duplicate charge retry idempotency' });
    const b = issue({ key: 'B', summary: 'duplicate charge retry', text: 'duplicate charge retry idempotency' });
    const c = issue({ key: 'C', summary: 'css palette', text: 'css palette colour' });
    const pairs = similarPairs([a, b, c], { threshold: 0.4, now: Date.parse('2026-09-01T00:00:00.000Z') });
    assert.equal(pairs.length, 1);
    assert.deepEqual([pairs[0].a, pairs[0].b].sort(), ['A', 'B']);
  });

  it('returns an empty list when nothing matches', () => {
    const a = issue({ key: 'A', summary: 'alpha', text: 'alpha' });
    const b = issue({ key: 'B', summary: 'beta', text: 'beta' });
    assert.deepEqual(similarPairs([a, b], { threshold: 0.9 }), []);
  });
});

describe('placeholder issues', () => {
  const placeholder = (key) => ({
    key,
    summary: `작업 ${key.slice(-1)}`,
    text: '',
    labels: [],
    components: [],
    parent: null,
    updated: '2026-08-01T00:00:00.000Z',
    resolution: null,
  });

  it('does not score two empty placeholder issues as similar', () => {
    const index = buildIndex([placeholder('KAN-1'), placeholder('KAN-2')]);
    const { score } = scorePair(placeholder('KAN-1'), placeholder('KAN-2'), index);
    assert.ok(score < 0.2, `expected a low score, got ${score}`);
  });

  it('never clusters placeholder issues', () => {
    const pairs = similarPairs([placeholder('KAN-1'), placeholder('KAN-2'), placeholder('KAN-3')], {
      threshold: 0.2,
    });
    assert.deepEqual(pairs, []);
  });
});
