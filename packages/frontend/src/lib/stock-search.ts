/** The fields the stock search looks at. */
export interface Searchable {
  symbol: string;
  displaySymbol: string;
  company: string;
  aliases: string;
}

// Words that appear in almost every company name and say nothing about which company is meant.
const FILLER = new Set(['LTD', 'LIMITED', 'THE', 'CO', 'COMPANY', 'AND', 'OF', 'INC', 'CORP', 'PVT']);

const words = (text: string): string[] =>
  text
    .toUpperCase()
    .replace(/[^A-Z0-9&]+/g, ' ')
    .split(' ')
    .filter(Boolean);

/** Levenshtein distance capped at 2 (we only care whether it is 0, 1 or more). */
function distance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 1) return 2;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j += 1) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      rowMin = Math.min(rowMin, cur[j]);
    }
    if (rowMin > 1) return 2;
    prev = cur;
  }
  return prev[b.length];
}

/** A typed word matches a name word when it starts it, or (for 4+ letters) starts it with one typo. */
function wordMatches(term: string, word: string, fuzzy: boolean): boolean {
  if (word.startsWith(term)) return true;
  // Typos are allowed after the first letter only: "waree" may mean Waaree, never Career or Saree.
  if (!fuzzy || term.length < 4 || term[0] !== word[0]) return false;
  // Compare against the word's start at the same length, one shorter and one longer (missing/extra letter).
  return [term.length - 1, term.length, term.length + 1].some(
    (n) => n > 0 && n <= word.length && distance(term, word.slice(0, n)) <= 1
  );
}

/**
 * Finds stocks for a search box. Ranked: exact symbol, symbol prefix, plain substring
 * (symbol, company, BSE code), every typed word starting a word of the name, then the same
 * with one typo per word ("waree energies" finds Waaree Energies). Spaces and filler words
 * such as "Ltd" are ignored, so "waare energies", "WAAREEENER" and "energies waaree" all match.
 */
interface Prepared {
  sym: string;
  company: string;
  aliases: string;
  /** Words of the company name, symbol and aliases; the first company word and the symbol come first. */
  words: string[];
  /** Words that identify the stock most strongly: the symbol and the first word of the company name. */
  lead: string[];
}

// Searching runs on every keystroke over ~5,000 stocks, so each stock's words are split once.
const prepared = new WeakMap<Searchable, Prepared>();
function prepare(s: Searchable): Prepared {
  let p = prepared.get(s);
  if (!p) {
    const sym = s.displaySymbol.toUpperCase();
    const companyWords = words(s.company).filter((w) => !FILLER.has(w));
    p = {
      sym,
      company: s.company.toUpperCase(),
      aliases: s.aliases.toUpperCase(),
      words: [...new Set([...companyWords, ...words(sym), ...words(s.symbol), ...words(s.aliases)])],
      lead: [sym, ...companyWords.slice(0, 1)],
    };
    prepared.set(s, p);
  }
  return p;
}

export function searchStocks<T extends Searchable>(stocks: T[], query: string, max = 8): T[] {
  const q = query.trim().toUpperCase();
  if (!q) return [];
  const compact = q.replace(/[^A-Z0-9&]/g, '');
  const terms = words(q).filter((t) => !FILLER.has(t));
  const exact: T[] = [];
  const prefix: T[] = [];
  const contains: T[] = [];
  const wordStarts: T[] = [];
  const unmatched: T[] = [];

  for (const s of stocks) {
    const p = prepare(s);
    if (compact && p.sym === compact) exact.push(s);
    else if (compact && p.sym.startsWith(compact)) prefix.push(s);
    else if (p.sym.includes(q) || p.company.includes(q) || p.aliases.includes(q)) contains.push(s);
    else if (terms.length && terms.every((t) => p.words.some((w) => w.startsWith(t)))) wordStarts.push(s);
    else if (terms.length) unmatched.push(s);
  }
  // Among symbol prefixes the shortest symbol is the likeliest ("SBI" -> SBIN before SBICARD).
  prefix.sort((a, b) => a.displaySymbol.length - b.displaySymbol.length);
  // Among name matches, names that start with the query come first ("infosys" -> Infosys before HCL Infosystems).
  contains.sort((a, b) => Number(!prepare(a).company.startsWith(q)) - Number(!prepare(b).company.startsWith(q)));
  const found = [...exact, ...prefix, ...contains, ...wordStarts];
  if (found.length >= max || !terms.some((t) => t.length >= 4)) return found.slice(0, max);

  // Nothing (or too little) matched as typed: allow one typo per word, best-identifying matches first.
  const typo = unmatched
    .filter((s) => terms.every((t) => prepare(s).words.some((w) => wordMatches(t, w, true))))
    .map((s) => ({ s, lead: terms.some((t) => prepare(s).lead.some((w) => wordMatches(t, w, true))) ? 0 : 1 }))
    .sort((a, b) => a.lead - b.lead || a.s.displaySymbol.length - b.s.displaySymbol.length)
    .map((x) => x.s);
  return [...found, ...typo].slice(0, max);
}
