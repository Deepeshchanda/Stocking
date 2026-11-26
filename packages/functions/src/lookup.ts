/**
 * Stock lookup and top-picks history, read from files the `stockking_stock_lookup` and
 * `stockking_daily_screener` notebooks write to the Lakehouse. Every value is mapped field by
 * field into bounded, typed shapes so the browser never receives raw provider output.
 */
import { LAKEHOUSE_ID, num, rows, str, strList, WORKSPACE_ID, type Raw } from './screener.js';

const FILES = `https://onelake.dfs.fabric.microsoft.com/${WORKSPACE_ID}/${LAKEHOUSE_ID}/Files/reports`;
/** The stock lookup runs as LOOKUP_PARTS notebooks in parallel; each writes stocks/_index_<n>.json. */
export const LOOKUP_PARTS = 4;
export const stockIndexPartUrl = (part: number): string => `${FILES}/stocks/_index_${part}.json`;
/** Search list from the earlier single-notebook version, used until the parts exist. */
export const STOCK_INDEX_URL = `${FILES}/stocks/_index.json`;
export const TOP_PICKS_URL = `${FILES}/top_picks.json`;
export const stockUrl = (symbol: string): string => `${FILES}/stocks/${encodeURIComponent(symbol)}.json`;
/** NSE symbol (MCX) or a BSE-only Yahoo ticker (NSE.BO). */
export const STOCK_SYMBOL = /^[A-Z0-9&-]{1,20}(\.BO)?$/;

// ---- Search index ------------------------------------------------------------------------

export interface StockIndexEntry {
  /** Lookup id: the NSE symbol, or TICKER.BO for a BSE-only stock. */
  symbol: string;
  /** Symbol to show, without the .BO suffix. */
  displaySymbol: string;
  /** NSE or BSE. */
  exchange: string;
  company: string;
  industry: string;
  bias: string;
  /** Buy, Wait for a pullback, Avoid, … */
  verdict: string;
  /** buy, wait, neutral or sell. */
  tone: string;
  price: number | null;
  changePct: number | null;
  /** Latest quarterly results read: Positive, Mixed, Negative, Not enough history, No data or Not applicable (ETF). */
  results: string;
  isEtf: boolean;
  /** Other names to search by (ETF fund name and what it tracks). */
  aliases: string;
}

export interface StockIndex {
  ok: boolean;
  error: string | null;
  generatedAt: string | null;
  marketBias: string;
  /** How many of the lookup parts were read (a missing part means its notebook has not finished yet). */
  partsLoaded: number;
  partsTotal: number;
  stocks: StockIndexEntry[];
}

export const emptyIndex = (error: string): StockIndex => ({
  ok: false, error, generatedAt: null, marketBias: '', partsLoaded: 0, partsTotal: LOOKUP_PARTS, stocks: [],
});

/** Merges the parts' search lists; the oldest part's time is reported so the age is never understated. */
export function mergeIndexes(parts: StockIndex[], total: number): StockIndex {
  const ok = parts.filter((p) => p.ok);
  if (!ok.length) return emptyIndex(parts[0]?.error ?? 'The stock list is not built yet.');
  const times = ok.map((p) => p.generatedAt).filter((t): t is string => !!t).sort();
  const seen = new Set<string>();
  const stocks = ok.flatMap((p) => p.stocks).filter((s) => (seen.has(s.symbol) ? false : (seen.add(s.symbol), true)));
  stocks.sort((a, b) => a.displaySymbol.localeCompare(b.displaySymbol));
  return { ok: true, error: null, generatedAt: times[0] ?? null, marketBias: ok[0].marketBias, partsLoaded: ok.length, partsTotal: total, stocks };
}

export function mapIndex(raw: Raw): StockIndex {
  return {
    ok: true,
    error: null,
    generatedAt: str(raw.generated_at, 40) || null,
    marketBias: str(raw.market_bias, 30),
    partsLoaded: 1,
    partsTotal: 1,
    stocks: rows(raw.stocks, 8000).map((s) => ({
      symbol: str(s.s, 24),
      displaySymbol: str(s.d, 24) || str(s.s, 24),
      exchange: str(s.x, 4) || 'NSE',
      company: str(s.n, 100),
      industry: str(s.i, 60),
      bias: str(s.b, 30),
      verdict: str(s.v, 40),
      tone: str(s.t, 10),
      price: num(s.p),
      changePct: num(s.c),
      results: str(s.r, 30),
      isEtf: s.e === true,
      aliases: str(s.a, 120),
    })),
  };
}

// ---- One stock's profile ------------------------------------------------------------------

export interface ChartPattern {
  /** K = chart pattern, S = swing setup. */
  rule: string;
  name: string;
  /** bull, bear or neutral. */
  direction: string;
  /** Forming, Breakout, Failed, Active (swing setup) or Info (channel / range). */
  status: string;
  sessionsAgo: number | null;
  /** Trigger line (or the entry for a swing setup). */
  level: number | null;
  /** Measured-move target. */
  target: number | null;
  /** Price that cancels the pattern (or the stop for a swing setup). */
  invalidation: number | null;
  detail: string;
  why: string;
}

export interface TradePlan {
  entry: number | null;
  stop: number | null;
  target1: number | null;
  target2: number | null;
  riskPct: number | null;
  rewardRisk: number | null;
  entryStyle: string;
}

export interface QuarterRow {
  quarterEnd: string;
  label: string;
  revenueCr: number | null;
  operatingProfitCr: number | null;
  netProfitCr: number | null;
  ebitdaCr: number | null;
  eps: number | null;
  netMarginPct: number | null;
}

export interface ResultsHeadline {
  title: string;
  source: string;
  link: string;
  published: string;
  /** Positive, Negative or Neutral (keyword read of the headline). */
  sentiment: string;
}

export interface StockProfile {
  ok: boolean;
  /** Short, safe reason when ok is false. */
  error: string | null;
  symbol: string;
  displaySymbol: string;
  /** NSE or BSE (BSE-only stocks). */
  exchange: string;
  /** BSE scrip code for BSE-only stocks. */
  bseCode: string;
  company: string;
  industry: string;
  inFno: boolean;
  lotSize: number | null;
  inNifty50: boolean;
  inNifty500: boolean;
  isEtf: boolean;
  /** Date of the last daily bar used. */
  asOf: string | null;
  generatedAt: string | null;
  marketBias: string;
  price: {
    close: number | null;
    changePct: number | null;
    ret1w: number | null;
    ret1m: number | null;
    ret3m: number | null;
    ret6m: number | null;
    ret1y: number | null;
    high52w: number | null;
    low52w: number | null;
    pctFrom52wHigh: number | null;
    pctFrom52wLow: number | null;
  };
  technicals: {
    rsi: number | null;
    adx: number | null;
    macd: number | null;
    atr: number | null;
    sma20: number | null;
    sma50: number | null;
    sma200: number | null;
    volRatio: number | null;
    supertrend: string;
    tradedValueCr: number | null;
  };
  score: { bull: number | null; bear: number | null; net: number | null; bias: string };
  verdict: { action: string; tone: string; headline: string; newBuyers: string; holders: string };
  upside: {
    target1: number | null;
    target1Pct: number | null;
    target2: number | null;
    target2Pct: number | null;
    stop: number | null;
    stopPct: number | null;
    high52w: number | null;
    high52wPct: number | null;
    pattern: string;
    patternTarget: number | null;
    patternTargetPct: number | null;
  };
  levels: {
    long: TradePlan;
    short: TradePlan;
    pivot: number | null;
    r1: number | null;
    r2: number | null;
    s1: number | null;
    s2: number | null;
    high20d: number | null;
    low20d: number | null;
    swingHigh: number | null;
    swingLow: number | null;
    /** up or down: the direction of the last swing leg. */
    swingLeg: string;
    fib382: number | null;
    fib50: number | null;
    fib618: number | null;
    /** Where the price sits between the last swing low (0%) and swing high (100%). */
    positionPct: number | null;
  };
  patterns: ChartPattern[];
  swingSetups: ChartPattern[];
  candles: Array<{ name: string; direction: string; why: string }>;
  bullish: string[];
  bearish: string[];
  notes: string[];
  extended: string[];
  crashed: string[];
  results: { sentiment: string; score: number | null; latestQuarter: string; points: string[]; quarters: QuarterRow[] };
  resultsNews: ResultsHeadline[];
  /** Mostly positive, Mostly negative, Mixed or No recent headlines. */
  resultsNewsTone: string;
}

const obj = (value: unknown): Raw => (typeof value === 'object' && value !== null ? (value as Raw) : {});

const plan = (value: unknown): TradePlan => {
  const p = obj(value);
  return {
    entry: num(p.entry), stop: num(p.stop), target1: num(p.target1), target2: num(p.target2),
    riskPct: num(p.risk_pct), rewardRisk: num(p.reward_risk), entryStyle: str(p.entry_style, 30),
  };
};

const pattern = (p: Raw): ChartPattern => ({
  rule: str(p.rule, 2),
  name: str(p.name, 60),
  direction: str(p.direction, 10),
  status: str(p.status, 12),
  sessionsAgo: num(p.sessions_ago),
  level: num(p.level),
  target: num(p.target),
  invalidation: num(p.invalidation),
  detail: str(p.detail, 300),
  why: str(p.why, 400),
});

export function emptyProfile(symbol: string, error: string): StockProfile {
  return mapProfile({ symbol }, [], error);
}

export function mapProfile(raw: Raw, news: ResultsHeadline[], error: string | null = null): StockProfile {
  const price = obj(raw.price);
  const tech = obj(raw.technicals);
  const score = obj(raw.score);
  const verdict = obj(raw.verdict);
  const up = obj(raw.upside);
  const lv = obj(raw.levels);
  const res = obj(raw.results);
  const pos = news.filter((n) => n.sentiment === 'Positive').length;
  const neg = news.filter((n) => n.sentiment === 'Negative').length;
  return {
    ok: error === null,
    error,
    symbol: str(raw.symbol, 24),
    displaySymbol: str(raw.display_symbol, 24) || str(raw.symbol, 24),
    exchange: str(raw.exchange, 4) || 'NSE',
    bseCode: str(raw.bse_code, 10),
    company: str(raw.company, 100),
    industry: str(raw.industry, 60),
    inFno: raw.in_fno === true,
    lotSize: num(raw.lot_size),
    inNifty50: raw.in_nifty50 === true,
    inNifty500: raw.in_nifty500 === true,
    isEtf: raw.is_etf === true,
    asOf: str(raw.as_of, 20) || null,
    generatedAt: str(raw.generated_at, 40) || null,
    marketBias: str(raw.market_bias, 30),
    price: {
      close: num(price.close), changePct: num(price.change_pct), ret1w: num(price.ret_1w), ret1m: num(price.ret_1m),
      ret3m: num(price.ret_3m), ret6m: num(price.ret_6m), ret1y: num(price.ret_1y), high52w: num(price.high_52w),
      low52w: num(price.low_52w), pctFrom52wHigh: num(price.pct_from_52w_high), pctFrom52wLow: num(price.pct_from_52w_low),
    },
    technicals: {
      rsi: num(tech.rsi), adx: num(tech.adx), macd: num(tech.macd), atr: num(tech.atr), sma20: num(tech.sma20),
      sma50: num(tech.sma50), sma200: num(tech.sma200), volRatio: num(tech.vol_ratio), supertrend: str(tech.supertrend, 10),
      tradedValueCr: num(tech.traded_value_cr),
    },
    score: { bull: num(score.bull), bear: num(score.bear), net: num(score.net), bias: str(score.bias, 30) },
    verdict: {
      action: str(verdict.action, 40), tone: str(verdict.tone, 10), headline: str(verdict.headline, 400),
      newBuyers: str(verdict.new_buyers, 400), holders: str(verdict.holders, 300),
    },
    upside: {
      target1: num(up.target1), target1Pct: num(up.target1_pct), target2: num(up.target2), target2Pct: num(up.target2_pct),
      stop: num(up.stop), stopPct: num(up.stop_pct), high52w: num(up.high_52w), high52wPct: num(up.high_52w_pct),
      pattern: str(up.pattern, 60), patternTarget: num(up.pattern_target), patternTargetPct: num(up.pattern_target_pct),
    },
    levels: {
      long: plan(lv.long), short: plan(lv.short), pivot: num(lv.pivot), r1: num(lv.r1), r2: num(lv.r2), s1: num(lv.s1),
      s2: num(lv.s2), high20d: num(lv.high_20d), low20d: num(lv.low_20d), swingHigh: num(lv.swing_high),
      swingLow: num(lv.swing_low), swingLeg: str(lv.leg, 6), fib382: num(lv.fib_382), fib50: num(lv.fib_50),
      fib618: num(lv.fib_618), positionPct: num(lv.position_pct),
    },
    patterns: rows(raw.patterns, 12).map(pattern),
    swingSetups: rows(raw.swing_setups, 8).map(pattern),
    candles: rows(raw.candles, 8).map((c) => ({ name: str(c.name, 40), direction: str(c.direction, 10), why: str(c.why, 200) })),
    bullish: strList(raw.bullish, 20),
    bearish: strList(raw.bearish, 20),
    notes: strList(raw.notes, 12),
    extended: strList(raw.extended, 6),
    crashed: strList(raw.crashed, 6),
    results: {
      sentiment: str(res.sentiment, 30) || 'No data',
      score: num(res.score),
      latestQuarter: str(res.latest_quarter, 60),
      points: strList(res.points, 8),
      quarters: rows(res.quarters, 8).map((q) => ({
        quarterEnd: str(q.quarter_end, 12), label: str(q.label, 40), revenueCr: num(q.revenue_cr),
        operatingProfitCr: num(q.operating_profit_cr), netProfitCr: num(q.net_profit_cr), ebitdaCr: num(q.ebitda_cr),
        eps: num(q.eps), netMarginPct: num(q.net_margin_pct),
      })),
    },
    resultsNews: news,
    resultsNewsTone: news.length === 0 ? 'No recent headlines' : pos > neg ? 'Mostly positive' : neg > pos ? 'Mostly negative' : 'Mixed',
  };
}

// ---- Results headlines (Google News RSS, read live for the searched stock) ---------------

const POSITIVE = /\b(surges?|jumps?|rall(y|ies)|gains?|record|beats?|upgrades?|profit (rises|up|jumps|grows)|growth|grows|rises|soars?|strong|robust|outperforms?|raises?|higher|up \d)/i;
const NEGATIVE = /\b(falls?|slumps?|plunges?|drops?|downgrades?|loss|misses?|declines?|dips?|weak|tumbles?|crash(es)?|lower|down \d|cuts?|disappoints?|probe|penalty)/i;

export function headlineSentiment(title: string): string {
  const p = POSITIVE.test(title);
  const n = NEGATIVE.test(title);
  return p && !n ? 'Positive' : n && !p ? 'Negative' : 'Neutral';
}

const decode = (value: string): string =>
  value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();

const tag = (item: string, name: string): string => decode(item.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`))?.[1] ?? '');

/** Words that identify the company in a headline: its NSE symbol and the first two words of its name. */
export function companyKeys(symbol: string, company: string): string[] {
  const words = company.replace(/\b(ltd|limited|india)\b\.?/gi, '').split(/\s+/).filter(Boolean);
  const keys = [symbol.toLowerCase()];
  if (words.length >= 2) keys.push(`${words[0]} ${words[1]}`.toLowerCase());
  else if (words[0] && words[0].length >= 5) keys.push(words[0].toLowerCase());
  return keys.filter((k) => k.length >= 3);
}

/** Parses an RSS feed and keeps only headlines that name the company. */
export function parseResultsFeed(xml: string, keys: string[], max = 6): ResultsHeadline[] {
  const out: ResultsHeadline[] = [];
  for (const match of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const item = match[1];
    const title = tag(item, 'title').slice(0, 300);
    const lower = title.toLowerCase();
    if (!title || !keys.some((k) => lower.includes(k))) continue;
    const link = tag(item, 'link');
    out.push({
      title,
      source: tag(item, 'source').slice(0, 80),
      link: /^https:\/\//.test(link) ? link.slice(0, 600) : '',
      published: tag(item, 'pubDate').slice(0, 60),
      sentiment: headlineSentiment(title),
    });
    if (out.length >= max) break;
  }
  return out;
}

export async function fetchResultsNews(symbol: string, company: string): Promise<ResultsHeadline[]> {
  const name = company.replace(/\b(ltd|limited)\b\.?/gi, '').trim() || symbol;
  const q = encodeURIComponent(`${name} quarterly results when:120d`);
  try {
    const response = await fetch(`https://news.google.com/rss/search?q=${q}&hl=en-IN&gl=IN&ceid=IN:en`, {
      headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/rss+xml,text/xml' },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return [];
    return parseResultsFeed(await response.text(), companyKeys(symbol, company));
  } catch {
    return [];
  }
}

// ---- Top picks history ----------------------------------------------------------------------

export interface TopPickRecord {
  symbol: string;
  company: string;
  sector: string;
  setup: string;
  entryStyle: string;
  firstSuggestedAt: string;
  lastSuggestedAt: string;
  /** Number of scans that listed it. */
  timesSuggested: number | null;
  /** Number of different days that listed it. */
  daysSuggested: number | null;
  stillTopPick: boolean;
  priceAtSuggestion: number | null;
  entry: number | null;
  stop: number | null;
  target1: number | null;
  target2: number | null;
  /** Open, Not triggered, Target 1 hit, Target 2 hit, Stop hit or No price data. */
  status: string;
  /** Close at the last scan. */
  current: number | null;
  changeSinceSuggestionPct: number | null;
  gainFromEntryPct: number | null;
  bestMovePct: number | null;
  worstMovePct: number | null;
  progressToT1Pct: number | null;
  closedOn: string | null;
  biasNow: string;
  scoreNow: number | null;
  rsiNow: number | null;
  stretchedNow: string;
  reasons: string[];
}

export interface TopPicksHistory {
  ok: boolean;
  error: string | null;
  generatedAt: string | null;
  /** Time of the oldest stored top pick. */
  since: string | null;
  rows: TopPickRecord[];
}

export const emptyTopPicks = (error: string): TopPicksHistory => ({ ok: false, error, generatedAt: null, since: null, rows: [] });

export function mapTopPicks(raw: Raw): TopPicksHistory {
  return {
    ok: true,
    error: null,
    generatedAt: str(raw.generated_at, 40) || null,
    since: str(raw.since, 40) || null,
    rows: rows(raw.rows, 200).map((r) => ({
      symbol: str(r.symbol, 20),
      company: str(r.company, 100),
      sector: str(r.sector, 40),
      setup: str(r.setup, 80),
      entryStyle: str(r.entry_style, 30),
      firstSuggestedAt: str(r.first_suggested_at, 40),
      lastSuggestedAt: str(r.last_suggested_at, 40),
      timesSuggested: num(r.times_suggested),
      daysSuggested: num(r.days_suggested),
      stillTopPick: r.still_top_pick === true,
      priceAtSuggestion: num(r.price_at_suggestion),
      entry: num(r.entry),
      stop: num(r.stop),
      target1: num(r.target1),
      target2: num(r.target2),
      status: str(r.status, 20),
      current: num(r.current),
      changeSinceSuggestionPct: num(r.change_since_suggestion_pct),
      gainFromEntryPct: num(r.gain_from_entry_pct),
      bestMovePct: num(r.best_move_pct),
      worstMovePct: num(r.worst_move_pct),
      progressToT1Pct: num(r.progress_to_t1_pct),
      closedOn: str(r.closed_on, 20) || null,
      biasNow: str(r.bias_now, 30),
      scoreNow: num(r.score_now),
      rsiNow: num(r.rsi_now),
      stretchedNow: str(r.stretched_now, 200),
      reasons: strList(r.reasons, 3),
    })),
  };
}
