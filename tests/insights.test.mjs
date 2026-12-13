import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildContextGaps,
  buildDuplicateClusters,
  buildKnowledgeMap,
  summarize,
} from '../src/core/insights.mjs';

const NOW = Date.parse('2026-09-01T00:00:00.000Z');

const issue = (overrides) => ({
  key: 'X-1',
  summary: 'summary',
  text: 'a description long enough to count as real context for this issue',
  labels: ['payments'],
  components: ['Payments API'],
  commenters: ['Mina Park'],
  commentCount: 2,
  links: 1,
  statusCategory: 'new',
  resolution: null,
  updated: '2026-08-30T00:00:00.000Z',
  ...overrides,
});

describe('buildDuplicateClusters', () => {
  const a = issue({ key: 'A', summary: 'duplicate charge retry', text: 'duplicate charge retry idempotency provider' });
  const b = issue({ key: 'B', summary: 'duplicate charge retry', text: 'duplicate charge retry idempotency provider' });
  const c = issue({ key: 'C', summary: 'duplicate charge retry', text: 'duplicate charge retry idempotency provider' });

  it('groups transitively similar issues into one cluster', () => {
    const clusters = buildDuplicateClusters([a, b, c], { now: NOW, threshold: 0.4 });
    assert.equal(clusters.length, 1);
    assert.equal(clusters[0].size, 3);
  });

  it('ignores singletons', () => {
    const clusters = buildDuplicateClusters([a, b, c, issue({ key: 'Z', summary: 'css palette', text: 'css palette colour' })], {
      now: NOW,
      threshold: 0.4,
    });
    assert.equal(clusters.length, 1);
    assert.deepEqual(clusters[0].keys, ['A', 'B', 'C']);
  });

  it('reports the highest pair score inside a cluster', () => {
    const clusters = buildDuplicateClusters([a, b], { now: NOW, threshold: 0.4 });
    assert.ok(clusters[0].topScore > 0.4);
  });

  it('keeps pair explanations', () => {
    const clusters = buildDuplicateClusters([a, b], { now: NOW, threshold: 0.4 });
    assert.ok(clusters[0].pairs[0].reasons.length > 0);
  });

  it('respects maxClusters', () => {
    const clusters = buildDuplicateClusters([a, b, c], { now: NOW, threshold: 0.4, maxClusters: 0 });
    assert.equal(clusters.length, 0);
  });
});

describe('buildKnowledgeMap', () => {
  it('counts contributors per component', () => {
    const rows = buildKnowledgeMap([
      issue({ key: 'A', components: ['Webhooks'], commenters: ['Priya', 'Sam'], assignee: 'Priya' }),
      issue({ key: 'B', components: ['Webhooks'], commenters: ['Priya'], assignee: 'Priya' }),
    ]);
    const webhooks = rows.find((row) => row.component === 'Webhooks');
    assert.equal(webhooks.issues, 2);
    assert.equal(webhooks.contributors[0].name, 'Priya');
  });

  it('flags single owner components', () => {
    const rows = buildKnowledgeMap([issue({ key: 'A', components: ['Reporting'], commenters: ['Ana'], assignee: 'Ana' })]);
    assert.equal(rows[0].busFactorRisk, true);
  });

  it('does not flag a well shared component', () => {
    const rows = buildKnowledgeMap([
      issue({ key: 'A', components: ['Payments API'], commenters: ['Mina', 'Diego', 'Sam'], assignee: 'Mina' }),
      issue({ key: 'B', components: ['Payments API'], commenters: ['Diego', 'Sam'], assignee: 'Diego' }),
      issue({ key: 'C', components: ['Payments API'], commenters: ['Sam', 'Priya'], assignee: 'Sam' }),
    ]);
    assert.equal(rows[0].busFactorRisk, false);
  });

  it('falls back to the first label when a project has no components', () => {
    const rows = buildKnowledgeMap([issue({ components: [], labels: ['reliability'] })]);
    assert.equal(rows[0].component, 'label: reliability');
  });

  it('groups issues with neither component nor label', () => {
    const rows = buildKnowledgeMap([issue({ components: [], labels: [] })]);
    assert.equal(rows[0].component, '(no component)');
  });
});

describe('buildContextGaps', () => {
  it('scores a bare issue higher than a well documented one', () => {
    const bare = issue({ key: 'BARE', text: '', labels: [], components: [], commentCount: 0, links: 0 });
    const rich = issue({ key: 'RICH' });
    const gaps = buildContextGaps([bare, rich], { now: NOW });
    assert.equal(gaps[0].key, 'BARE');
  });

  it('lists the reasons behind a gap', () => {
    const gaps = buildContextGaps([issue({ key: 'BARE', text: '', labels: [], commentCount: 0 })], { now: NOW });
    assert.ok(gaps[0].reasons.includes('thin description'));
    assert.ok(gaps[0].reasons.includes('no labels'));
    assert.ok(gaps[0].reasons.includes('no discussion'));
  });

  it('flags stale in-progress work', () => {
    const gaps = buildContextGaps(
      [issue({ key: 'STALE', statusCategory: 'indeterminate', updated: '2026-06-01T00:00:00.000Z' })],
      { now: NOW },
    );
    assert.ok(gaps[0].reasons.some((reason) => reason.startsWith('in progress')));
  });

  it('respects the limit', () => {
    const many = Array.from({ length: 8 }, (_, index) => issue({ key: `K-${index}`, text: '' }));
    assert.equal(buildContextGaps(many, { now: NOW, limit: 3 }).length, 3);
  });
});

describe('summarize', () => {
  it('reports counts the dashboard needs', () => {
    const digests = [issue({ key: 'A', resolution: 'Fixed' }), issue({ key: 'B' })];
    const summary = summarize(digests, [{ kind: 'decision' }, { kind: 'reversal' }], [{ size: 2 }], [
      { busFactorRisk: true, issues: 3 },
    ]);
    assert.equal(summary.issues, 2);
    assert.equal(summary.decided, 1);
    assert.equal(summary.decisions, 2);
    assert.equal(summary.reversals, 1);
    assert.equal(summary.duplicateIssues, 2);
    assert.equal(summary.atRiskComponents, 1);
  });

  it('handles an empty project', () => {
    const summary = summarize([], [], [], []);
    assert.equal(summary.issues, 0);
    assert.equal(summary.contextCoverage, 0);
  });
});
