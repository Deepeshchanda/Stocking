/**
 * Reads the daily screener report written by the `stockking_daily_screener`
 * Fabric notebook into the `stockking_lh` Lakehouse, and starts or checks
 * notebook runs. Values are mapped field by field into bounded, typed shapes so
 * the browser never receives raw provider output.
 */

// "Data Agent 001" workspace, Deepesh folder (moved from the trial workspace 445dd513-… on 3 Dec 2026).
export const WORKSPACE_ID = '5e8a9802-264f-4727-bc9a-c60f77977ca9';
export const LAKEHOUSE_ID = '83a39935-9055-4cdf-8e00-edbfa95f5474';
/** The notebooks a refresh runs in parallel; each writes its own report file. */
export const NOTEBOOKS = [
  { key: 'main', label: 'Stocks, F&O and news', id: '29a15a82-7b32-42bb-bcca-aee36e068a21' },
  { key: 'sectors', label: 'Sector outlook', id: '39d606f8-609c-4cd2-a5d7-74130dd4f5f5' },
  { key: 'metals', label: 'Gold & Silver', id: '64c3b905-f0e7-4b24-be40-3f8b25fe35b2' },
  // The stock lookup is split into four parts that run at the same time (see notebooks/build_notebooks.py).
  { key: 'lookup1', label: 'Stock lookup 1/4', id: '6473a8e6-a0ad-4af6-bf58-dd32557e8861' },
  { key: 'lookup2', label: 'Stock lookup 2/4', id: 'd4cc507f-5fcc-44f4-9068-01376a74e1d9' },
  { key: 'lookup3', label: 'Stock lookup 3/4', id: '6a8d3bd8-1544-4771-9b29-948ebddcb3ca' },
  { key: 'lookup4', label: 'Stock lookup 4/4', id: 'fb2b4b18-9c9a-4d13-9076-5777bcb38e1d' },
] as const;

export const ACCURACY_URL =
  `https://onelake.dfs.fabric.microsoft.com/${WORKSPACE_ID}/${LAKEHOUSE_ID}` +
  '/Files/reports/accuracy.json';
export const REPORT_URL =
  `https://onelake.dfs.fabric.microsoft.com/${WORKSPACE_ID}/${LAKEHOUSE_ID}` +
  '/Files/reports/latest.json';
export const SECTORS_URL =
  `https://onelake.dfs.fabric.microsoft.com/${WORKSPACE_ID}/${LAKEHOUSE_ID}` +
  '/Files/reports/sectors.json';
export const METALS_URL =
  `https://onelake.dfs.fabric.microsoft.com/${WORKSPACE_ID}/${LAKEHOUSE_ID}` +
  '/Files/reports/metals.json';
export const FABRIC_API = 'https://api.fabric.microsoft.com/v1';

export interface IndexSnapshot {
  name: string;
  close: number | null;
  changePct: number | null;
  ret1m: number | null;
  rsi: number | null;
  adx: number | null;
  bias: string;
  netScore: number | null;
  support1: number | null;
  support2: number | null;
  resistance1: number | null;
  resistance2: number | null;
  high52w: number | null;
  low52w: number | null;
  bullishReasons: string[];
  bearishReasons: string[];
  notes: string[];
  overboughtReasons: string;
  vix: number | null;
  vixState: string;
  breadthAbove50: number | null;
  breadthAbove200: number | null;
  advancers: number | null;
  decliners: number | null;
}

export interface TradeIdea {
  side: string;
  rank: number;
  symbol: string;
  company: string;
  bias: string;
  netScore: number | null;
  setup: string;
  close: number | null;
  entryStyle: string;
  entry: number | null;
  stop: number | null;
  target1: number | null;
  target2: number | null;
  riskPct: number | null;
  rewardRisk: number | null;
  roomTo52wHighPct: number | null;
  rsi: number | null;
  adx: number | null;
  ret1m: number | null;
  ret3m: number | null;
  volRatio: number | null;
  patterns: string;
  why: string[];
  risks: string[];
  againstMarket: boolean;
  holdingPeriod: string;
  inFno: boolean;
  /** Not in the baseline scan's picks. */
  isNew: boolean;
  /** ISO time this pick was first suggested by any scan. */
  firstSuggested: string | null;
  /** Scan close when the idea was first suggested (null for reports written before this was added). */
  firstPrice: number | null;
}

export interface FnoIdea {
  symbol: string;
  view: string;
  strategy: string;
  legs: string;
  expiry: string;
  lotSize: number | null;
  atmStrike: number | null;
  farStrike: number | null;
  /** Levels on the underlying stock the option trade is built around. */
  underlyingEntry: number | null;
  underlyingStop: number | null;
  underlyingTarget: number | null;
  exitRule: string;
  premium: string;
  notes: string;
  why: string;
}

export interface NewsItem {
  scope: string;
  symbol: string;
  title: string;
  source: string;
  link: string;
  published: string;
  sentiment: string;
}

export interface SkippedIdea {
  symbol: string;
  side: string;
  reason: string;
}

export interface Mover {
  symbol: string;
  changePct: number | null;
}

export interface Headline {
  title: string;
  source: string;
  link: string;
  published: string;
}

/** Rule-based read of one NSE sector index. */
export interface SectorOutlook {
  name: string;
  index: string;
  close: number | null;
  changePct: number | null;
  ret1w: number | null;
  ret1m: number | null;
  ret3m: number | null;
  /** Sector return minus Nifty return, in points. */
  rs1w: number | null;
  rs1m: number | null;
  rsi: number | null;
  adx: number | null;
  bias: string;
  score: number | null;
  /** Strong setup, Building strength, Mixed, Under pressure (optionally "(stretched)"). */
  outlook: string;
  members: number | null;
  measured: number | null;
  upToday: number | null;
  above20dma: number | null;
  /** NSE symbols in the sector index (official constituent list). */
  memberSymbols: string[];
  why: string[];
  risks: string[];
  leaders: Mover[];
  laggards: Mover[];
  headlines: Headline[];
  /** Chart patterns and swing setups found on the sector index (rule book K and S). */
  patterns: string[];
}

export interface MetalEtf {
  symbol: string;
  name: string;
  metal: string;
  tata: boolean;
  close: number | null;
  changePct: number | null;
  ret1w: number | null;
  ret1m: number | null;
  ret3m: number | null;
  ret1y: number | null;
  high52w: number | null;
  low52w: number | null;
  pctFromHigh: number | null;
  rsi: number | null;
  volRatio: number | null;
  bias: string;
  score: number | null;
  why: string[];
  risks: string[];
  stretched: string;
  /** Chart patterns and swing setups found on the ETF (rule book K and S). */
  patterns: string[];
  entry: number | null;
  entryStyle: string;
  stop: number | null;
  target1: number | null;
  target2: number | null;
}

export interface MetalDriver {
  ticker: string;
  name: string;
  close: number | null;
  changePct: number | null;
  ret1w: number | null;
  ret1m: number | null;
  asOf: string;
}

export interface MetalsReport {
  etfs: MetalEtf[];
  drivers: MetalDriver[];
  /** International gold in ₹ per 10 g, before Indian import duty and GST. */
  goldInr10g: number | null;
  news: Headline[];
}

export interface ScreenerReport {
  ok: boolean;
  /** Short, safe reason when ok is false. */
  error: string | null;
  runAt: string | null;
  analysed: number | null;
  failed: number | null;
  expiry: string | null;
  /** Scan the NEW flags compare against, e.g. "12 Nov 21:59 IST scan". */
  baseline: string | null;
  indices: IndexSnapshot[];
  ideas: TradeIdea[];
  fno: FnoIdea[];
  news: NewsItem[];
  skipped: SkippedIdea[];
  sectors: SectorOutlook[];
  metals: MetalsReport;
}

/** One notebook's run within a refresh. */
export interface NotebookJob {
  /** main, sectors or metals. */
  notebook: string;
  label: string;
  jobId: string | null;
  /** NotStarted, InProgress, Completed, Failed, Cancelled or Deduped. */
  status: string | null;
  failureReason: string | null;
}

export interface ScreenerRun {
  ok: boolean;
  error: string | null;
  jobs: NotebookJob[];
  /** Running while any notebook is still going; Completed once every notebook has finished. */
  status: string | null;
  done: number;
  total: number;
  /** Notebooks that finished without success, e.g. "Sector outlook: <reason>". */
  failures: string[];
}

export type Raw = Record<string, unknown>;

export const num = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

export const str = (value: unknown, max = 600): string =>
  typeof value === 'string' ? value.slice(0, max) : value == null ? '' : String(value).slice(0, max);

const list = (value: unknown, sep = ' | ', max = 12): string[] =>
  str(value, 4000)
    .split(sep)
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .slice(0, max);

export const rows = (value: unknown, max: number): Raw[] =>
  Array.isArray(value)
    ? value.filter((row): row is Raw => typeof row === 'object' && row !== null).slice(0, max)
    : [];

export function emptyReport(error: string): ScreenerReport {
  return {
    ok: false, error, runAt: null, analysed: null, failed: null, expiry: null, baseline: null,
    indices: [], ideas: [], fno: [], news: [], skipped: [], sectors: [],
    metals: { etfs: [], drivers: [], goldInr10g: null, news: [] },
  };
}

const headline = (h: Raw): Headline => ({
  title: str(h.title, 300),
  source: str(h.source, 80),
  link: /^https:\/\//.test(str(h.link, 600)) ? str(h.link, 600) : '',
  published: str(h.published, 60),
});

const movers = (value: unknown): Mover[] =>
  rows(value, 5).map((m) => ({ symbol: str(m.symbol, 20), changePct: num(m.change_pct) }));

export const strList = (value: unknown, max = 8): string[] =>
  Array.isArray(value) ? value.map((v) => str(v, 300)).filter(Boolean).slice(0, max) : [];

function mapSectors(value: unknown): SectorOutlook[] {
  return rows(value, 20).map((r) => ({
    name: str(r.name, 40),
    index: str(r.index, 40),
    close: num(r.close),
    changePct: num(r.change_pct),
    ret1w: num(r.ret_1w),
    ret1m: num(r.ret_1m),
    ret3m: num(r.ret_3m),
    rs1w: num(r.rs_1w),
    rs1m: num(r.rs_1m),
    rsi: num(r.rsi),
    adx: num(r.adx),
    bias: str(r.bias, 30),
    score: num(r.score),
    outlook: str(r.outlook, 40),
    members: num(r.members),
    measured: num(r.measured),
    upToday: num(r.up_today),
    above20dma: num(r.above_20dma),
    memberSymbols: strList(r.member_symbols, 80),
    why: strList(r.why),
    risks: strList(r.risks),
    leaders: movers(r.leaders),
    laggards: movers(r.laggards),
    headlines: rows(r.headlines, 5).map(headline),
    patterns: strList(r.patterns, 4),
  }));
}

function mapMetals(value: unknown): MetalsReport {
  const m = (value ?? {}) as Raw;
  return {
    etfs: rows(m.etfs, 20).map((e) => ({
      symbol: str(e.symbol, 20),
      name: str(e.name, 80),
      metal: str(e.metal, 10),
      tata: e.tata === true,
      close: num(e.close),
      changePct: num(e.change_pct),
      ret1w: num(e.ret_1w),
      ret1m: num(e.ret_1m),
      ret3m: num(e.ret_3m),
      ret1y: num(e.ret_1y),
      high52w: num(e.high_52w),
      low52w: num(e.low_52w),
      pctFromHigh: num(e.pct_from_high),
      rsi: num(e.rsi),
      volRatio: num(e.vol_ratio),
      bias: str(e.bias, 30),
      score: num(e.score),
      why: strList(e.why),
      risks: strList(e.risks),
      stretched: str(e.stretched, 300),
      patterns: strList(e.patterns, 4),
      entry: num(e.entry),
      entryStyle: str(e.entry_style, 30),
      stop: num(e.stop),
      target1: num(e.target1),
      target2: num(e.target2),
    })),
    drivers: rows(m.drivers, 6).map((d) => ({
      ticker: str(d.ticker, 20),
      name: str(d.name, 60),
      close: num(d.close),
      changePct: num(d.change_pct),
      ret1w: num(d.ret_1w),
      ret1m: num(d.ret_1m),
      asOf: str(d.as_of, 20),
    })),
    goldInr10g: num(m.gold_inr_10g),
    news: rows(m.news, 20).map(headline),
  };
}

export function mapReport(raw: Raw): ScreenerReport {
  const log = (raw.run_log ?? {}) as Raw;
  return {
    ok: true,
    error: null,
    runAt: str(raw.run_ts, 40) || null,
    analysed: num(log.analysed),
    failed: num(log.failed),
    expiry: str(log.expiry, 20) || null,
    baseline: str(raw.baseline, 60) || null,
    indices: rows(raw.nifty, 5).map((n) => ({
      name: str(n.index_name, 40),
      close: num(n.close),
      changePct: num(n.change_pct),
      ret1m: num(n.ret_1m),
      rsi: num(n.rsi),
      adx: num(n.adx),
      bias: str(n.bias, 30),
      netScore: num(n.net_score),
      support1: num(n.support_s1),
      support2: num(n.support_s2),
      resistance1: num(n.resistance_r1),
      resistance2: num(n.resistance_r2),
      high52w: num(n.high_52w),
      low52w: num(n.low_52w),
      bullishReasons: list(n.bullish_reasons),
      bearishReasons: list(n.bearish_reasons),
      notes: list(n.notes),
      overboughtReasons: str(n.extended_reasons, 300),
      vix: num(n.vix),
      vixState: str(n.vix_state, 20),
      breadthAbove50: num(n.breadth_above_50dma_pct),
      breadthAbove200: num(n.breadth_above_200dma_pct),
      advancers: num(n.advancers),
      decliners: num(n.decliners),
    })),
    ideas: rows(raw.picks, 40).map((p) => ({
      side: str(p.side, 12),
      rank: num(p.rank) ?? 0,
      symbol: str(p.symbol, 20),
      company: str(p.company, 120),
      bias: str(p.bias, 30),
      netScore: num(p.net_score),
      setup: str(p.setup, 80),
      close: num(p.close),
      entryStyle: str(p.entry_style, 30),
      entry: num(p.entry),
      stop: num(p.stop),
      target1: num(p.target1),
      target2: num(p.target2),
      riskPct: num(p.risk_pct),
      rewardRisk: num(p.reward_risk),
      roomTo52wHighPct: num(p.room_to_52w_high_pct),
      rsi: num(p.rsi),
      adx: num(p.adx),
      ret1m: num(p.ret_1m),
      ret3m: num(p.ret_3m),
      volRatio: num(p.vol_ratio),
      patterns: str(p.patterns, 200),
      why: list(p.why),
      risks: list(p.risks),
      againstMarket: p.against_market === true,
      holdingPeriod: str(p.holding_period, 40),
      inFno: p.in_fno === true,
      isNew: p.is_new === true,
      firstSuggested: str(p.first_suggested, 40) || null,
      firstPrice: num(p.first_price),
    })),
    fno: rows(raw.fno, 40).map((f) => ({
      symbol: str(f.symbol, 20),
      view: str(f.view, 30),
      strategy: str(f.strategy, 80),
      legs: str(f.legs, 400),
      expiry: str(f.expiry, 20),
      lotSize: num(f.lot_size),
      atmStrike: num(f.atm_strike),
      farStrike: num(f.far_strike),
      underlyingEntry: num(f.underlying_entry),
      underlyingStop: num(f.underlying_stop),
      underlyingTarget: num(f.underlying_target),
      exitRule: str(f.exit_rule, 300),
      premium: str(f.premium, 160),
      notes: str(f.notes, 300),
      why: str(f.why, 600),
    })),
    news: rows(raw.news, 80).map((n) => ({
      scope: str(n.scope, 10),
      symbol: str(n.symbol, 20),
      title: str(n.title, 300),
      source: str(n.source, 80),
      link: /^https:\/\//.test(str(n.link, 600)) ? str(n.link, 600) : '',
      published: str(n.published, 60),
      sentiment: str(n.sentiment, 12),
    })),
    sectors: mapSectors(raw.sectors),
    metals: mapMetals(raw.metals),
    skipped: rows(raw.skipped, 60).map((s) => ({
      symbol: str(s.symbol, 20),
      side: str(s.side, 12),
      reason: str(s.reason, 300),
    })),
  };
}

const FINISHED = new Set(['Completed', 'Failed', 'Cancelled', 'Deduped']);

/** Combines per-notebook job states into one refresh status. */
export function summariseRun(jobs: NotebookJob[]): ScreenerRun {
  const done = jobs.filter((j) => j.status !== null && FINISHED.has(j.status)).length;
  const failures = jobs
    .filter((j) => j.status !== null && FINISHED.has(j.status) && j.status !== 'Completed')
    .map((j) => `${j.label}: ${j.failureReason ?? j.status?.toLowerCase() ?? 'failed'}`);
  return {
    ok: true,
    error: null,
    jobs,
    status: done === jobs.length ? 'Completed' : jobs.some((j) => j.status === 'InProgress') ? 'InProgress' : 'NotStarted',
    done,
    total: jobs.length,
    failures,
  };
}

export function mapJob(notebook: string, label: string, raw: Raw): NotebookJob {
  const failure = raw.failureReason as Raw | null | undefined;
  return {
    notebook,
    label,
    jobId: str(raw.id, 60) || null,
    status: str(raw.status, 20) || null,
    failureReason: failure ? str(failure.message ?? failure.errorCode, 300) : null,
  };
}

/** Aggregate track record for a group of picks. */
export interface AccuracySummary {
  /** LONG, MOMENTUM, SHORT, or ALL. */
  side: string;
  tracked: number;
  triggered: number;
  closed: number;
  wins: number;
  target2: number;
  stops: number;
  open: number;
  notTriggered: number;
  /** Targets hit ÷ (targets hit + stops hit), in %. Null until a pick has closed. */
  hitRatePct: number | null;
  avgResultPct: number | null;
  avgWinPct: number | null;
  avgLossPct: number | null;
}

/** How one past pick has done against the levels it was first suggested with. */
export interface PickOutcome {
  symbol: string;
  company: string;
  side: string;
  setup: string;
  suggestedAt: string | null;
  priceAtSuggestion: number | null;
  entry: number | null;
  stop: number | null;
  target1: number | null;
  target2: number | null;
  target1Pct: number | null;
  /** Open, Target 1 hit, Target 2 hit, Stop hit, Not triggered, No price data. */
  status: string;
  current: number | null;
  changeSinceSuggestionPct: number | null;
  gainFromEntryPct: number | null;
  progressToT1Pct: number | null;
  bestMovePct: number | null;
  worstMovePct: number | null;
  resultPct: number | null;
  closedOn: string | null;
  days: number | null;
  stillSuggested: boolean;
}

export interface AccuracyReport {
  ok: boolean;
  error: string | null;
  generatedAt: string | null;
  since: string | null;
  summary: AccuracySummary;
  bySide: AccuracySummary[];
  rows: PickOutcome[];
}

function mapSummary(side: string, raw: unknown): AccuracySummary {
  const r = (raw ?? {}) as Raw;
  return {
    side,
    tracked: num(r.tracked) ?? 0,
    triggered: num(r.triggered) ?? 0,
    closed: num(r.closed) ?? 0,
    wins: num(r.wins) ?? 0,
    target2: num(r.target2) ?? 0,
    stops: num(r.stops) ?? 0,
    open: num(r.open) ?? 0,
    notTriggered: num(r.not_triggered) ?? 0,
    hitRatePct: num(r.hit_rate_pct),
    avgResultPct: num(r.avg_result_pct),
    avgWinPct: num(r.avg_win_pct),
    avgLossPct: num(r.avg_loss_pct),
  };
}

export function emptyAccuracy(error: string): AccuracyReport {
  return { ok: false, error, generatedAt: null, since: null, summary: mapSummary('ALL', {}), bySide: [], rows: [] };
}

export function mapAccuracy(raw: Raw): AccuracyReport {
  const bySide = (raw.by_side ?? {}) as Raw;
  return {
    ok: true,
    error: null,
    generatedAt: str(raw.generated_at, 40) || null,
    since: str(raw.since, 40) || null,
    summary: mapSummary('ALL', raw.summary),
    bySide: ['LONG', 'MOMENTUM', 'SHORT'].filter((side) => side in bySide).map((side) => mapSummary(side, bySide[side])),
    rows: rows(raw.rows, 500).map((o) => ({
      symbol: str(o.symbol, 20),
      company: str(o.company, 120),
      side: str(o.side, 12),
      setup: str(o.setup, 80),
      suggestedAt: str(o.suggested_at, 40) || null,
      priceAtSuggestion: num(o.price_at_suggestion),
      entry: num(o.entry),
      stop: num(o.stop),
      target1: num(o.target1),
      target2: num(o.target2),
      target1Pct: num(o.target1_pct),
      status: str(o.status, 30),
      current: num(o.current),
      changeSinceSuggestionPct: num(o.change_since_suggestion_pct),
      gainFromEntryPct: num(o.gain_from_entry_pct),
      progressToT1Pct: num(o.progress_to_t1_pct),
      bestMovePct: num(o.best_move_pct),
      worstMovePct: num(o.worst_move_pct),
      resultPct: num(o.result_pct),
      closedOn: str(o.closed_on, 20) || null,
      days: num(o.days),
      stillSuggested: o.still_suggested === true,
    })),
  };
}

export function runFailure(error: string): ScreenerRun {
  return { ok: false, error, jobs: [], status: null, done: 0, total: NOTEBOOKS.length, failures: [] };
}

export function httpError(service: string, status: number): string {
  if (status === 401 || status === 403) {
    return `${service} refused access (${status}). The app's identity needs access to the StockKing workspace.`;
  }
  if (status === 404) return `${service} item not found (404).`;
  if (status === 429) return `${service} is rate limiting requests. Try again in a minute.`;
  return `${service} returned ${status}.`;
}
