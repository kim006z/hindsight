/**
 * Jira REST payload -> digest mapping.
 *
 * The digest is the smallest shape the engine needs. Mapping is kept pure and
 * separate from the HTTP layer so the shapes Jira actually returns (ADF bodies,
 * null assignees, missing resolutions, issue links) are covered by tests.
 */

import { adfLinks, adfToText } from './adf.mjs';

/**
 * @param {object} raw Jira issue resource
 * @returns {object} digest
 */
export function mapIssue(raw) {
  const fields = raw?.fields ?? {};
  const description = fields.description;
  const text = adfToText(description);

  const linkedKeys = new Set();
  for (const link of fields.issuelinks ?? []) {
    if (link?.inwardIssue?.key) linkedKeys.add(link.inwardIssue.key);
    if (link?.outwardIssue?.key) linkedKeys.add(link.outwardIssue.key);
  }
  for (const url of adfLinks(description)) {
    const match = String(url).match(/\/browse\/([A-Z][A-Z0-9_]+-\d+)/);
    if (match) linkedKeys.add(match[1]);
  }

  const status = fields.status ?? {};
  const resolution = fields.resolution ?? null;

  return {
    key: raw?.key ?? '',
    id: raw?.id ?? null,
    summary: fields.summary ?? '',
    text,
    descriptionLength: text.length,
    type: fields.issuetype?.name ?? '',
    status: status.name ?? 'Unknown',
    statusCategory: status.statusCategory?.key ?? 'new',
    resolution: resolution?.name ?? null,
    resolutionDescription: resolution?.description ?? null,
    resolved: fields.resolutiondate ?? null,
    labels: fields.labels ?? [],
    components: (fields.components ?? []).map((component) => component?.name).filter(Boolean),
    parent: fields.parent?.key ?? fields.parent?.id ?? null,
    assignee: fields.assignee?.displayName ?? null,
    reporter: fields.reporter?.displayName ?? null,
    created: fields.created ?? null,
    updated: fields.updated ?? null,
    links: linkedKeys.size,
    linkedKeys: [...linkedKeys],
    commentCount: fields.comment?.total ?? 0,
    url: raw?.self ? null : null,
    commenters: [],
  };
}

/**
 * @param {object} raw Jira comment resource
 * @returns {{id: string, author: string, authorId: string, body: unknown, text: string, created: string}}
 */
export function mapComment(raw) {
  const body = raw?.body;
  return {
    id: raw?.id ?? '',
    author: raw?.author?.displayName ?? 'Unknown',
    authorId: raw?.author?.accountId ?? '',
    body,
    text: adfToText(body),
    created: raw?.created ?? '',
  };
}

/**
 * Attach the distinct comment authors to a digest so knowledge mapping works
 * without keeping every comment body in memory.
 * @param {object} digest
 * @param {Array<{author: string}>} comments
 */
export function attachCommenters(digest, comments = []) {
  digest.commenters = [...new Set(comments.map((comment) => comment.author).filter(Boolean))];
  return digest;
}

/** JQL used to load the project snapshot. */
export function buildProjectJql(projectKey, days = 240) {
  return `project = "${String(projectKey).replace(/"/g, '')}" AND updated >= -${days}d ORDER BY updated DESC`;
}

export const ISSUE_FIELDS = [
  'summary',
  'description',
  'status',
  'resolution',
  'resolutiondate',
  'labels',
  'components',
  'issuetype',
  'parent',
  'assignee',
  'reporter',
  'created',
  'updated',
  'issuelinks',
  'comment',
].join(',');
