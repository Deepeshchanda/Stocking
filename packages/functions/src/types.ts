/**
 * Function schema types for RayfinClient.
 *
 * AUTO-GENERATED — do not edit manually.
 * Re-generated automatically when function source files change.
 *
 * If this file is not updating automatically, run:
 *   rayfin dev functions apply
 *
 * The schema is a closed object type: only the function names listed
 * below are accepted by RayfinClient.functions.<name>.invoke(...).
 * Adding, renaming, or changing the signature of a udf.func() call
 * regenerates this file and surfaces type errors at every consumer.
 *
 * IMPORTANT: This file must NOT import any Node.js packages — it is
 * resolved by the frontend app's TypeScript compiler.
 */

export type AppFunctionsSchema = {
  askStockKing: {
    input: { question: string };
    output: { ok: boolean; error: null | string; question: string; answer: string; seconds: null | number };
  };
  getScreener: {
    input: Record<string, never>;
    output: { ok: boolean; error: null | string; runAt: null | string; analysed: null | number; failed: null | number; expiry: null | string; baseline: null | string; indices: { name: string; close: null | number; changePct: null | number; ret1m: null | number; rsi: null | number; adx: null | number; bias: string; netScore: null | number; support1: null | number; support2: null | number; resistance1: null | number; resistance2: null | number; high52w: null | number; low52w: null | number; bullishReasons: string[]; bearishReasons: string[]; notes: string[]; overboughtReasons: string; vix: null | number; vixState: string; breadthAbove50: null | number; breadthAbove200: null | number; advancers: null | number; decliners: null | number }[]; ideas: { side: string; rank: number; symbol: string; company: string; bias: string; netScore: null | number; setup: string; close: null | number; entryStyle: string; entry: null | number; stop: null | number; target1: null | number; target2: null | number; riskPct: null | number; rewardRisk: null | number; roomTo52wHighPct: null | number; rsi: null | number; adx: null | number; ret1m: null | number; ret3m: null | number; volRatio: null | number; patterns: string; why: string[]; risks: string[]; againstMarket: boolean; holdingPeriod: string; inFno: boolean; isNew: boolean; firstSuggested: null | string; firstPrice: null | number }[]; fno: { symbol: string; view: string; strategy: string; legs: string; expiry: string; lotSize: null | number; atmStrike: null | number; farStrike: null | number; underlyingEntry: null | number; underlyingStop: null | number; underlyingTarget: null | number; exitRule: string; premium: string; notes: string; why: string }[]; news: { scope: string; symbol: string; title: string; source: string; link: string; published: string; sentiment: string }[]; skipped: { symbol: string; side: string; reason: string }[]; sectors: { name: string; index: string; close: null | number; changePct: null | number; ret1w: null | number; ret1m: null | number; ret3m: null | number; rs1w: null | number; rs1m: null | number; rsi: null | number; adx: null | number; bias: string; score: null | number; outlook: string; members: null | number; measured: null | number; upToday: null | number; above20dma: null | number; memberSymbols: string[]; why: string[]; risks: string[]; leaders: { symbol: string; changePct: null | number }[]; laggards: { symbol: string; changePct: null | number }[]; headlines: { title: string; source: string; link: string; published: string }[]; patterns: string[] }[]; metals: { etfs: { symbol: string; name: string; metal: string; tata: boolean; close: null | number; changePct: null | number; ret1w: null | number; ret1m: null | number; ret3m: null | number; ret1y: null | number; high52w: null | number; low52w: null | number; pctFromHigh: null | number; rsi: null | number; volRatio: null | number; bias: string; score: null | number; why: string[]; risks: string[]; stretched: string; patterns: string[]; entry: null | number; entryStyle: string; stop: null | number; target1: null | number; target2: null | number }[]; drivers: { ticker: string; name: string; close: null | number; changePct: null | number; ret1w: null | number; ret1m: null | number; asOf: string }[]; goldInr10g: null | number; news: { title: string; source: string; link: string; published: string }[] } };
  };
  getAccuracy: {
    input: Record<string, never>;
    output: { ok: boolean; error: null | string; generatedAt: null | string; since: null | string; summary: { side: string; tracked: number; triggered: number; closed: number; wins: number; target2: number; stops: number; open: number; notTriggered: number; hitRatePct: null | number; avgResultPct: null | number; avgWinPct: null | number; avgLossPct: null | number }; bySide: { side: string; tracked: number; triggered: number; closed: number; wins: number; target2: number; stops: number; open: number; notTriggered: number; hitRatePct: null | number; avgResultPct: null | number; avgWinPct: null | number; avgLossPct: null | number }[]; rows: { symbol: string; company: string; side: string; setup: string; suggestedAt: null | string; priceAtSuggestion: null | number; entry: null | number; stop: null | number; target1: null | number; target2: null | number; target1Pct: null | number; status: string; current: null | number; changeSinceSuggestionPct: null | number; gainFromEntryPct: null | number; progressToT1Pct: null | number; bestMovePct: null | number; worstMovePct: null | number; resultPct: null | number; closedOn: null | string; days: null | number; stillSuggested: boolean }[] };
  };
  getStockIndex: {
    input: Record<string, never>;
    output: { ok: boolean; error: null | string; generatedAt: null | string; marketBias: string; partsLoaded: number; partsTotal: number; stocks: { symbol: string; displaySymbol: string; exchange: string; company: string; industry: string; bias: string; verdict: string; tone: string; price: null | number; changePct: null | number; results: string; isEtf: boolean; aliases: string }[] };
  };
  getStockProfile: {
    input: { symbol: string };
    output: { ok: boolean; error: null | string; symbol: string; displaySymbol: string; exchange: string; bseCode: string; company: string; industry: string; inFno: boolean; lotSize: null | number; inNifty50: boolean; inNifty500: boolean; isEtf: boolean; asOf: null | string; generatedAt: null | string; marketBias: string; price: { close: null | number; changePct: null | number; ret1w: null | number; ret1m: null | number; ret3m: null | number; ret6m: null | number; ret1y: null | number; high52w: null | number; low52w: null | number; pctFrom52wHigh: null | number; pctFrom52wLow: null | number }; technicals: { rsi: null | number; adx: null | number; macd: null | number; atr: null | number; sma20: null | number; sma50: null | number; sma200: null | number; volRatio: null | number; supertrend: string; tradedValueCr: null | number }; score: { bull: null | number; bear: null | number; net: null | number; bias: string }; verdict: { action: string; tone: string; headline: string; newBuyers: string; holders: string }; upside: { target1: null | number; target1Pct: null | number; target2: null | number; target2Pct: null | number; stop: null | number; stopPct: null | number; high52w: null | number; high52wPct: null | number; pattern: string; patternTarget: null | number; patternTargetPct: null | number }; levels: { long: { entry: null | number; stop: null | number; target1: null | number; target2: null | number; riskPct: null | number; rewardRisk: null | number; entryStyle: string }; short: { entry: null | number; stop: null | number; target1: null | number; target2: null | number; riskPct: null | number; rewardRisk: null | number; entryStyle: string }; pivot: null | number; r1: null | number; r2: null | number; s1: null | number; s2: null | number; high20d: null | number; low20d: null | number; swingHigh: null | number; swingLow: null | number; swingLeg: string; fib382: null | number; fib50: null | number; fib618: null | number; positionPct: null | number }; patterns: { rule: string; name: string; direction: string; status: string; sessionsAgo: null | number; level: null | number; target: null | number; invalidation: null | number; detail: string; why: string }[]; swingSetups: { rule: string; name: string; direction: string; status: string; sessionsAgo: null | number; level: null | number; target: null | number; invalidation: null | number; detail: string; why: string }[]; candles: { name: string; direction: string; why: string }[]; bullish: string[]; bearish: string[]; notes: string[]; extended: string[]; crashed: string[]; results: { sentiment: string; score: null | number; latestQuarter: string; points: string[]; quarters: { quarterEnd: string; label: string; revenueCr: null | number; operatingProfitCr: null | number; netProfitCr: null | number; ebitdaCr: null | number; eps: null | number; netMarginPct: null | number }[] }; resultsNews: { title: string; source: string; link: string; published: string; sentiment: string }[]; resultsNewsTone: string };
  };
  getTopPicksHistory: {
    input: Record<string, never>;
    output: { ok: boolean; error: null | string; generatedAt: null | string; since: null | string; rows: { symbol: string; company: string; sector: string; setup: string; entryStyle: string; firstSuggestedAt: string; lastSuggestedAt: string; timesSuggested: null | number; daysSuggested: null | number; stillTopPick: boolean; priceAtSuggestion: null | number; entry: null | number; stop: null | number; target1: null | number; target2: null | number; status: string; current: null | number; changeSinceSuggestionPct: null | number; gainFromEntryPct: null | number; bestMovePct: null | number; worstMovePct: null | number; progressToT1Pct: null | number; closedOn: null | string; biasNow: string; scoreNow: null | number; rsiNow: null | number; stretchedNow: string; reasons: string[] }[] };
  };
  runScreener: {
    input: Record<string, never>;
    output: { ok: boolean; error: null | string; jobs: { notebook: string; label: string; jobId: null | string; status: null | string; failureReason: null | string }[]; status: null | string; done: number; total: number; failures: string[] };
  };
  getScreenerRun: {
    input: { jobs: string[] };
    output: { ok: boolean; error: null | string; jobs: { notebook: string; label: string; jobId: null | string; status: null | string; failureReason: null | string }[]; status: null | string; done: number; total: number; failures: string[] };
  };
  getPriceHistory: {
    input: { ticker: string; range: string };
    output: { ok: boolean; error: null | string; ticker: string; range: string; currency: null | string; points: { t: string; close: number }[]; changePct: null | number; high: null | number; low: null | number; since: null | string };
  };
  getLotSizes: {
    input: { symbols: string[] };
    output: { symbol: string; lot: null | number; contractMonth: null | string; inFno: boolean }[];
  };
  getLiveQuotes: {
    input: { symbols: string[] };
    output: { symbol: string; ok: boolean; error: null | string; price: null | number; previousClose: null | number; changePct: null | number; asOf: null | string }[];
  };
  refreshMarket: {
    input: { symbols: string[] };
    output: { symbol: string; ok: boolean; error: null | string; priceCents: null | number; prevCloseCents: null | number; high20Cents: null | number; breakout: boolean; closesCents: number[]; asOf: null | string }[];
  };
};
