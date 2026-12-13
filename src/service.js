/**
 * Application service: the only place that knows about both Forge and the
 * analysis engine. Resolvers stay thin, the engine stays pure.
 */

import { kvs } from '@forge/kvs';
import * as jira from './jira.js';
import { buildIssueBrief, draftContextNote } from './core/brief.mjs';
import { decisionsForIssue, countByKind } from './core/decisions.mjs';
import { findRelated } from './core/similarity.mjs';
import {
  buildContextGaps,
  buildDuplicateClusters,
  buildKnowledgeMap,
  summarize,
} from './core/insights.mjs';
import { sampleComments, sampleIssues, SAMPLE_NOW } from './core/sample.mjs';

const SNAPSHOT_TTL_SECONDS = 600;
const MAX_ISSUES = 80;
const MAX_COMMENTED_ISSUES = 45;
const TEXT_CLIP = 700;

const snapshotKey = (projectKey) => `snapshot:v1:${projectKey}`;

/** Clip long descriptions so a cached snapshot stays inside the storage limit. */
function clip(digest) {
  return { ...digest, text: String(digest.text ?? '').slice(0, TEXT_CLIP) };
}

function browseUrl(siteUrl, key) {
  if (!siteUrl) return null;
  return `${String(siteUrl).replace(/\/$/, '')}/browse/${key}`;
}

/**
 * Load (and cache) everything the dashboards need for one project.
 *
 * @param {string} projectKey
 * @param {{force?: boolean, now?: number}} [options]
 */
export async function loadProjectSnapshot(projectKey, options = {}) {
  const now = options.now ?? Date.now();

  if (!options.force) {
    const cached = await kvs.get(snapshotKey(projectKey)).catch(() => null);
    if (cached && now - cached.builtAt < SNAPSHOT_TTL_SECONDS * 1000) {
      return cached;
    }
  }

  const issues = (await jira.searchProjectIssues(projectKey, { max: MAX_ISSUES })).map(clip);

  const withComments = issues
    .filter((issue) => (issue.commentCount ?? 0) > 0)
    .slice(0, MAX_COMMENTED_ISSUES)
    .map((issue) => issue.key);

  const commentLists = await jira.runWithConcurrency(
    withComments.map((key) => () => jira.getComments(key, { max: 40 }).catch(() => [])),
    6,
  );

  const decisions = [];
  for (let index = 0; index < withComments.length; index += 1) {
    const key = withComments[index];
    const comments = commentLists[index] ?? [];
    decisions.push(...decisionsForIssue({ issue: issues.find((issue) => issue.key === key), comments }));
  }

  const snapshot = {
    projectKey,
    issues,
    decisions,
    builtAt: now,
  };

  await kvs.set(snapshotKey(projectKey), snapshot, { ttl: { seconds: 60 * 60 * 6 } }).catch(() => {});

  return snapshot;
}

/** Drop the cache for a project (used by the refresh button). */
export async function invalidateProject(projectKey) {
  await kvs.delete(snapshotKey(projectKey)).catch(() => {});
}

/**
 * The issue panel payload.
 *
 * @param {{issueKey: string, siteUrl?: string, now?: number}} params
 */
export async function getIssueBrief({ issueKey, siteUrl, now = Date.now() }) {
  const issue = await jira.getIssue(issueKey);
  const projectKey = issueKey.split('-')[0];

  let snapshot;
  try {
    snapshot = await loadProjectSnapshot(projectKey, { now });
  } catch (error) {
    snapshot = { projectKey, issues: [], decisions: [], builtAt: now, warning: error.message };
  }

  const candidates = snapshot.issues.filter((candidate) => candidate.key !== issueKey);
  const related = findRelated(issue, candidates, { limit: 6, now });

  const needComments = [issueKey, ...related.map((entry) => entry.issue.key)];
  const commentLists = await jira.runWithConcurrency(
    needComments.map((key) => () => jira.getComments(key, { max: 40 }).catch(() => [])),
    6,
  );

  const commentsByKey = new Map();
  needComments.forEach((key, index) => commentsByKey.set(key, commentLists[index] ?? []));

  const brief = buildIssueBrief({ issue, candidates, commentsByKey, now });
  brief.issue.url = browseUrl(siteUrl, issue.key);
  brief.priorArt = brief.priorArt.map((entry) => ({
    ...entry,
    url: browseUrl(siteUrl, entry.key),
  }));

  brief.draftNote = draftContextNote({
    ...brief,
    priorArt: brief.priorArt,
  });

  return brief;
}

/**
 * The project page payload.
 *
 * @param {{projectKey: string, siteUrl?: string, now?: number, refresh?: boolean}} params
 */
export async function getProjectDashboard({ projectKey, siteUrl, now = Date.now(), refresh = false }) {
  if (refresh) await invalidateProject(projectKey);

  const snapshot = await loadProjectSnapshot(projectKey, { now, force: refresh });
  const issues = snapshot.issues.map((issue) => ({ ...issue, url: browseUrl(siteUrl, issue.key) }));

  const clusters = buildDuplicateClusters(issues, { now, threshold: 0.4 }).map((cluster) => ({
    ...cluster,
    members: cluster.members.map((member) => ({
      key: member.key,
      summary: member.summary,
      status: member.status,
      resolution: member.resolution,
      url: browseUrl(siteUrl, member.key),
    })),
  }));

  const knowledge = buildKnowledgeMap(issues);
  const gaps = buildContextGaps(issues, { now, limit: 10 }).map((gap) => ({
    ...gap,
    url: browseUrl(siteUrl, gap.key),
  }));

  const summaryByKey = new Map(issues.map((issue) => [issue.key, issue]));
  const ledger = snapshot.decisions
    .map((decision) => ({
      ...decision,
      summary: summaryByKey.get(decision.issueKey)?.summary ?? '',
      status: summaryByKey.get(decision.issueKey)?.status ?? '',
      url: browseUrl(siteUrl, decision.issueKey),
    }))
    .sort((a, b) => (a.created < b.created ? 1 : -1));

  return {
    projectKey,
    generatedAt: new Date(now).toISOString(),
    summary: summarize(issues, ledger, clusters, knowledge),
    kinds: countByKind(ledger),
    decisions: ledger,
    clusters,
    knowledge,
    gaps,
    issues: issues.map((issue) => ({ key: issue.key, summary: issue.summary, url: issue.url })),
    sample: false,
  };
}

/** Dashboard over the bundled sample project - writes nothing to Jira. */
export function getSampleDashboard(siteUrl) {
  const issues = sampleIssues();
  const comments = sampleComments();
  const decisions = [];
  for (const issue of issues) {
    decisions.push(...decisionsForIssue({ issue, comments: comments.get(issue.key) ?? [] }));
  }

  const clusters = buildDuplicateClusters(issues, { now: SAMPLE_NOW, threshold: 0.4 });
  const knowledge = buildKnowledgeMap(issues);
  const gaps = buildContextGaps(issues, { now: SAMPLE_NOW, limit: 10 });
  const ledger = decisions.map((decision) => ({
    ...decision,
    summary: issues.find((issue) => issue.key === decision.issueKey)?.summary ?? '',
    anchor: Math.floor(decision.confidence * 1000) / 1000,
  }));

  return {
    projectKey: 'SAMPLE',
    generatedAt: new Date(SAMPLE_NOW).toISOString(),
    summary: summarize(issues, ledger, clusters, knowledge),
    kinds: countByKind(ledger),
    decisions: ledger.sort((a, b) => (a.created < b.created ? 1 : -1)),
    clusters: clusters.map((cluster) => ({
      ...cluster,
      members: cluster.members.map((member) => ({
        key: member.key,
        summary: member.summary,
        status: member.status,
        resolution: member.resolution,
      })),
    })),
    knowledge,
    gaps,
    issues: issues.map((issue) => ({ key: issue.key, summary: issue.summary })),
    sample: true,
    siteUrl: siteUrl ?? null,
  };
}

/** Link two issues as duplicates. */
export async function linkDuplicates({ fromKey, toKey }) {
  if (!fromKey || !toKey || fromKey === toKey) {
    throw new Error('Two different issues are required');
  }
  await jira.linkAsDuplicate(fromKey, toKey);
  await invalidateProject(fromKey.split('-')[0]).catch(() => {});
  return { ok: true, fromKey, toKey };
}

/** Post the generated context note on an issue. */
export async function postContextNote({ issueKey, siteUrl }) {
  const brief = await getIssueBrief({ issueKey, siteUrl });
  const text = `${brief.draftNote}\n\n— posted with Hindsight`;
  await jira.addComment(issueKey, text);
  return { ok: true, text };
}
