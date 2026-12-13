/**
 * Resolver entry point.
 *
 * Two modules share one resolver function:
 *   - jira:issuePanel  -> context.extension.issue.key
 *   - jira:projectPage -> context.extension.project.key
 *
 * Every handler returns `{ ok, data }` or `{ ok: false, error }` so the React
 * UI can render a real error state instead of a blank panel.
 */

import Resolver from '@forge/resolver';
import {
  getIssueBrief,
  getProjectDashboard,
  getSampleDashboard,
  linkDuplicates,
  postContextNote,
} from './service.js';

const resolver = new Resolver();

/** Wrap a handler so thrown errors become a readable payload. */
function safe(handler) {
  return async (req) => {
    try {
      const data = await handler(req);
      return { ok: true, data };
    } catch (error) {
      console.error('[hindsight]', error?.message ?? error);
      return {
        ok: false,
        error: error?.message ?? 'Something went wrong',
        status: error?.status ?? 500,
      };
    }
  };
}

function issueKeyFrom(req) {
  const key = req?.context?.extension?.issue?.key;
  if (!key) throw new Error('This module needs an issue context');
  return key;
}

function projectKeyFrom(req) {
  const key = req?.context?.extension?.project?.key;
  if (!key) throw new Error('This module needs a project context');
  return key;
}

resolver.define(
  'getIssueBrief',
  safe(async (req) => {
    const payload = req.payload ?? {};
    return getIssueBrief({
      issueKey: payload.issueKey ?? issueKeyFrom(req),
      siteUrl: payload.siteUrl ?? req.context?.siteUrl,
    });
  }),
);

resolver.define(
  'getProjectDashboard',
  safe(async (req) => {
    const payload = req.payload ?? {};
    return getProjectDashboard({
      projectKey: payload.projectKey ?? projectKeyFrom(req),
      siteUrl: payload.siteUrl ?? req.context?.siteUrl,
      refresh: Boolean(payload.refresh),
    });
  }),
);

resolver.define(
  'getSampleDashboard',
  safe(async (req) => getSampleDashboard(req.payload?.siteUrl ?? req.context?.siteUrl)),
);

resolver.define(
  'linkDuplicates',
  safe(async (req) => {
    const { fromKey, toKey } = req.payload ?? {};
    if (!fromKey || !toKey) throw new Error('fromKey and toKey are required');
    return linkDuplicates({ fromKey, toKey });
  }),
);

resolver.define(
  'postContextNote',
  safe(async (req) => {
    const payload = req.payload ?? {};
    return postContextNote({
      issueKey: payload.issueKey ?? issueKeyFrom(req),
      siteUrl: payload.siteUrl ?? req.context?.siteUrl,
    });
  }),
);

export const handler = resolver.getDefinitions();
