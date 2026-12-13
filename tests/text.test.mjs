import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { cosine, inverseDocumentFrequency, sharedTerms, termFrequency, tfidfVector, tokenize } from '../src/core/text.mjs';

describe('tokenize', () => {
  it('lowercases and drops punctuation', () => {
    assert.deepEqual(tokenize('Retry FAILS!'), ['retry', 'fails']);
  });

  it('removes english stop words', () => {
    assert.deepEqual(tokenize('the retry is not working'), ['retry', 'working']);
  });

  it('removes korean stop words', () => {
    assert.deepEqual(tokenize('그리고 결제'), ['결제']);
  });

  it('keeps korean tokens and adds syllable bigrams', () => {
    const terms = tokenize('중복결제');
    assert.ok(terms.includes('중복결제'));
    assert.ok(terms.includes('#중복'));
    assert.ok(terms.includes('#복결'));
  });

  it('does not add bigrams for two syllable korean words', () => {
    assert.deepEqual(tokenize('결제'), ['결제']);
  });

  it('strips urls before tokenising', () => {
    assert.deepEqual(tokenize('see https://example.com/NRTH-1 retry'), ['see', 'retry']);
  });

  it('drops single character tokens', () => {
    assert.deepEqual(tokenize('a b cd'), ['cd']);
  });

  it('handles empty input', () => {
    assert.deepEqual(tokenize(''), []);
    assert.deepEqual(tokenize(null), []);
  });

  it('splits on hyphens and slashes', () => {
    assert.deepEqual(tokenize('webhook/retry-storm'), ['webhook', 'retry', 'storm']);
  });
});

describe('termFrequency', () => {
  it('counts repeated terms', () => {
    const tf = termFrequency(['retry', 'retry', 'charge']);
    assert.equal(tf.get('retry'), 2);
    assert.equal(tf.get('charge'), 1);
  });

  it('returns an empty map for no terms', () => {
    assert.equal(termFrequency([]).size, 0);
  });
});

describe('inverseDocumentFrequency', () => {
  it('gives rare terms more weight than common ones', () => {
    const idf = inverseDocumentFrequency([
      ['retry', 'charge'],
      ['retry', 'webhook'],
      ['retry', 'timeout'],
    ]);
    assert.ok(idf.get('charge') > idf.get('retry'));
  });

  it('never returns zero or negative values', () => {
    const idf = inverseDocumentFrequency([['a'], ['a'], ['a']]);
    assert.ok(idf.get('a') > 0);
  });
});

describe('tfidfVector + cosine', () => {
  const idf = inverseDocumentFrequency([
    ['retry', 'charge', 'duplicate'],
    ['retry', 'webhook', 'signature'],
    ['refund', 'charge', 'duplicate'],
  ]);

  it('normalises vectors to unit length', () => {
    const vector = tfidfVector(['retry', 'charge'], idf);
    const norm = Math.sqrt([...vector.values()].reduce((sum, value) => sum + value * value, 0));
    assert.ok(Math.abs(norm - 1) < 1e-9);
  });

  it('scores identical term sets at 1', () => {
    const a = tfidfVector(['retry', 'charge'], idf);
    const b = tfidfVector(['retry', 'charge'], idf);
    assert.ok(Math.abs(cosine(a, b) - 1) < 1e-9);
  });

  it('scores disjoint term sets at 0', () => {
    const a = tfidfVector(['retry'], idf);
    const b = tfidfVector(['signature'], idf);
    assert.equal(cosine(a, b), 0);
  });

  it('is symmetric and bounded', () => {
    const a = tfidfVector(['retry', 'charge'], idf);
    const b = tfidfVector(['charge', 'duplicate', 'refund'], idf);
    const ab = cosine(a, b);
    const ba = cosine(b, a);
    assert.ok(Math.abs(ab - ba) < 1e-12);
    assert.ok(ab >= 0 && ab <= 1);
  });

  it('handles empty vectors', () => {
    assert.equal(cosine(new Map(), new Map()), 0);
  });
});

describe('sharedTerms', () => {
  it('returns the rarest shared terms first', () => {
    const idf = new Map([
      ['retry', 1.0],
      ['idempotency', 3.2],
      ['charge', 1.4],
    ]);
    const shared = sharedTerms(['retry', 'idempotency', 'charge'], ['idempotency', 'charge', 'refund'], idf);
    assert.deepEqual(shared, ['idempotency', 'charge']);
  });

  it('ignores korean bigram shingles in the output', () => {
    const shared = sharedTerms(['결제', '#결제'], ['결제'], new Map());
    assert.deepEqual(shared, ['결제']);
  });

  it('respects the limit', () => {
    const idf = new Map();
    const shared = sharedTerms(['a', 'b', 'c'], ['a', 'b', 'c'], idf, 2);
    assert.equal(shared.length, 2);
  });
});
