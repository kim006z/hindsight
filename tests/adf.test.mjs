import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { adfLinks, adfToText, normalizeText } from '../src/core/adf.mjs';

const doc = {
  type: 'doc',
  version: 1,
  content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'Retries fail after the provider times out.' }] },
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'See ' },
        { type: 'text', text: 'the incident', marks: [{ type: 'link', attrs: { href: 'https://x.atlassian.net/browse/NRTH-101' } }] },
        { type: 'text', text: ' for context.' },
      ],
    },
    {
      type: 'bulletList',
      content: [
        { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'first' }] }] },
        { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'second' }] }] },
      ],
    },
  ],
};

describe('adfToText', () => {
  it('flattens paragraphs and lists', () => {
    const text = adfToText(doc);
    assert.match(text, /Retries fail/);
    assert.match(text, /first/);
    assert.match(text, /second/);
  });

  it('keeps block separation as newlines', () => {
    const text = adfToText(doc);
    assert.ok(text.includes('\n'));
  });

  it('renders mentions', () => {
    const text = adfToText({
      type: 'paragraph',
      content: [{ type: 'mention', attrs: { text: '@Mina Park' } }],
    });
    assert.match(text, /@Mina Park/);
  });

  it('renders hard breaks', () => {
    const text = adfToText({ type: 'paragraph', content: [{ type: 'text', text: 'a' }, { type: 'hardBreak' }, { type: 'text', text: 'b' }] });
    assert.match(text, /a\nb/);
  });

  it('returns a plain string unchanged', () => {
    assert.equal(adfToText('already text'), 'already text');
  });

  it('returns empty string for null', () => {
    assert.equal(adfToText(null), '');
  });
});

describe('adfLinks', () => {
  it('collects link marks', () => {
    const links = adfLinks(doc);
    assert.deepEqual(links, ['https://x.atlassian.net/browse/NRTH-101']);
  });

  it('collects inline card urls', () => {
    const links = adfLinks({ type: 'inlineCard', attrs: { url: 'https://example.com/a' } });
    assert.deepEqual(links, ['https://example.com/a']);
  });

  it('deduplicates repeated urls', () => {
    const links = adfLinks([
      { type: 'inlineCard', attrs: { url: 'https://a' } },
      { type: 'inlineCard', attrs: { url: 'https://a' } },
    ]);
    assert.equal(links.length, 1);
  });
});

describe('normalizeText', () => {
  it('collapses whitespace and blank lines', () => {
    assert.equal(normalizeText('a   b\n\n\n\nc'), 'a b\n\nc');
  });

  it('removes zero width spaces', () => {
    assert.equal(normalizeText('a\u200bb'), 'ab');
  });
});
