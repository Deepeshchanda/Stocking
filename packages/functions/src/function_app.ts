import {
  AudienceType,
  UserDataFunctions,
  type RayfinContext,
} from '@microsoft/fabric-user-data-functions';

import {
  ACCURACY_URL,
  emptyAccuracy,
  emptyReport,
  FABRIC_API,
  httpError,
  mapAccuracy,
  mapJob,
  mapReport,
  METALS_URL,
  NOTEBOOKS,
  REPORT_URL,
  runFailure,
  SECTORS_URL,
  summariseRun,
  WORKSPACE_ID,
  type AccuracyReport,
  type NotebookJob,
  type ScreenerReport,
  type ScreenerRun,
} from './screener.js';

import {
  emptyIndex,
  emptyProfile,
  emptyTopPicks,
  fetchResultsNews,
  LOOKUP_PARTS,
  mapIndex,
  mergeIndexes,
  mapProfile,
  mapTopPicks,
  STOCK_INDEX_URL,
  STOCK_SYMBOL,
  stockIndexPartUrl,
  stockUrl,
  TOP_PICKS_URL,
  type StockIndex,
  type StockProfile,
  type TopPicksHistory,
} from './lookup.js';

import { askDataAgent, type AgentAnswer } from './data-agent.js';

const udf = new UserDataFunctions();

/** Asks the StockKing Data Agent (Fabric data agent over stockking_lh) a plain-English question. */
udf.func(
  'askStockKing',
  async (
    question: string,
    ctx: RayfinContext<Record<string, unknown>, AudienceType.Fabric>
  ): Promise<AgentAnswer> => askDataAgent(ctx.Tokens.Fabric, typeof question === 'string' ? question : ''),
  []
);

const JOB_ID_PATTERN = /^[0-9a-f-]{36}$/i;

/** Latest Nifty / F&O screener report from the stocking_lh Lakehouse. */
udf.func(
  'getScreener',
  async (
    ctx: RayfinContext<Record<string, unknown>, AudienceType.Storage>
  ): Promise<ScreenerReport> => {
    const headers = { Authorization: `Bearer ${ctx.Tokens.Storage}` };
    // Each notebook writes its own file; read all three together and merge them.
    const readOptional = async (url: string): Promise<Record<string, unknown> | null> => {
      try {
        const res = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
        return res.ok ? ((await res.json()) as Record<string, unknown>) : null;
      } catch {
        return null;
      }
    };
    try {
      const [response, sectors, metals] = await Promise.all([
        fetch(REPORT_URL, { headers, signal: AbortSignal.timeout(15000) }),
        readOptional(SECTORS_URL),
        readOptional(METALS_URL),
      ]);
      if (response.status === 404) {
        return emptyReport('No screener report yet. Press Refresh to run the screener.');
      }
      if (!response.ok) return emptyReport(httpError('OneLake', response.status));
      const raw = (await response.json()) as Record<string, unknown>;
      if (sectors) raw.sectors = sectors.sectors;
      if (metals) raw.metals = metals;
      return mapReport(raw);
    } catch (error) {
      console.error('getScreener failed', error instanceof Error ? error.name : 'unknown');
      return emptyReport('Could not read the screener report from the Lakehouse.');
    }
  },
  []
);

/** Track record: how every past pick did against its original entry, stop and targets. */
udf.func(
  'getAccuracy',
  async (
    ctx: RayfinContext<Record<string, unknown>, AudienceType.Storage>
  ): Promise<AccuracyReport> => {
    try {
      const response = await fetch(ACCURACY_URL, {
        headers: { Authorization: `Bearer ${ctx.Tokens.Storage}` },
        signal: AbortSignal.timeout(15000),
      });
      if (response.status === 404) {
        return emptyAccuracy('No track record yet. It is created by the next screener scan.');
      }
      if (!response.ok) return emptyAccuracy(httpError('OneLake', response.status));
      return mapAccuracy((await response.json()) as Record<string, unknown>);
    } catch (error) {
      console.error('getAccuracy failed', error instanceof Error ? error.name : 'unknown');
      return emptyAccuracy('Could not read the track record from the Lakehouse.');
    }
  },
  []
);

/** Search list for the stock lookup page: every stock and ETF the lookup notebook profiled. */
udf.func(
  'getStockIndex',
  async (
    ctx: RayfinContext<Record<string, unknown>, AudienceType.Storage>
  ): Promise<StockIndex> => {
    const headers = { Authorization: `Bearer ${ctx.Tokens.Storage}` };
    const read = async (url: string): Promise<StockIndex> => {
      const response = await fetch(url, { headers, signal: AbortSignal.timeout(20000) });
      if (response.status === 404) {
        return emptyIndex('The stock list is not built yet. Press Refresh to run the stock lookup notebooks.');
      }
      if (!response.ok) return emptyIndex(httpError('OneLake', response.status));
      return mapIndex((await response.json()) as Record<string, unknown>);
    };
    try {
      // Each lookup part writes its own slice; read them together and merge. A part that times out
      // or fails is retried once, because a missing part silently drops about a quarter of all stocks.
      const readPart = async (part: number): Promise<StockIndex> => {
        const first = await read(stockIndexPartUrl(part)).catch(() => emptyIndex('Part unavailable.'));
        return first.ok ? first : read(stockIndexPartUrl(part)).catch(() => emptyIndex('Part unavailable.'));
      };
      const parts = await Promise.all(Array.from({ length: LOOKUP_PARTS }, (_, i) => readPart(i + 1)));
      const merged = mergeIndexes(parts, LOOKUP_PARTS);
      return merged.ok ? merged : await read(STOCK_INDEX_URL);
    } catch (error) {
      console.error('getStockIndex failed', error instanceof Error ? error.name : 'unknown');
      return emptyIndex('Could not read the stock list from the Lakehouse.');
    }
  },
  []
);

/** Everything about one stock: patterns, verdict, levels, quarterly results and results headlines. */
udf.func(
  'getStockProfile',
  async (
    symbol: string,
    ctx: RayfinContext<Record<string, unknown>, AudienceType.Storage>
  ): Promise<StockProfile> => {
    const sym = symbol.trim().toUpperCase().replace(/\.NS$/, '');
    if (!STOCK_SYMBOL.test(sym)) return emptyProfile(sym, 'Not a valid NSE symbol.');
    try {
      const response = await fetch(stockUrl(sym), {
        headers: { Authorization: `Bearer ${ctx.Tokens.Storage}` },
        signal: AbortSignal.timeout(15000),
      });
      if (response.status === 404) {
        return emptyProfile(sym, `${sym} is not covered. The lookup covers stocks and ETFs traded on NSE and BSE.`);
      }
      if (!response.ok) return emptyProfile(sym, httpError('OneLake', response.status));
      const raw = (await response.json()) as Record<string, unknown>;
      // ETFs don't report results, so there are no results headlines to look for.
      const news = raw.is_etf === true ? [] : await fetchResultsNews(sym, typeof raw.company === 'string' ? raw.company : sym);
      return mapProfile(raw, news);
    } catch (error) {
      console.error('getStockProfile failed', error instanceof Error ? error.name : 'unknown');
      return emptyProfile(sym, 'Could not read this stock from the Lakehouse.');
    }
  },
  []
);

/** Every stored Top pick (last 45 days), graded from the day it was first suggested. */
udf.func(
  'getTopPicksHistory',
  async (
    ctx: RayfinContext<Record<string, unknown>, AudienceType.Storage>
  ): Promise<TopPicksHistory> => {
    try {
      const response = await fetch(TOP_PICKS_URL, {
        headers: { Authorization: `Bearer ${ctx.Tokens.Storage}` },
        signal: AbortSignal.timeout(15000),
      });
      if (response.status === 404) {
        return emptyTopPicks('No stored top picks yet. They are saved by the next screener scan.');
      }
      if (!response.ok) return emptyTopPicks(httpError('OneLake', response.status));
      return mapTopPicks((await response.json()) as Record<string, unknown>);
    } catch (error) {
      console.error('getTopPicksHistory failed', error instanceof Error ? error.name : 'unknown');
      return emptyTopPicks('Could not read the top picks history from the Lakehouse.');
    }
  },
  []
);

/** Starts every screener notebook at once (stocks/F&O/news, sectors, gold & silver, stock lookup). */
udf.func(
  'runScreener',
  async (
    ctx: RayfinContext<Record<string, unknown>, AudienceType.Fabric>
  ): Promise<ScreenerRun> => {
    const headers = { Authorization: `Bearer ${ctx.Tokens.Fabric}` };
    try {
      const jobs = await Promise.all(
        NOTEBOOKS.map(async (nb): Promise<NotebookJob> => {
          const base = `${FABRIC_API}/workspaces/${WORKSPACE_ID}/items/${nb.id}/jobs/instances`;
          const start = await fetch(`${base}?jobType=RunNotebook`, { method: 'POST', headers, signal: AbortSignal.timeout(20000) });
          if (start.status !== 202 && !start.ok) {
            return { notebook: nb.key, label: nb.label, jobId: null, status: 'Failed', failureReason: httpError('Fabric', start.status) };
          }
          let jobId = (start.headers.get('location') ?? '').split('/').pop() ?? '';
          if (!JOB_ID_PATTERN.test(jobId)) {
            // Fall back to the newest run when the Location header is not exposed.
            const latest = await fetch(base, { headers, signal: AbortSignal.timeout(15000) });
            const body = latest.ok ? ((await latest.json()) as { value?: Array<{ id?: string }> }) : {};
            jobId = body.value?.[0]?.id ?? '';
          }
          return JOB_ID_PATTERN.test(jobId)
            ? { notebook: nb.key, label: nb.label, jobId, status: 'NotStarted', failureReason: null }
            : { notebook: nb.key, label: nb.label, jobId: null, status: 'Failed', failureReason: 'run id was not returned' };
        })
      );
      return summariseRun(jobs);
    } catch (error) {
      console.error('runScreener failed', error instanceof Error ? error.name : 'unknown');
      return runFailure('Could not start the screener notebooks.');
    }
  },
  []
);

/**
 * Status of a refresh. `jobs` holds "notebook:jobId" tokens returned by runScreener,
 * e.g. "sectors:1234…"; notebook keys map to fixed notebook ids on the server.
 */
udf.func(
  'getScreenerRun',
  async (
    jobs: string[],
    ctx: RayfinContext<Record<string, unknown>, AudienceType.Fabric>
  ): Promise<ScreenerRun> => {
    const headers = { Authorization: `Bearer ${ctx.Tokens.Fabric}` };
    try {
      const states = await Promise.all(
        jobs.slice(0, NOTEBOOKS.length).map(async (token): Promise<NotebookJob> => {
          const [key, jobId = ''] = token.split(':');
          const nb = NOTEBOOKS.find((n) => n.key === key);
          if (!nb || !JOB_ID_PATTERN.test(jobId)) {
            return { notebook: key ?? '', label: key ?? 'Unknown', jobId: null, status: 'Failed', failureReason: 'invalid run id' };
          }
          const response = await fetch(`${FABRIC_API}/workspaces/${WORKSPACE_ID}/items/${nb.id}/jobs/instances/${jobId}`, {
            headers,
            signal: AbortSignal.timeout(15000),
          });
          if (!response.ok) {
            return { notebook: nb.key, label: nb.label, jobId, status: 'Failed', failureReason: httpError('Fabric', response.status) };
          }
          return mapJob(nb.key, nb.label, (await response.json()) as Record<string, unknown>);
        })
      );
      return summariseRun(states);
    } catch (error) {
      console.error('getScreenerRun failed', error instanceof Error ? error.name : 'unknown');
      return runFailure('Could not check the screener run.');
    }
  },
  []
);

/** One ticker's refresh result. Prices are whole cents. */
export interface QuoteResult {
  symbol: string;
  ok: boolean;
  /** Short, safe reason when ok is false. */
  error: string | null;
  priceCents: number | null;
  prevCloseCents: number | null;
  /** Highest close of the 20 sessions before the latest one. */
  high20Cents: number | null;
  /** True when the latest price is above that 20-session closing high. */
  breakout: boolean;
  /** Up to 30 recent daily closes, oldest first, in cents. */
  closesCents: number[];
  /** ISO time of the latest data point. */
  asOf: string | null;
}

const MAX_SYMBOLS = 20;
const SYMBOL_PATTERN = /^[A-Z0-9.&\-^]{1,24}$/;
const TIMEOUT_MS = 8000;

function failure(symbol: string, error: string): QuoteResult {
  return {
    symbol,
    ok: false,
    error,
    priceCents: null,
    prevCloseCents: null,
    high20Cents: null,
    breakout: false,
    closesCents: [],
    asOf: null,
  };
}

const toCents = (value: number): number => Math.round(value * 100);

async function fetchQuote(symbol: string): Promise<QuoteResult> {
  if (!SYMBOL_PATTERN.test(symbol)) {
    return failure(symbol, 'Not a valid ticker symbol.');
  }

  const url =
    'https://query1.finance.yahoo.com/v8/finance/chart/' +
    `${encodeURIComponent(symbol)}?range=2mo&interval=1d`;

  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      return failure(
        symbol,
        response.status === 404
          ? 'Ticker not found.'
          : `Quote provider returned ${response.status}.`
      );
    }

    const body = (await response.json()) as {
      chart?: {
        result?: Array<{
          timestamp?: number[];
          indicators?: { quote?: Array<{ close?: Array<number | null> }> };
        }> | null;
      };
    };
    const result = body.chart?.result?.[0];
    const timestamps = result?.timestamp ?? [];
    const rawCloses = result?.indicators?.quote?.[0]?.close ?? [];

    const points: Array<{ t: number; close: number }> = [];
    rawCloses.forEach((close, index) => {
      const t = timestamps[index];
      if (typeof close === 'number' && Number.isFinite(close) && t) {
        points.push({ t, close });
      }
    });
    if (points.length < 2) {
      return failure(symbol, 'Not enough price history.');
    }

    const latest = points[points.length - 1];
    const previous = points[points.length - 2];
    const prior20 = points.slice(-21, -1).map((point) => point.close);
    const high20 = Math.max(...prior20);

    return {
      symbol,
      ok: true,
      error: null,
      priceCents: toCents(latest.close),
      prevCloseCents: toCents(previous.close),
      high20Cents: toCents(high20),
      breakout: latest.close > high20,
      closesCents: points.slice(-30).map((point) => toCents(point.close)),
      asOf: new Date(latest.t * 1000).toISOString(),
    };
  } catch (error) {
    const timedOut = error instanceof Error && error.name === 'TimeoutError';
    return failure(
      symbol,
      timedOut ? 'Quote provider timed out.' : 'Could not reach quote provider.'
    );
  }
}

/** One point on a price chart. */
export interface PricePoint {
  /** ISO time of the bar. */
  t: string;
  close: number;
}

export interface PriceHistory {
  ok: boolean;
  error: string | null;
  ticker: string;
  /** 1D, 1W, 1M, 6M, 1Y, YTD or 5Y. */
  range: string;
  currency: string | null;
  points: PricePoint[];
  changePct: number | null;
  high: number | null;
  low: number | null;
  /** First date available in this range (shows when history is shorter than asked). */
  since: string | null;
}

const RANGES: Record<string, { range: string; interval: string }> = {
  '1D': { range: '1d', interval: '5m' },
  '1W': { range: '5d', interval: '30m' },
  '1M': { range: '1mo', interval: '1d' },
  '6M': { range: '6mo', interval: '1d' },
  '1Y': { range: '1y', interval: '1d' },
  YTD: { range: 'ytd', interval: '1d' },
  '5Y': { range: '5y', interval: '1wk' },
};
const CHART_TICKER = /^[A-Z0-9.&=^-]{1,24}$/;

const historyFailure = (ticker: string, range: string, error: string): PriceHistory => ({
  ok: false, error, ticker, range, currency: null, points: [], changePct: null, high: null, low: null, since: null,
});

/** Price history for charts (free Yahoo data). Ticker is a Yahoo symbol, e.g. TATAGOLD.NS or GC=F. */
udf.func(
  'getPriceHistory',
  async (ticker: string, range: string): Promise<PriceHistory> => {
    const symbol = ticker.trim().toUpperCase();
    const spec = RANGES[range];
    if (!CHART_TICKER.test(symbol)) return historyFailure(symbol, range, 'Not a valid ticker.');
    if (!spec) return historyFailure(symbol, range, 'Unknown range.');
    try {
      const response = await fetch(
        `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=${spec.range}&interval=${spec.interval}`,
        { headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS) }
      );
      if (!response.ok) return historyFailure(symbol, range, `Price provider returned ${response.status}.`);
      const body = (await response.json()) as {
        chart?: { result?: Array<{
          meta?: { currency?: string; chartPreviousClose?: number };
          timestamp?: number[];
          indicators?: { quote?: Array<{ close?: Array<number | null> }> };
        }> | null };
      };
      const result = body.chart?.result?.[0];
      const times = result?.timestamp ?? [];
      const closes = result?.indicators?.quote?.[0]?.close ?? [];
      const points: PricePoint[] = [];
      closes.forEach((close, i) => {
        if (typeof close === 'number' && Number.isFinite(close) && times[i]) {
          points.push({ t: new Date(times[i] * 1000).toISOString(), close: Math.round(close * 100) / 100 });
        }
      });
      if (points.length < 2) return historyFailure(symbol, range, 'Not enough price history for this range.');
      // For 1D the move is measured from the previous session's close, like a quote screen.
      const base = range === '1D' && typeof result?.meta?.chartPreviousClose === 'number'
        ? result.meta.chartPreviousClose
        : points[0].close;
      const last = points[points.length - 1].close;
      const values = points.map((p) => p.close);
      return {
        ok: true,
        error: null,
        ticker: symbol,
        range,
        currency: result?.meta?.currency ?? null,
        points: points.slice(-400),
        changePct: base ? Math.round(((last - base) / base) * 10000) / 100 : null,
        high: Math.max(...values),
        low: Math.min(...values),
        since: points[0].t,
      };
    } catch (error) {
      const timedOut = error instanceof Error && error.name === 'TimeoutError';
      return historyFailure(symbol, range, timedOut ? 'Price provider timed out.' : 'Could not reach price provider.');
    }
  },
  []
);

/** NSE F&O lot size for one symbol. */
export interface LotSize {
  /** Symbol as given, e.g. "UNIONBANK.NS" or "UNIONBANK". */
  symbol: string;
  /** Shares per F&O contract, or null when the stock is not in NSE's F&O segment. */
  lot: number | null;
  /** Contract month the lot size applies to, e.g. "NOV-26". */
  contractMonth: string | null;
  inFno: boolean;
}

const LOT_FILE = 'https://nsearchives.nseindia.com/content/fo/fo_mktlots.csv';
const LOT_CACHE_MS = 6 * 60 * 60 * 1000;
let lotCache: { at: number; month: string | null; lots: Map<string, number> } | null = null;

/** Reads NSE's public lot-size file (cached for six hours). */
async function loadLots(): Promise<{ month: string | null; lots: Map<string, number> }> {
  if (lotCache && Date.now() - lotCache.at < LOT_CACHE_MS) return lotCache;
  const response = await fetch(LOT_FILE, {
    headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'text/csv,*/*' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`NSE lot file returned ${response.status}`);
  const lines = (await response.text()).split(/\r?\n/).map((line) => line.split(',').map((cell) => cell.trim()));
  const month = lines[0]?.[2] || null;
  const lots = new Map<string, number>();
  for (const cells of lines.slice(1)) {
    const symbol = cells[1]?.toUpperCase();
    if (!symbol || symbol === 'SYMBOL') continue;
    const lot = cells.slice(2).map(Number).find((n) => Number.isInteger(n) && n > 0);
    if (lot) lots.set(symbol, lot);
  }
  lotCache = { at: Date.now(), month, lots };
  return lotCache;
}

/** F&O lot sizes for watchlist symbols (".NS" suffix optional; ^NSEI and ^NSEBANK map to the indices). */
udf.func(
  'getLotSizes',
  async (symbols: string[]): Promise<LotSize[]> => {
    const unique = [...new Set(symbols.map((s) => s.trim().toUpperCase()))].filter(Boolean).slice(0, 60);
    const { month, lots } = await loadLots();
    return unique.map((symbol) => {
      const nse = symbol === '^NSEI' ? 'NIFTY' : symbol === '^NSEBANK' ? 'BANKNIFTY' : symbol.replace(/\.NS$/, '');
      const lot = lots.get(nse) ?? null;
      return { symbol, lot, contractMonth: lot ? month : null, inFno: lot !== null };
    });
  },
  []
);

/** Live (exchange-delayed) price for one NSE symbol. */
export interface LiveQuote {
  /** NSE symbol as given, e.g. "OBEROIRLTY" or "NIFTY". */
  symbol: string;
  ok: boolean;
  error: string | null;
  price: number | null;
  previousClose: number | null;
  /** % change against the previous session's close. */
  changePct: number | null;
  /** ISO time of the last trade the provider reported. */
  asOf: string | null;
}

const NSE_SYMBOL_PATTERN = /^[A-Z0-9&\-]{1,20}(\.BO)?$/;
const MAX_LIVE = 40;

function liveFailure(symbol: string, error: string): LiveQuote {
  return { symbol, ok: false, error, price: null, previousClose: null, changePct: null, asOf: null };
}

async function fetchLive(symbol: string): Promise<LiveQuote> {
  if (!NSE_SYMBOL_PATTERN.test(symbol)) return liveFailure(symbol, 'Not a valid NSE symbol.');
  // BSE-only stocks arrive as Yahoo BSE tickers (NSE.BO); everything else is an NSE symbol.
  const ticker = symbol === 'NIFTY' ? '^NSEI' : symbol === 'BANKNIFTY' ? '^NSEBANK' : symbol.endsWith('.BO') ? symbol : `${symbol}.NS`;
  try {
    const response = await fetch(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?range=1d&interval=5m`,
      { headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS) }
    );
    if (!response.ok) {
      return liveFailure(symbol, response.status === 404 ? 'Symbol not found.' : `Quote provider returned ${response.status}.`);
    }
    const body = (await response.json()) as {
      chart?: { result?: Array<{ meta?: { regularMarketPrice?: number; chartPreviousClose?: number; regularMarketTime?: number } }> | null };
    };
    const meta = body.chart?.result?.[0]?.meta;
    const price = typeof meta?.regularMarketPrice === 'number' ? meta.regularMarketPrice : null;
    const prev = typeof meta?.chartPreviousClose === 'number' ? meta.chartPreviousClose : null;
    if (price === null) return liveFailure(symbol, 'No live price available.');
    return {
      symbol,
      ok: true,
      error: null,
      price: Math.round(price * 100) / 100,
      previousClose: prev === null ? null : Math.round(prev * 100) / 100,
      changePct: prev ? Math.round(((price - prev) / prev) * 10000) / 100 : null,
      asOf: meta?.regularMarketTime ? new Date(meta.regularMarketTime * 1000).toISOString() : null,
    };
  } catch (error) {
    const timedOut = error instanceof Error && error.name === 'TimeoutError';
    return liveFailure(symbol, timedOut ? 'Quote provider timed out.' : 'Could not reach quote provider.');
  }
}

/** Live prices and today's change for NSE symbols (free Yahoo data, exchange-delayed). */
udf.func(
  'getLiveQuotes',
  async (symbols: string[]): Promise<LiveQuote[]> => {
    const unique = [...new Set(symbols.map((s) => s.trim().toUpperCase()))]
      .filter((s) => s.length > 0)
      .slice(0, MAX_LIVE);
    const results: LiveQuote[] = [];
    for (let i = 0; i < unique.length; i += 8) {
      results.push(...(await Promise.all(unique.slice(i, i + 8).map(fetchLive))));
    }
    return results;
  },
  []
);

/**
 * Pulls live daily prices (free Yahoo chart data) for the given tickers.
 * Invalid or unavailable tickers come back as ok:false rather than failing
 * the whole refresh.
 */
udf.func(
  'refreshMarket',
  async (symbols: string[]): Promise<QuoteResult[]> => {
    const unique = [
      ...new Set(symbols.map((symbol) => symbol.trim().toUpperCase())),
    ]
      .filter((symbol) => symbol.length > 0)
      .slice(0, MAX_SYMBOLS);
    return Promise.all(unique.map(fetchQuote));
  },
  []
);
