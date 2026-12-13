import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { attachCommenters, buildProjectJql, ISSUE_FIELDS, mapComment, mapIssue } from '../src/core/map.mjs';

const rawIssue = {
  key: 'NRTH-7',
  id: '10007',
  self: 'https://x.atlassian.net/rest/api/3/issue/10007',
  fields: {
    summary: 'Retry storm after outage',
    description: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'See ' },
            { type: 'inlineCard', attrs: { url: 'https://x.atlassian.net/browse/NRTH-101' } },
          ],
        },
      ],
    },
    status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
    resolution: null,
    resolutiondate: null,
    labels: ['reliability'],
    components: [{ name: 'Job Runner' }, { name: 'Queue' }],
    issuetype: { name: 'Bug' },
    parent: { key: 'NRTH-EPIC-1' },
    assignee: { displayName: 'Ade Okafor' },
    reporter: { displayName: 'Priya Nair' },
    created: '2026-08-01T00:00:00.000Z',
    updated: '2026-08-05T00:00:00.000Z',
    issuelinks: [{ inwardIssue: { key: 'NRTH-3' } }, { outwardIssue: { key: 'NRTH-9' } }],
    comment: { total: 4 },
  },
};

describe('mapIssue', () => {
  const digest = mapIssue(rawIssue);

  it('keeps the key and summary', () => {
    assert.equal(digest.key, 'NRTH-7');
    assert.equal(digest.summary, 'Retry storm after outage');
  });

  it('flattens the description into text', () => {
    assert.match(digest.text, /See/);
  });

  it('keeps labels and component names', () => {
    assert.deepEqual(digest.labels, ['reliability']);
    assert.deepEqual(digest.components, ['Job Runner', 'Queue']);
  });

  it('records the status category', () => {
    assert.equal(digest.statusCategory, 'indeterminate');
  });

  it('counts issue links and extracts linked keys from the body', () => {
    assert.equal(digest.links, 3);
    assert.ok(digest.linkedKeys.includes('NRTH-101'));
    assert.ok(digest.linkedKeys.includes('NRTH-3'));
  });

  it('reads the comment total', () => {
    assert.equal(digest.commentCount, 4);
  });

  it('survives an issue with almost no fields', () => {
    const sparse = mapIssue({ key: 'X-1', fields: {} });
    assert.equal(sparse.key, 'X-1');
    assert.equal(sparse.summary, '');
    assert.deepEqual(sparse.labels, []);
    assert.equal(sparse.status, 'Unknown');
    assert.equal(sparse.links, 0);
  });

  it('handles a resolved issue', () => {
    const resolved = mapIssue({
      key: 'X-2',
      fields: { resolution: { name: "Won't Do", description: 'Out of scope' }, resolutiondate: '2026-08-09T00:00:00.000Z' },
    });
    assert.equal(resolved.resolution, "Won't Do");
    assert.equal(resolved.resolutionDescription, 'Out of scope');
    assert.equal(resolved.resolved, '2026-08-09T00:00:00.000Z');
  });
});

describe('mapComment', () => {
  it('flattens the body and keeps the author', () => {
    const comment = mapComment({
      id: '9',
      author: { displayName: 'Mina Park', accountId: 'abc' },
      created: '2026-08-02T00:00:00.000Z',
      body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'We decided to wait.' }] }] },
    });
    assert.equal(comment.author, 'Mina Park');
    assert.match(comment.text, /We decided to wait/);
  });

  it('falls back to Unknown for missing authors', () => {
    assert.equal(mapComment({ body: 'x' }).author, 'Unknown');
  });
});

describe('attachCommenters', () => {
  it('stores unique authors', () => {
    const digest = attachCommenters({ key: 'X-1' }, [
      { author: 'A' },
      { author: 'A' },
      { author: 'B' },
    ]);
    assert.deepEqual(digest.commenters, ['A', 'B']);
  });
});

describe('buildProjectJql', () => {
  it('constrains to the project and a time window', () => {
    const jql = buildProjectJql('NRTH', 240);
    assert.match(jql, /project = "NRTH"/);
    assert.match(jql, /updated >= -240d/);
  });

  it('strips quotes that could break the JQL', () => {
    assert.ok(!buildProjectJql('NR"TH').includes('"NR"TH"'));
  });
});

describe('ISSUE_FIELDS', () => {
  it('requests every field the engine needs', () => {
    for (const field of ['summary', 'description', 'status', 'resolution', 'labels', 'components', 'issuelinks']) {
      assert.ok(ISSUE_FIELDS.includes(field));
    }
  });
});
