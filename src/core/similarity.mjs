/**
 * Similarity scoring between Jira issues.
 *
 * Issue text alone is a weak signal ("Retry fails" and "Retries are not
 * idempotent" share almost nothing). Hindsight therefore blends four signals
 * that reviewers can see and argue with:
 *
 *   1. textual similarity  (TF-IDF cosine over summary + description + comments)
 *   2. shared labels       (team vocabulary)
 *   3. shared components   (ownership boundary)
 *   4. shared parent/epic  (same body of work)
 *
 * plus a small recency factor. Every score comes with the reasons that produced
 * it, so the panel can explain itself instead of showing a mysterious number.
 */

import { cosine, inverseDocumentFrequency, sharedTerms, tfidfVector, tokenize } from './text.mjs';

const WEIGHTS = {
  text: 0.58,
  labels: 0.12,
  components: 0.12,
  parent: 0.1,
  recency: 0.08,
};

const DEFAULT_NOW = () => Date.now();

/** Jaccard similarity of two string arrays, case insensitive. */
export function jaccard(a = [], b = []) {
  const setA = new Set(a.map((item) => String(item).toLowerCase()));
  const setB = new Set(b.map((item) => String(item).toLowerCase()));
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const item of setA) if (setB.has(item)) intersection += 1;
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/** Intersection of two string arrays, preserving the first array's order. */
export function overlap(a = [], b = []) {
  const setB = new Set(b.map((item) => String(item).toLowerCase()));
  return a.filter((item) => setB.has(String(item).toLowerCase()));
}

/**
 * Recency factor: newer context is slightly more likely to still be relevant,
 * but an old decision is precious too, so the floor is high.
 * @param {string} isoDate
 * @param {number} now
 * @returns {number} 0.6..1
 */
export function recencyFactor(isoDate, now = DEFAULT_NOW()) {
  if (!isoDate) return 0.6;
  const then = Date.parse(isoDate);
  if (Number.isNaN(then)) return 0.6;
  const days = Math.max(0, (now - then) / 86_400_000);
  return 0.6 + 0.4 * Math.exp(-days / 540);
}

/**
 * Map a raw blended score onto the 0-1 "match" scale shown in the UI.
 *
 * Raw cosine over short Jira text sits low even for issues that answer the same
 * question (0.3 is a strong match), which reads as noise to a person. The
 * exponential curve keeps ordering intact - it never changes which issue wins -
 * and only stretches the useful band so the number means what a reader expects.
 *
 * @param {number} raw 0..1 blended score
 * @returns {number} 0..1
 */
export function matchScore(raw) {
  const clamped = Math.min(1, Math.max(0, Number(raw) || 0));
  return Math.round((1 - Math.exp(-2.2 * clamped)) * 1000) / 1000;
}

/**
 * Pre-compute IDF and per-issue vectors for a set of digests.
 *
 * @param {Array<{key: string, summary?: string, text?: string}>} digests
 * @returns {{idf: Map<string, number>, terms: Map<string, string[]>, vectors: Map<string, Map<string, number>>, size: number}}
 */
export function buildIndex(digests = []) {
  const terms = new Map();
  const documents = [];

  for (const digest of digests) {
    const tokens = tokenize(`${digest.summary ?? ''} ${digest.text ?? ''}`);
    terms.set(digest.key, tokens);
    documents.push(tokens);
  }

  const idf = inverseDocumentFrequency(documents);
  const vectors = new Map();
  for (const [key, tokens] of terms) {
    vectors.set(key, tfidfVector(tokens, idf));
  }

  return { idf, terms, vectors, size: digests.length };
}

/**
 * Score how related two issues are.
 *
 * @param {object} a target digest
 * @param {object} b candidate digest
 * @param {{idf: Map<string, number>, terms: Map<string, string[]>, vectors: Map<string, Map<string, number>>}} index
 * @param {{now?: number, sharedTermLimit?: number}} [options]
 * @returns {{score: number, reasons: string[], strength: string}}
 */
export function scorePair(a, b, index, options = {}) {
  if (!a || !b || a.key === b.key) return { score: 0, reasons: [], strength: 'none' };

  const now = options.now ?? DEFAULT_NOW();
  const limit = options.sharedTermLimit ?? 3;

  const vectorA = index.vectors.get(a.key);
  const vectorB = index.vectors.get(b.key);
  const tokensA = (index.terms.get(a.key) ?? []).length;
  const tokensB = (index.terms.get(b.key) ?? []).length;

  // "Task 1" and "Task 2" are not related just because they share a word.
  // With almost no text there is nothing to be similar about, so the textual
  // signal is heavily discounted and the structured signals have to carry it.
  const thinText = Math.min(tokensA, tokensB) < 4;
  const text = cosine(vectorA, vectorB) * (thinText ? 0.25 : 1);

  const commonTerms = sharedTerms(
    index.terms.get(a.key) ?? [],
    index.terms.get(b.key) ?? [],
    index.idf,
    limit,
  );
  const labelScore = jaccard(a.labels, b.labels);
  const componentScore = jaccard(a.components, b.components);
  const sameParent = Boolean(a.parent) && a.parent === b.parent ? 1 : 0;
  const recency = recencyFactor(b.updated ?? b.created, now);

  const score =
    WEIGHTS.text * text +
    WEIGHTS.labels * labelScore +
    WEIGHTS.components * componentScore +
    WEIGHTS.parent * sameParent +
    WEIGHTS.recency * recency * (text > 0.05 ? 1 : 0.4);

  const reasons = [];
  if (commonTerms.length > 0) {
    reasons.push(`shared terms: ${commonTerms.join(', ')}`);
  }
  const sharedLabels = overlap(a.labels, b.labels);
  if (sharedLabels.length > 0) {
    reasons.push(`same label: ${sharedLabels.slice(0, 2).join(', ')}`);
  }
  const sharedComponents = overlap(a.components, b.components);
  if (sharedComponents.length > 0) {
    reasons.push(`same component: ${sharedComponents.slice(0, 2).join(', ')}`);
  }
  if (sameParent) reasons.push('same epic/parent');

  const rounded = Math.round(Math.min(1, Math.max(0, score)) * 1000) / 1000;

  return {
    score: rounded,
    reasons,
    strength: rounded >= 0.55 ? 'high' : rounded >= 0.34 ? 'medium' : rounded >= 0.2 ? 'low' : 'none',
  };
}

/**
 * Rank the issues most related to a target.
 *
 * @param {object} target
 * @param {object[]} candidates
 * @param {object} [options]
 * @param {number} [options.limit=5]
 * @param {number} [options.minScore=0.16]
 * @param {number} [options.now]
 * @param {boolean} [options.preferDecided=true] lift already-resolved context slightly
 * @returns {Array<{issue: object, score: number, reasons: string[], strength: string, decided: boolean}>}
 */
export function findRelated(target, candidates, options = {}) {
  const limit = options.limit ?? 5;
  const minScore = options.minScore ?? 0.16;
  const now = options.now ?? DEFAULT_NOW();
  const preferDecided = options.preferDecided !== false;

  const index = buildIndex([target, ...candidates]);
  const scored = [];

  for (const candidate of candidates) {
    if (!candidate || candidate.key === target.key) continue;
    const result = scorePair(target, candidate, index, { now });
    if (result.score < minScore) continue;

    const decided = Boolean(candidate.resolution);
    const adjusted = preferDecided && decided ? result.score * 1.06 : result.score;

    scored.push({
      issue: candidate,
      score: matchScore(adjusted),
      rawScore: result.score,
      reasons: result.reasons,
      strength: result.strength,
      decided,
    });
  }

  scored.sort((x, y) => y.score - x.score || x.issue.key.localeCompare(y.issue.key));
  return scored.slice(0, limit);
}

/** Pairwise similarity matrix for duplicate detection (above a threshold). */
export function similarPairs(digests, options = {}) {
  const threshold = options.threshold ?? 0.42;
  const maxPairs = options.maxPairs ?? 40;
  const now = options.now ?? DEFAULT_NOW();
  const index = buildIndex(digests);

  const pairs = [];
  for (let i = 0; i < digests.length; i += 1) {
    for (let j = i + 1; j < digests.length; j += 1) {
      // Placeholder issues ("Task 1", "Task 2") carry too few terms to mean
      // anything; clustering them would be noise on the dashboard.
      const aTokens = (index.terms.get(digests[i].key) ?? []).length;
      const bTokens = (index.terms.get(digests[j].key) ?? []).length;
      if (Math.min(aTokens, bTokens) < 6) continue;

      const result = scorePair(digests[i], digests[j], index, { now });
      if (result.score >= threshold) {
        pairs.push({
          a: digests[i].key,
          b: digests[j].key,
          score: result.score,
          reasons: result.reasons,
        });
      }
    }
  }

  pairs.sort((x, y) => y.score - x.score);
  return pairs.slice(0, maxPairs);
}

export const __testing = { WEIGHTS };
