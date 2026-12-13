/**
 * The issue brief: everything the panel needs, assembled from the raw pieces.
 *
 * Keeping this pure means the whole "what should the panel say" decision is
 * unit tested, and the Forge resolver only has to fetch data and hand it over.
 */

import { decisionsForIssue, resolutionDecision } from './decisions.mjs';
import { findRelated } from './similarity.mjs';

/**
 * @param {object} params
 * @param {object} params.issue               digest of the issue being viewed
 * @param {object[]} params.candidates       digests of the project's other issues
 * @param {Map<string, object[]>} [params.commentsByKey]
 * @param {number} [params.now]
 * @param {number} [params.limit]
 */
export function buildIssueBrief({ issue, candidates = [], commentsByKey = new Map(), now = Date.now(), limit = 5 }) {
  const related = findRelated(issue, candidates, { limit, now });

  const priorArt = related.map((entry) => {
    const decisions = decisionsForIssue({
      issue: entry.issue,
      comments: commentsByKey.get(entry.issue.key) ?? [],
    });
    return {
      key: entry.issue.key,
      summary: entry.issue.summary ?? '',
      status: entry.issue.status ?? 'Unknown',
      statusCategory: entry.issue.statusCategory ?? 'new',
      resolution: entry.issue.resolution ?? null,
      score: entry.score,
      rawScore: entry.rawScore ?? entry.score,
      strength: entry.strength,
      reasons: entry.reasons,
      decided: entry.decided,
      decision: decisions[0] ?? null,
      url: entry.issue.url ?? null,
    };
  });

  const ownDecisions = decisionsForIssue({
    issue,
    comments: commentsByKey.get(issue.key) ?? [],
  });

  const strongestDecided = priorArt
    .filter((entry) => entry.decided && entry.rawScore >= 0.28)
    .sort((a, b) => b.rawScore - a.rawScore)[0];

  const strongestOpen = priorArt
    .filter((entry) => !entry.decided && entry.rawScore >= 0.3)
    .sort((a, b) => b.rawScore - a.rawScore)[0];

  let signal = { kind: 'fresh', title: 'No prior art found', detail: '' };
  if (strongestDecided && strongestDecided.rawScore >= 0.42) {
    signal = {
      kind: 'redecision',
      title: 'This question has already been settled',
      detail: strongestDecided.decision?.quote ?? '',
      issueKey: strongestDecided.key,
      score: strongestDecided.score,
    };
  } else if (strongestDecided) {
    signal = {
      kind: 'decided-before',
      title: 'A closed issue covers similar ground',
      detail: strongestDecided.decision?.quote ?? '',
      issueKey: strongestDecided.key,
      score: strongestDecided.score,
    };
  } else if (strongestOpen) {
    signal = {
      kind: 'duplicate',
      title: 'Possibly the same work as an open issue',
      detail: strongestOpen.summary,
      issueKey: strongestOpen.key,
      score: strongestOpen.score,
    };
  } else if (related.length > 0) {
    signal = {
      kind: 'related',
      title: 'Some related history exists',
      detail: `${related.length} loosely related issue${related.length === 1 ? '' : 's'} in this project`,
    };
  }

  const peopleMap = new Map();
  for (const entry of priorArt) {
    const weight = entry.score;
    const commenters = new Set(commentsByKey.get(entry.key)?.map((c) => c.author).filter(Boolean) ?? []);
    for (const person of commenters) {
      peopleMap.set(person, (peopleMap.get(person) ?? 0) + weight);
    }
    const candidate = candidates.find((item) => item.key === entry.key);
    for (const person of [candidate?.assignee, candidate?.reporter].filter(Boolean)) {
      peopleMap.set(person, (peopleMap.get(person) ?? 0) + weight * 0.5);
    }
  }

  const people = [...peopleMap.entries()]
    .map(([name, weight]) => ({ name, weight: Math.round(weight * 100) / 100 }))
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 4);

  const confidence = contextConfidence({ issue, related, ownDecisions });

  return {
    issue: {
      key: issue.key,
      summary: issue.summary ?? '',
      status: issue.status ?? 'Unknown',
      statusCategory: issue.statusCategory ?? 'new',
      url: issue.url ?? null,
      projectKey: issue.projectKey ?? null,
    },
    signal,
    priorArt,
    decisions: ownDecisions,
    people,
    confidence,
    stats: {
      scanned: candidates.length + 1,
      related: related.length,
      decidedFound: priorArt.filter((entry) => entry.decided).length,
    },
    generatedAt: new Date(now).toISOString(),
  };
}

/**
 * How well covered is this issue by existing context (0-100)?
 * A well described issue with related history scores high; a one-line ticket
 * with no neighbours scores low.
 *
 * @param {{issue: object, related: object[], ownDecisions: object[]}} input
 * @returns {{score: number, label: string}}
 */
export function contextConfidence({ issue, related = [], ownDecisions = [] }) {
  const textLength = String(issue?.text ?? '').trim().length;
  let score = 0;

  score += Math.min(30, (textLength / 600) * 30);
  score += Math.min(28, related.length * 7);
  score += ownDecisions.length > 0 ? 18 : 0;
  score += (issue?.labels ?? []).length > 0 ? 8 : 0;
  score += (issue?.components ?? []).length > 0 ? 8 : 0;
  score += issue?.resolution ? 8 : 0;

  const rounded = Math.round(Math.min(100, score));
  const label = rounded >= 70 ? 'strong' : rounded >= 45 ? 'moderate' : 'thin';

  return { score: rounded, label };
}

/**
 * A one line summary a person can paste into a comment to save the next reader
 * ten minutes. Written from the brief so it never invents facts.
 *
 * @param {object} brief
 * @returns {string}
 */
export function draftContextNote(brief) {
  const lines = [];
  const { signal, priorArt, decisions } = brief;

  if (signal.kind === 'redecision' || signal.kind === 'decided-before') {
    const entry = priorArt.find((item) => item.key === signal.issueKey);
    if (entry) {
      const state = entry.resolution && entry.resolution !== entry.status
        ? `${entry.status}, ${entry.resolution}`
        : entry.status;
      lines.push(`Context from ${entry.key} (${state}):`);
      if (entry.decision) {
        lines.push(`> ${entry.decision.quote}`);
        lines.push(`— ${entry.decision.author}`);
      }
    }
  } else if (signal.kind === 'duplicate') {
    const entry = priorArt.find((item) => item.key === signal.issueKey);
    if (entry) lines.push(`Possibly the same work as ${entry.key}: ${entry.summary}`);
  }

  if (decisions.length > 0) {
    lines.push('Already decided on this issue:');
    for (const decision of decisions.slice(0, 3)) {
      lines.push(`• ${decision.quote} (${decision.author})`);
    }
  }

  const others = priorArt
    .filter((entry) => entry.key !== signal.issueKey)
    .slice(0, 3)
    .map((entry) => `${entry.key} – ${entry.summary}`);
  if (others.length > 0) {
    lines.push('Related work:');
    for (const other of others) lines.push(`• ${other}`);
  }

  if (lines.length === 0) {
    return 'Hindsight found no earlier decisions or related work for this issue.';
  }

  return lines.join('\n');
}

/** Convenience re-export used by the resolver for closed issues. */
export { resolutionDecision };
