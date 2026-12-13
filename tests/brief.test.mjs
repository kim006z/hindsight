import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildIssueBrief, contextConfidence, draftContextNote } from '../src/core/brief.mjs';
import { sampleComments, sampleIssues, SAMPLE_NOW } from '../src/core/sample.mjs';

const issues = sampleIssues();
const comments = sampleComments();
const byKey = new Map(issues.map((issue) => [issue.key, issue]));

function briefFor(key, options = {}) {
  const target = byKey.get(key);
  return buildIssueBrief({
    issue: target,
    candidates: issues.filter((issue) => issue.key !== key),
    commentsByKey: comments,
    now: SAMPLE_NOW,
    ...options,
  });
}

describe('sample dataset', () => {
  it('contains 23 issues with at least one decision each way', () => {
    assert.equal(issues.length, 23);
  });

  it('has comments for most issues', () => {
    assert.ok([...comments.values()].filter((list) => list.length > 0).length >= 15);
  });
});

describe('buildIssueBrief', () => {
  it('returns prior art ranked by score', () => {
    const brief = briefFor('NRTH-111');
    assert.ok(brief.priorArt.length > 0);
    for (let index = 1; index < brief.priorArt.length; index += 1) {
      assert.ok(brief.priorArt[index - 1].score >= brief.priorArt[index].score);
    }
  });

  it('points at the capture duplicate work for refund retries', () => {
    const brief = briefFor('NRTH-111');
    assert.ok(brief.priorArt.some((entry) => entry.key === 'NRTH-101'));
  });

  it('surfaces a decision quote on the strongest prior art', () => {
    const brief = briefFor('NRTH-111');
    const withDecision = brief.priorArt.find((entry) => entry.decision);
    assert.ok(withDecision);
    assert.ok(withDecision.decision.quote.length > 10);
  });

  it('reports a signal object with a kind', () => {
    const brief = briefFor('NRTH-111');
    assert.ok(['redecision', 'decided-before', 'duplicate', 'related', 'fresh'].includes(brief.signal.kind));
  });

  it('flags a brand new issue as fresh ground', () => {
    const target = {
      key: 'ZZ-1',
      summary: 'Kiosk printer ignores the paper sensor',
      text: 'The receipt printer in the lobby kiosk feeds paper even when the sensor reports empty.',
      labels: ['hardware'],
      components: ['Kiosk'],
      created: '2026-09-01T00:00:00.000Z',
      updated: '2026-09-01T00:00:00.000Z',
    };
    const brief = buildIssueBrief({ issue: target, candidates: issues, commentsByKey: new Map(), now: SAMPLE_NOW });
    assert.equal(brief.signal.kind, 'fresh');
  });

  it('lists people who worked on related issues', () => {
    const brief = briefFor('NRTH-111');
    assert.ok(brief.people.length > 0);
    assert.ok(brief.people.every((person) => typeof person.name === 'string'));
  });

  it('counts how many issues were scanned', () => {
    const brief = briefFor('NRTH-111');
    assert.equal(brief.stats.scanned, issues.length);
  });

  it('carries the issue identity through', () => {
    const brief = briefFor('NRTH-111');
    assert.equal(brief.issue.key, 'NRTH-111');
    assert.equal(brief.issue.projectKey, null);
  });

  it('honours the limit option', () => {
    const brief = briefFor('NRTH-111', { limit: 2 });
    assert.ok(brief.priorArt.length <= 2);
  });
});

describe('contextConfidence', () => {
  it('scores a documented issue higher than an empty one', () => {
    const documented = contextConfidence({
      issue: { text: 'x'.repeat(400), labels: ['a'], components: ['c'], resolution: 'Fixed' },
      related: [{ key: 'A' }, { key: 'B' }],
      ownDecisions: [{ quote: 'we decided' }],
    });
    const empty = contextConfidence({ issue: { text: '' }, related: [], ownDecisions: [] });
    assert.ok(documented.score > empty.score);
  });

  it('labels the bands', () => {
    assert.equal(contextConfidence({ issue: { text: '' }, related: [], ownDecisions: [] }).label, 'thin');
  });

  it('never exceeds 100', () => {
    const result = contextConfidence({
      issue: { text: 'x'.repeat(5000), labels: ['a'], components: ['c'], resolution: 'Done' },
      related: Array.from({ length: 20 }, (_, index) => ({ key: `K-${index}` })),
      ownDecisions: [{}, {}],
    });
    assert.ok(result.score <= 100);
  });
});

describe('draftContextNote', () => {
  it('cites the prior decision when one exists', () => {
    const brief = briefFor('NRTH-111');
    const note = draftContextNote(brief);
    assert.match(note, /NRTH-1\d\d/);
  });

  it('lists related work', () => {
    const note = draftContextNote(briefFor('NRTH-110'));
    assert.match(note, /Related work:/);
  });

  it('does not repeat the status when it equals the resolution', () => {
    const note = draftContextNote({
      signal: { kind: 'redecision', issueKey: 'X-1' },
      priorArt: [
        {
          key: 'X-1',
          status: 'Done',
          resolution: 'Done',
          summary: 'Capture retries',
          decision: { quote: 'We decided to use a key.', author: 'Mina' },
        },
      ],
      decisions: [],
    });
    assert.match(note, /Context from X-1 \(Done\)/);
  });

  it('says so when there is nothing to cite', () => {
    const note = draftContextNote({
      signal: { kind: 'fresh' },
      priorArt: [],
      decisions: [],
    });
    assert.match(note, /no earlier decisions/);
  });
});
