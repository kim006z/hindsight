/**
 * Project level insight builders: duplicate clusters, knowledge concentration
 * and context debt. These answer questions a single issue panel cannot:
 * where has the team already said the same thing twice, where does knowledge
 * live in one head, and which issues will cost someone an afternoon to pick up.
 */

import { similarPairs } from './similarity.mjs';

/**
 * Group issues that are near-duplicates of each other (transitively).
 *
 * @param {object[]} digests
 * @param {{threshold?: number, now?: number, maxClusters?: number}} [options]
 * @returns {Array<{id: string, keys: string[], size: number, topScore: number, members: object[], pairs: object[]}>}
 */
export function buildDuplicateClusters(digests = [], options = {}) {
  const threshold = options.threshold ?? 0.42;
  const maxClusters = options.maxClusters ?? 12;

  const pairs = similarPairs(digests, { threshold, now: options.now, maxPairs: 200 });
  if (pairs.length === 0) return [];

  const parent = new Map(digests.map((digest) => [digest.key, digest.key]));
  const find = (key) => {
    let current = key;
    while (parent.get(current) !== current) {
      parent.set(current, parent.get(parent.get(current)));
      current = parent.get(current);
    }
    return current;
  };
  const union = (a, b) => {
    const rootA = find(a);
    const rootB = find(b);
    if (rootA !== rootB) parent.set(rootB, rootA);
  };

  for (const pair of pairs) union(pair.a, pair.b);

  const groups = new Map();
  for (const digest of digests) {
    const root = find(digest.key);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(digest.key);
  }

  const byKey = new Map(digests.map((digest) => [digest.key, digest]));
  const clusters = [];

  for (const [root, keys] of groups) {
    if (keys.length < 2) continue;
    const memberPairs = pairs.filter((pair) => keys.includes(pair.a) && keys.includes(pair.b));
    const topScore = memberPairs.reduce((max, pair) => Math.max(max, pair.score), 0);
    clusters.push({
      id: root,
      keys: keys.sort(),
      size: keys.length,
      topScore: Math.round(topScore * 1000) / 1000,
      members: keys.map((key) => byKey.get(key)).filter(Boolean),
      pairs: memberPairs.slice(0, 6),
    });
  }

  clusters.sort((a, b) => b.size - a.size || b.topScore - a.topScore);
  return clusters.slice(0, maxClusters);
}

/**
 * Who actually knows each component.
 *
 * @param {object[]} digests issues with `components` and `commenters`
 * @returns {Array<{component: string, issues: number, contributors: Array<{name: string, issues: number}>, concentration: number, busFactorRisk: boolean}>}
 */
export function buildKnowledgeMap(digests = []) {
  const byComponent = new Map();

  for (const digest of digests) {
    // Team managed projects often skip components entirely, so fall back to the
    // primary label - still a usable ownership boundary, and better than a
    // single "(no component)" bucket.
    const components =
      (digest.components ?? []).length > 0
        ? digest.components
        : (digest.labels ?? []).length > 0
          ? [`label: ${digest.labels[0]}`]
          : ['(no component)'];
    for (const component of components) {
      if (!byComponent.has(component)) byComponent.set(component, { issues: 0, people: new Map() });
      const entry = byComponent.get(component);
      entry.issues += 1;
      for (const person of new Set(digest.commenters ?? [])) {
        entry.people.set(person, (entry.people.get(person) ?? 0) + 1);
      }
      for (const person of [digest.assignee, digest.reporter].filter(Boolean)) {
        entry.people.set(person, (entry.people.get(person) ?? 0) + 0.5);
      }
    }
  }

  const rows = [];
  for (const [component, entry] of byComponent) {
    const contributors = [...entry.people.entries()]
      .map(([name, weight]) => ({ name, issues: Math.round(weight * 10) / 10 }))
      .sort((a, b) => b.issues - a.issues);

    const total = contributors.reduce((sum, person) => sum + person.issues, 0);
    const top = contributors[0];
    const concentration = total > 0 && top ? top.issues / total : 0;

    rows.push({
      component,
      issues: entry.issues,
      contributors: contributors.slice(0, 5),
      concentration: Math.round(concentration * 100) / 100,
      busFactorRisk: contributors.length <= 1 || concentration >= 0.7,
    });
  }

  rows.sort((a, b) => b.issues - a.issues);
  return rows;
}

/**
 * Context debt per issue: how much a newcomer would have to reconstruct.
 *
 * @param {object[]} digests
 * @param {{now?: number, limit?: number}} [options]
 * @returns {Array<{key: string, summary: string, score: number, reasons: string[]}>}
 */
export function buildContextGaps(digests = [], options = {}) {
  const now = options.now ?? Date.now();
  const limit = options.limit ?? 12;
  const rows = [];

  for (const digest of digests) {
    const reasons = [];
    let score = 0;

    const text = String(digest.text ?? '').trim();
    if (text.length < 40) {
      score += 0.3;
      reasons.push('thin description');
    }
    if ((digest.labels ?? []).length === 0) {
      score += 0.12;
      reasons.push('no labels');
    }
    if ((digest.components ?? []).length === 0) {
      score += 0.12;
      reasons.push('no component');
    }
    if ((digest.links ?? 0) === 0) {
      score += 0.16;
      reasons.push('no links');
    }
    if ((digest.commentCount ?? 0) === 0) {
      score += 0.18;
      reasons.push('no discussion');
    }
    if (digest.statusCategory === 'indeterminate' && digest.updated) {
      const days = (now - Date.parse(digest.updated)) / 86_400_000;
      if (days >= 30) {
        score += 0.16;
        reasons.push(`in progress ${Math.round(days)}d`);
      }
    }

    if (score > 0) {
      rows.push({
        key: digest.key,
        summary: digest.summary ?? '',
        score: Math.round(Math.min(1, score) * 100) / 100,
        reasons,
      });
    }
  }

  rows.sort((a, b) => b.score - a.score);
  return rows.slice(0, limit);
}

/**
 * Headline numbers for the overview tab.
 * @param {object[]} digests
 * @param {object[]} allDecisions
 * @param {object[]} clusters
 * @param {object[]} knowledge
 */
export function summarize(digests = [], allDecisions = [], clusters = [], knowledge = []) {
  const decided = digests.filter((digest) => digest.resolution).length;
  return {
    issues: digests.length,
    decided,
    decisions: allDecisions.length,
    reversals: allDecisions.filter((decision) => decision.kind === 'reversal').length,
    duplicateClusters: clusters.length,
    duplicateIssues: clusters.reduce((sum, cluster) => sum + cluster.size, 0),
    atRiskComponents: knowledge.filter((row) => row.busFactorRisk && row.issues > 1).length,
    components: knowledge.length,
    contextCoverage:
      digests.length === 0
        ? 0
        : Math.round(
            (digests.filter(
              (digest) => (digest.labels ?? []).length > 0 && String(digest.text ?? '').length >= 40,
            ).length /
              digests.length) *
              100,
          ),
  };
}
