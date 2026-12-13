/**
 * End-to-end tests over the bundled sample project. These exercise the same
 * path the resolver uses: digests -> decisions -> similarity -> dashboard.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildIssueBrief } from '../src/core/brief.mjs';
import { countByKind, decisionsForIssue } from '../src/core/decisions.mjs';
import { buildContextGaps, buildDuplicateClusters, buildKnowledgeMap, summarize } from '../src/core/insights.mjs';
import { sampleComments, sampleIssues, SAMPLE_NOW } from '../src/core/sample.mjs';

function analyse() {
  const issues = sampleIssues();
  const comments = sampleComments();
  const decisions = [];
  for (const issue of issues) {
    decisions.push(...decisionsForIssue({ issue, comments: comments.get(issue.key) ?? [] }));
  }
  const clusters = buildDuplicateClusters(issues, { now: SAMPLE_NOW, threshold: 0.4 });
  const knowledge = buildKnowledgeMap(issues);
  const gaps = buildContextGaps(issues, { now: SAMPLE_NOW, limit: 10 });
  return { issues, comments, decisions, clusters, knowledge, gaps };
}

describe('sample project pipeline', () => {
  const result = analyse();

  it('captures a meaningful number of decisions', () => {
    assert.ok(result.decisions.length >= 12, `expected >= 12, got ${result.decisions.length}`);
  });

  it('keeps quotes long enough to stand on their own', () => {
    const short = result.decisions.filter((decision) => decision.quote.length < 25);
    assert.ok(short.length <= 1, `found ${short.length} stub quotes`);
  });

  it('finds decisions of every kind', () => {
    const kinds = countByKind(result.decisions);
    assert.ok(kinds.decision > 0);
    assert.ok(kinds.declined > 0);
    assert.ok(kinds.reversal > 0);
  });

  it('clusters the refund and capture duplicates', () => {
    const flat = result.clusters.map((cluster) => cluster.keys.join(','));
    assert.ok(flat.some((keys) => keys.includes('NRTH-120') && keys.includes('NRTH-121')));
  });

  it('never clusters a single issue', () => {
    assert.ok(result.clusters.every((cluster) => cluster.size >= 2));
  });

  it('identifies knowledge concentration per component', () => {
    const reporting = result.knowledge.find((row) => row.component === 'Reporting');
    assert.ok(reporting.busFactorRisk);
  });

  it('ranks context gaps and keeps them bounded', () => {
    assert.ok(result.gaps.length <= 10);
    assert.ok(result.gaps[0].score >= result.gaps[result.gaps.length - 1].score);
  });

  it('produces a summary with coherent numbers', () => {
    const summary = summarize(result.issues, result.decisions, result.clusters, result.knowledge);
    assert.equal(summary.issues, result.issues.length);
    assert.equal(summary.decisions, result.decisions.length);
    assert.ok(summary.duplicateIssues >= summary.duplicateClusters * 2);
  });

  it('is deterministic across runs', () => {
    const second = analyse();
    assert.deepEqual(
      second.decisions.map((decision) => `${decision.issueKey}:${decision.quote}`),
      result.decisions.map((decision) => `${decision.issueKey}:${decision.quote}`),
    );
  });

  it('builds a brief for every issue without throwing', () => {
    for (const issue of result.issues) {
      const brief = buildIssueBrief({
        issue,
        candidates: result.issues.filter((candidate) => candidate.key !== issue.key),
        commentsByKey: result.comments,
        now: SAMPLE_NOW,
      });
      assert.equal(brief.issue.key, issue.key);
      assert.ok(brief.confidence.score >= 0 && brief.confidence.score <= 100);
    }
  });

  it('links the provider retry-window ticket back to the original fix', () => {
    const target = result.issues.find((issue) => issue.key === 'NRTH-116');
    const brief = buildIssueBrief({
      issue: target,
      candidates: result.issues.filter((issue) => issue.key !== 'NRTH-116'),
      commentsByKey: result.comments,
      now: SAMPLE_NOW,
    });
    assert.ok(brief.priorArt.slice(0, 3).some((entry) => entry.key === 'NRTH-101'));
  });

  it('analyses the project quickly enough for a panel load', () => {
    const started = Date.now();
    analyse();
    const elapsed = Date.now() - started;
    assert.ok(elapsed < 1500, `analysis took ${elapsed}ms`);
  });
});
