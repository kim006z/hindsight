/**
 * Presentation helpers shared by the panel and the project page.
 * Kept pure so they can be unit tested without a DOM.
 */

/** "3 days ago" style label with a Korean fallback-free, locale-neutral wording. */
export function relativeTime(iso, now = Date.now()) {
  if (!iso) return 'unknown';
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return 'unknown';
  const seconds = Math.max(0, Math.round((now - then) / 1000));
  if (seconds < 60) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.round(days / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.round(months / 12)}y ago`;
}

/** 0.427 -> "43%" */
export function percent(value, digits = 0) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return '0%';
  return `${(numeric * 100).toFixed(digits)}%`;
}

/** Visual meta for each decision kind. */
export const KIND_META = {
  decision: { label: 'Decided', tone: 'blue', glyph: '✓' },
  reversal: { label: 'Reversed', tone: 'purple', glyph: '↺' },
  declined: { label: 'Declined', tone: 'red', glyph: '⊘' },
  constraint: { label: 'Constraint', tone: 'grey', glyph: '!' },
};

export function kindMeta(kind) {
  return KIND_META[kind] ?? { label: 'Note', tone: 'grey', glyph: '·' };
}

/** Visual meta for the issue-panel signal. */
export const SIGNAL_META = {
  redecision: { tone: 'amber', label: 'Already decided', glyph: '◆' },
  'decided-before': { tone: 'blue', label: 'Prior decision', glyph: '◆' },
  duplicate: { tone: 'purple', label: 'Possible duplicate', glyph: '⧉' },
  related: { tone: 'grey', label: 'Related history', glyph: '≡' },
  fresh: { tone: 'green', label: 'New ground', glyph: '✦' },
};

export function signalMeta(kind) {
  return SIGNAL_META[kind] ?? SIGNAL_META.related;
}

/** Initials for the people chips: "Mina Park" -> "MP". */
export function initials(name) {
  const parts = String(name ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/** Short date for the ledger: "12 Aug". */
export function shortDate(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

/** Group decisions by issue key, preserving the newest first. */
export function groupByIssue(decisions = []) {
  const map = new Map();
  for (const decision of decisions) {
    if (!map.has(decision.issueKey)) map.set(decision.issueKey, []);
    map.get(decision.issueKey).push(decision);
  }
  return map;
}
