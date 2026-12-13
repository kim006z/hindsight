/**
 * Tokenising and TF-IDF vector maths for the similarity engine.
 *
 * The engine compares Jira issues that may be written in English, Korean, or a
 * mix of both. It stays dependency free on purpose: the same code runs inside
 * the Forge function, in the browser bundle, and in the Node test runner.
 */

const EN_STOPWORDS = `a about above after again against all am an and any are aren't as at be because been before being below between both but by
can cannot could couldn't did didn't do does doesn't doing don't down during each few for from further had hadn't has hasn't have haven't having he
her here hers herself him himself his how i if in into is isn't it its itself just let's me more most mustn't my myself no nor not of off on once
only or other ought our ours ourselves out over own same shan't she should shouldn't so some such than that the their theirs them themselves then
there these they this those through to too under until up very was wasn't we were weren't what when where which while who whom why with won't would
wouldn't you your yours yourself yourselves it's i'm we're they're that's there's also will can't able want wants need needs get got make made
use used using one two three new now still even just like much many way thing things issue issues ticket tickets jira please thanks thank
`;

const KO_STOPWORDS = `그리고 그러나 하지만 또한 때문에 위해서 대한 대해 있는 있다 없다 한다 합니다 했습니다 입니다 이거 저거 그것 이것 저것 우리 저희 그들 때 경우 부분 것 수 등 및
하면서 되다 된다 됩니다 하다 한다 하세요 해주세요 부탁드립니다 감사합니다 안녕하세요 관련 관련된 통해서 통해 이번 다음 지금 현재 정도 위하여 위해
작업 이슈 에픽 스토리 하위 진행 완료 테스트 확인 수정 추가 내용 기능 사항 요청 문제`
  .split(/\s+/)
  .filter(Boolean);

const STOPWORDS = new Set([
  ...EN_STOPWORDS.split(/\s+/)
    .map((word) => word.trim().toLowerCase())
    .filter(Boolean),
  ...KO_STOPWORDS.map((word) => word.toLowerCase()),
]);

const HANGUL = /[\u3131-\u318e\uac00-\ud7a3]/;

/**
 * Split text into comparable terms.
 *
 * Latin words are lowercased and possessive/plural endings are trimmed. Korean
 * tokens are kept whole and are additionally expanded into syllable bigrams so
 * that "결제" and "결제는" still meet each other. Bigrams are prefixed with "#"
 * to keep them out of the way of real words in the output.
 *
 * @param {string} text
 * @returns {string[]}
 */
export function tokenize(text) {
  const cleaned = String(text ?? '')
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[\u200b]/g, ' ')
    .replace(/[^0-9a-z\u3131-\u318e\uac00-\ud7a3'\s-]/g, ' ');

  const raw = cleaned.split(/[\s\-_/]+/).filter(Boolean);
  const terms = [];

  for (const token of raw) {
    const word = token.replace(/'s$/, '').replace(/s'$/, '');
    if (word.length < 2) continue;
    if (STOPWORDS.has(word)) continue;

    terms.push(word);

    if (HANGUL.test(word) && word.length >= 3) {
      const syllables = [...word];
      for (let i = 0; i < syllables.length - 1; i += 1) {
        terms.push(`#${syllables[i]}${syllables[i + 1]}`);
      }
    }
  }

  return terms;
}

/**
 * Term frequency map, optionally length normalised.
 * @param {string[]} terms
 * @returns {Map<string, number>}
 */
export function termFrequency(terms) {
  const counts = new Map();
  for (const term of terms) {
    counts.set(term, (counts.get(term) ?? 0) + 1);
  }
  return counts;
}

/**
 * Inverse document frequency for a corpus of term lists.
 * Uses the smoothed form ln((N + 1) / (df + 1)) + 1.
 * @param {string[][]} documents
 * @returns {Map<string, number>}
 */
export function inverseDocumentFrequency(documents) {
  const df = new Map();
  for (const doc of documents) {
    for (const term of new Set(doc)) {
      df.set(term, (df.get(term) ?? 0) + 1);
    }
  }
  const total = documents.length;
  const idf = new Map();
  for (const [term, count] of df) {
    idf.set(term, Math.log((total + 1) / (count + 1)) + 1);
  }
  return idf;
}

/**
 * L2-normalised TF-IDF vector for the given terms.
 * @param {string[]} terms
 * @param {Map<string, number>} idf
 * @returns {Map<string, number>}
 */
export function tfidfVector(terms, idf) {
  const tf = termFrequency(terms);
  const vector = new Map();
  let norm = 0;

  for (const [term, count] of tf) {
    const weight = count * (idf.get(term) ?? 1);
    vector.set(term, weight);
    norm += weight * weight;
  }

  const length = Math.sqrt(norm);
  if (length > 0) {
    for (const [term, weight] of vector) {
      vector.set(term, weight / length);
    }
  }
  return vector;
}

/**
 * Cosine similarity of two L2-normalised vectors.
 * @param {Map<string, number>} a
 * @param {Map<string, number>} b
 * @returns {number} 0..1
 */
export function cosine(a, b) {
  if (!a || !b || a.size === 0 || b.size === 0) return 0;
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  let dot = 0;
  for (const [term, weight] of small) {
    const other = large.get(term);
    if (other) dot += weight * other;
  }
  return Math.max(0, Math.min(1, dot));
}

/**
 * Terms shared by two term lists, ordered by how rare they are.
 * @param {string[]} termsA
 * @param {string[]} termsB
 * @param {Map<string, number>} idf
 * @param {number} limit
 * @returns {string[]}
 */
export function sharedTerms(termsA, termsB, idf, limit = 4) {
  const setB = new Set(termsB);
  const shared = [...new Set(termsA)].filter(
    (term) => setB.has(term) && !term.startsWith('#'),
  );
  shared.sort((x, y) => (idf.get(y) ?? 1) - (idf.get(x) ?? 1) || y.length - x.length);
  return shared.slice(0, limit);
}

/** Exposed for tests and for building a stable stopword list view. */
export const __testing = { STOPWORDS };
