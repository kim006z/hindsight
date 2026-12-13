/**
 * Thin Jira REST layer.
 *
 * Every request runs `asUser()`, so Hindsight can only ever read and write what
 * the person using it could read or write themselves. The heavier analysis is
 * done in src/core/*, which has no Forge dependency.
 */

import api, { route } from '@forge/api';
import { ISSUE_FIELDS, buildProjectJql, mapComment, mapIssue } from './core/map.mjs';

const CONCURRENCY = 6;

/**
 * Run async tasks with a small concurrency cap so a 60 issue project does not
 * open 60 sockets at once inside one Forge function invocation.
 * @template T
 * @param {Array<() => Promise<T>>} tasks
 * @param {number} limit
 * @returns {Promise<T[]>}
 */
export async function runWithConcurrency(tasks, limit = CONCURRENCY) {
  const results = new Array(tasks.length);
  let cursor = 0;

  async function worker() {
    while (cursor < tasks.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await tasks[index]();
    }
  }

  const workers = Array.from({ length: Math.min(limit, tasks.length) }, worker);
  await Promise.all(workers);
  return results;
}

/**
 * @param {string} path
 * @returns {Promise<any>}
 */
async function requestJson(path) {
  const response = await api.asUser().requestJira(path, {
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    const error = new Error(`Jira ${response.status}: ${detail.slice(0, 300)}`);
    error.status = response.status;
    throw error;
  }
  return response.json();
}

/**
 * Load the issues of a project that changed recently.
 * @param {string} projectKey
 * @param {{days?: number, max?: number}} [options]
 * @returns {Promise<object[]>} digests
 */
export async function searchProjectIssues(projectKey, options = {}) {
  const days = options.days ?? 240;
  const max = options.max ?? 100;
  const jql = buildProjectJql(projectKey, days);

  const body = await requestJson(
    route`/rest/api/3/search/jql?jql=${jql}&maxResults=${max}&fields=${ISSUE_FIELDS}`,
  );

  return (body.issues ?? []).map(mapIssue);
}

/**
 * @param {string} issueKey
 * @returns {Promise<object>} digest
 */
export async function getIssue(issueKey) {
  const body = await requestJson(route`/rest/api/3/issue/${issueKey}?fields=${ISSUE_FIELDS}`);
  return mapIssue(body);
}

/**
 * Recent comments of one issue.
 * @param {string} issueKey
 * @param {{max?: number}} [options]
 * @returns {Promise<object[]>}
 */
export async function getComments(issueKey, options = {}) {
  const max = options.max ?? 50;
  const body = await requestJson(
    route`/rest/api/3/issue/${issueKey}/comment?maxResults=${max}&orderBy=-created`,
  );
  return (body.comments ?? []).map(mapComment).reverse();
}

/**
 * Link two issues as duplicates: `from` is the duplicate of `to`.
 * @param {string} fromKey
 * @param {string} toKey
 */
export async function linkAsDuplicate(fromKey, toKey) {
  const response = await api.asUser().requestJira(route`/rest/api/3/issueLink`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      type: { name: 'Duplicate' },
      inwardIssue: { key: fromKey },
      outwardIssue: { key: toKey },
    }),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`Could not link ${fromKey} to ${toKey}: ${response.status} ${detail.slice(0, 200)}`);
  }
  return { ok: true };
}

/**
 * Post a note as the current user.
 * @param {string} issueKey
 * @param {string} text plain text, converted to a simple ADF document
 */
export async function addComment(issueKey, text) {
  const paragraphs = String(text)
    .split(/\n{2,}/)
    .filter(Boolean)
    .map((block) => ({
      type: 'paragraph',
      content: block
        .split('\n')
        .flatMap((line, index) => {
          const nodes = [];
          if (index > 0) nodes.push({ type: 'hardBreak' });
          if (line.trim()) nodes.push({ type: 'text', text: line });
          return nodes;
        }),
    }));

  const response = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ body: { type: 'doc', version: 1, content: paragraphs } }),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`Could not comment on ${issueKey}: ${response.status} ${detail.slice(0, 200)}`);
  }
  return response.json();
}

/** Capability probe: does the app have write access in this project? */
export async function canWrite(issueKey) {
  try {
    await requestJson(route`/rest/api/3/issue/${issueKey}?fields=summary`);
    return true;
  } catch {
    return false;
  }
}
