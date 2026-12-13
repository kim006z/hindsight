/**
 * Decision extraction.
 *
 * Teams settle questions in comments far more often than in any structured
 * field: "we decided to keep the retry in the worker", "won't fix, the upstream
 * API owns that", "actually let's roll back the flag". Hindsight reads those
 * sentences so the next person does not reopen a question that already has an
 * answer. Everything here is deterministic and explainable - a judge (or a
 * teammate) can always see the sentence a decision was taken from.
 */

import { adfToText, normalizeText } from './adf.mjs';

/** Decision categories surfaced in the UI. */
export const DECISION_KINDS = {
  decision: 'decision',
  reversal: 'reversal',
  declined: 'declined',
  constraint: 'constraint',
};

const PATTERNS = [
  {
    kind: DECISION_KINDS.decision,
    weight: 1,
    re: /\b(we|i|team)\s+(have\s+|had\s+)?(decided|agreed|settled)\b|\bdecision\s*:|\blet'?s\s+(go|stick)\s+with\b|\bwe'?ll\s+(go\s+with|use|ship|keep|drop|move)\b|\bgoing\s+with\b|\bsettled\s+on\b|\bwe\s+are\s+going\s+to\b|\bapproved\s+to\b/i,
  },
  {
    kind: DECISION_KINDS.decision,
    weight: 1,
    re: /(하기로\s*(했|함|결정|합의)|결정(했|함|사항|:)|확정(했|됨|:)|채택하기로|로\s*정했|합의(했|됨))/,
  },
  {
    kind: DECISION_KINDS.reversal,
    weight: 1.1,
    re: /\b(revert(ed|ing)?|roll(ed)?\s+back|changed\s+our\s+mind|back(ed)?\s+out|no\s+longer\s+(need|use|support|want)|supersed(e|ed|ing)|scrap(ped)?\s+the)\b/i,
  },
  {
    kind: DECISION_KINDS.reversal,
    weight: 1.1,
    re: /(번복|되돌리|철회|취소하기로|대신\s*[^.]{0,20}(하기로|사용)|더\s*이상\s*[^.]{0,20}(않|아니))/,
  },
  {
    kind: DECISION_KINDS.declined,
    weight: 1.2,
    re: /\b(won'?t\s+(do|fix|support|implement)|not\s+going\s+to\s+(do|fix)|out\s+of\s+scope|by\s+design|works\s+as\s+intended|duplicate\s+of|deferred|parked)\b/i,
  },
  {
    kind: DECISION_KINDS.declined,
    weight: 1.2,
    re: /(하지\s*않기로|지원하지\s*않|범위\s*밖|스코프\s*밖|보류|중복|설계상|의도된\s*동작)/,
  },
  {
    kind: DECISION_KINDS.constraint,
    weight: 0.7,
    re: /\b(must|cannot|can'?t\s+be|required|blocked\s+by|depends\s+on|due\s+to|because\s+of\s+the\s+(api|contract|sla))\b/i,
  },
  {
    kind: DECISION_KINDS.constraint,
    weight: 0.7,
    re: /(필수|반드시|차단|의존|때문에\s*[^.]{0,30}(안|불가))/,
  },
];

const DECISION_RESOLUTIONS = new Map([
  ['fixed', DECISION_KINDS.decision],
  ["won't do", DECISION_KINDS.declined],
  ["won't fix", DECISION_KINDS.declined],
  ['duplicate', DECISION_KINDS.declined],
  ['cannot reproduce', DECISION_KINDS.declined],
  ['not a bug', DECISION_KINDS.declined],
  ['by design', DECISION_KINDS.declined],
  ['done', DECISION_KINDS.decision],
]);

/**
 * Split prose into sentences, keeping Korean sentence endings intact.
 * @param {string} text
 * @returns {string[]}
 */
export function splitSentences(text) {
  const normalized = normalizeText(text);
  if (!normalized) return [];
  return normalized
    .split(/(?<=[.!?。])\s+|\n+/)
    .map((line) => line.trim())
    .filter((line) => line.length > 1);
}

/**
 * Trim a quote to a readable length without cutting a word in half.
 * @param {string} text
 * @param {number} max
 * @returns {string}
 */
export function trimQuote(text, max = 260) {
  const clean = normalizeText(text).replace(/\s+/g, ' ');
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

/**
 * Detect whether a single sentence carries a decision signal.
 * @param {string} sentence
 * @returns {{kind: string, weight: number, matched: string} | null}
 */
export function classifySentence(sentence) {
  let best = null;
  for (const pattern of PATTERNS) {
    const match = sentence.match(pattern.re);
    if (!match) continue;
    if (!best || pattern.weight > best.weight) {
      best = { kind: pattern.kind, weight: pattern.weight, matched: match[0] };
    }
  }
  if (!best) return null;

  // A question is not a decision even when it contains decision vocabulary.
  if (sentence.trim().endsWith('?') || sentence.trim().endsWith('?')) return null;

  return best;
}

/**
 * Extract decisions from the comments of one issue.
 *
 * @param {object} params
 * @param {string} params.issueKey
 * @param {Array<{author?: string, body?: unknown, created?: string}>} params.comments
 * @param {{limit?: number}} [options]
 * @returns {Array<{issueKey: string, kind: string, quote: string, author: string, created: string, confidence: number, source: string}>}
 */
export function extractCommentDecisions({ issueKey, comments = [] }, options = {}) {
  const limit = options.limit ?? 6;
  const found = [];

  for (const comment of comments) {
    const body = typeof comment.body === 'string' ? comment.body : adfToText(comment.body);
    const author = comment.author ?? 'Unknown';
    const created = comment.created ?? '';

    const sentences = splitSentences(body);
    for (let index = 0; index < sentences.length; index += 1) {
      const sentence = sentences[index];
      const hit = classifySentence(sentence);
      if (!hit) continue;

      // Very long "sentences" are usually tables or pasted logs.
      if (sentence.length > 600) continue;

      // "Won't do." on its own says nothing; take the sentences that follow
      // until the quote has enough substance to be useful out of context.
      let quote = sentence;
      let next = index;
      while (quote.length < 90 && next + 1 < sentences.length && next - index < 2) {
        next += 1;
        quote = `${quote} ${sentences[next]}`;
      }

      found.push({
        issueKey,
        kind: hit.kind,
        quote: trimQuote(quote),
        author,
        created,
        confidence: Math.min(0.98, 0.55 + hit.weight * 0.3 + (sentence.length > 60 ? 0.08 : 0)),
        source: 'comment',
      });
    }
  }

  // Reversals and declines are the most valuable signals; keep them first.
  const rank = { reversal: 0, declined: 1, decision: 2, constraint: 3 };
  found.sort(
    (a, b) => (rank[a.kind] ?? 9) - (rank[b.kind] ?? 9) || (a.created < b.created ? 1 : -1),
  );

  return found.slice(0, limit);
}

/**
 * Turn a closed issue into a decision record even when nobody wrote "we decided".
 * A resolution is a decision the team already made.
 *
 * @param {{key: string, summary?: string, status?: string, statusCategory?: string,
 *          resolution?: string|null, resolutionDescription?: string|null,
 *          resolved?: string|null, assignee?: string|null, reporter?: string|null}} issue
 * @returns {null | {issueKey: string, kind: string, quote: string, author: string, created: string, confidence: number, source: string}}
 */
export function resolutionDecision(issue) {
  const resolution = String(issue?.resolution ?? '').trim();
  if (!resolution) return null;

  const key = resolution.toLowerCase();
  const kind = DECISION_RESOLUTIONS.get(key) ?? DECISION_KINDS.decision;
  // Jira's resolution description is usually a canned sentence ("Work is done"),
  // so the issue summary is the most informative thing we can quote here.
  const quote = trimQuote(`${resolution} — ${issue.summary ?? ''}`);

  return {
    issueKey: issue.key,
    kind,
    quote,
    author: issue.assignee ?? issue.reporter ?? 'Team',
    created: issue.resolved ?? '',
    confidence: kind === DECISION_KINDS.declined ? 0.92 : 0.8,
    source: 'resolution',
  };
}

/**
 * All decisions available for one issue: comment-declared ones plus the
 * resolution, deduplicated by quote.
 *
 * @param {{issue: object, comments: Array<object>}} input
 * @returns {Array<object>}
 */
export function decisionsForIssue({ issue, comments = [] }) {
  if (!issue) return [];
  const commentDecisions = extractCommentDecisions({ issueKey: issue.key, comments });
  const resolution = resolutionDecision(issue);
  // A resolution only stands in for a decision when nobody wrote one - otherwise
  // "Fixed — <summary>" is noise next to the real sentence.
  const all = commentDecisions.length > 0 ? commentDecisions : resolution ? [resolution] : [];

  const seen = new Set();
  return all.filter((decision) => {
    const fingerprint = decision.quote.slice(0, 90).toLowerCase();
    if (seen.has(fingerprint)) return false;
    seen.add(fingerprint);
    return true;
  });
}

/** Count decisions by kind - used by the project dashboard. */
export function countByKind(decisions) {
  const counts = {
    [DECISION_KINDS.decision]: 0,
    [DECISION_KINDS.reversal]: 0,
    [DECISION_KINDS.declined]: 0,
    [DECISION_KINDS.constraint]: 0,
  };
  for (const decision of decisions) {
    if (counts[decision.kind] === undefined) counts[decision.kind] = 0;
    counts[decision.kind] += 1;
  }
  return counts;
}
