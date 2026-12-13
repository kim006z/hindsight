/**
 * Atlassian Document Format (ADF) helpers.
 *
 * Jira returns rich text (descriptions, comments) as an ADF tree. Hindsight only
 * needs the readable text plus the links that appear inside it, so these
 * functions walk the tree once and flatten it. They are intentionally free of
 * any Forge import so they can be unit tested in plain Node.
 */

const BLOCK_TYPES = new Set([
  'paragraph',
  'heading',
  'blockquote',
  'codeBlock',
  'listItem',
  'bulletList',
  'orderedList',
  'panel',
  'rule',
  'mediaSingle',
  'table',
  'tableRow',
]);

/**
 * Flatten an ADF document into plain text.
 * Block level nodes are separated by a newline so sentence splitting works.
 * @param {unknown} doc
 * @returns {string}
 */
export function adfToText(doc) {
  if (doc == null) return '';
  if (typeof doc === 'string') return doc;
  if (Array.isArray(doc)) return doc.map(adfToText).join('\n');
  if (typeof doc !== 'object') return '';

  const node = /** @type {any} */ (doc);

  if (node.type === 'text') return typeof node.text === 'string' ? node.text : '';
  if (node.type === 'hardBreak') return '\n';
  if (node.type === 'mention') return `@${node.attrs?.text ?? node.attrs?.displayName ?? ''}`;
  if (node.type === 'emoji') return node.attrs?.text ?? '';
  if (node.type === 'inlineCard' || node.type === 'blockCard') {
    return node.attrs?.url ? ` ${node.attrs.url} ` : '';
  }
  if (node.type === 'media') return '[attachment]';

  const content = Array.isArray(node.content) ? node.content : [];
  const inner = content.map(adfToText).join('');

  if (BLOCK_TYPES.has(node.type)) return `\n${inner}\n`;
  return inner;
}

/**
 * Collect every URL referenced inside an ADF document (inline cards, links).
 * @param {unknown} doc
 * @returns {string[]}
 */
export function adfLinks(doc) {
  const found = new Set();

  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    const attrs = node.attrs ?? {};
    if (typeof attrs.url === 'string') found.add(attrs.url);
    if (node.type === 'text' && Array.isArray(node.marks)) {
      for (const mark of node.marks) {
        if (mark?.attrs?.href) found.add(mark.attrs.href);
      }
    }
    if (Array.isArray(node.content)) node.content.forEach(walk);
  };

  walk(doc);
  return [...found];
}

/**
 * Normalise text for comparison: collapse whitespace and strip zero width marks.
 * @param {string} text
 * @returns {string}
 */
export function normalizeText(text) {
  return String(text ?? '')
    .replace(/\u200b/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
