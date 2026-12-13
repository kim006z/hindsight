import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { groupByIssue, initials, kindMeta, percent, relativeTime, shortDate, signalMeta } from '../static/ui/src/format.mjs';

describe('relativeTime', () => {
  const now = Date.parse('2026-09-01T12:00:00.000Z');

  it('says just now for fresh timestamps', () => {
    assert.equal(relativeTime('2026-09-01T11:59:40.000Z', now), 'just now');
  });

  it('uses minutes and hours', () => {
    assert.equal(relativeTime('2026-09-01T11:30:00.000Z', now), '30m ago');
    assert.equal(relativeTime('2026-09-01T09:00:00.000Z', now), '3h ago');
  });

  it('uses days and months', () => {
    assert.equal(relativeTime('2026-08-25T12:00:00.000Z', now), '7d ago');
    assert.equal(relativeTime('2026-05-01T12:00:00.000Z', now), '4mo ago');
  });

  it('handles missing or invalid input', () => {
    assert.equal(relativeTime(null, now), 'unknown');
    assert.equal(relativeTime('not a date', now), 'unknown');
  });
});

describe('percent', () => {
  it('formats as a whole percentage', () => {
    assert.equal(percent(0.427), '43%');
  });

  it('supports digits', () => {
    assert.equal(percent(0.5, 1), '50.0%');
  });

  it('guards against junk', () => {
    assert.equal(percent(undefined), '0%');
  });
});

describe('initials', () => {
  it('uses first and last name', () => {
    assert.equal(initials('Mina Park'), 'MP');
  });

  it('uses the first two letters for a single name', () => {
    assert.equal(initials('Priya'), 'PR');
  });

  it('handles empty names', () => {
    assert.equal(initials(''), '?');
  });
});

describe('shortDate', () => {
  it('formats day and month', () => {
    assert.equal(shortDate('2026-08-12T00:00:00.000Z'), '12 Aug');
  });

  it('returns empty for blank input', () => {
    assert.equal(shortDate(null), '');
  });
});

describe('groupByIssue', () => {
  it('groups decisions per issue', () => {
    const grouped = groupByIssue([
      { issueKey: 'A', quote: '1' },
      { issueKey: 'B', quote: '2' },
      { issueKey: 'A', quote: '3' },
    ]);
    assert.equal(grouped.get('A').length, 2);
    assert.equal(grouped.get('B').length, 1);
  });
});

describe('kind + signal metadata', () => {
  it('maps each decision kind to a tone', () => {
    assert.equal(kindMeta('declined').tone, 'red');
    assert.equal(kindMeta('reversal').tone, 'purple');
  });

  it('falls back for unknown kinds', () => {
    assert.equal(kindMeta('nonsense').label, 'Note');
  });

  it('maps signals', () => {
    assert.equal(signalMeta('redecision').tone, 'amber');
    assert.equal(signalMeta('unknown').label, 'Related history');
  });
});
