import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowUpRight, Check, ChevronDown, Flame, Newspaper, Sparkles, Star, TrendingDown, TrendingUp } from 'lucide-react';
import type { AppFunctionsSchema } from '@rayfin-app/functions/types';

import { ChipGroup, FilterBar, SearchBox, SortSelect, Toggle } from '@/components/filters';
import { FirstSuggested } from '@/components/FirstSuggested';
import { ScanStrip, type ScanJob } from '@/components/ScanStrip';
import { MetalsSection } from './Metals';
import { SectorSection } from './Sectors';
import { TopPicksSection } from './TopPicks';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { shortIst, useLiveQuotes, type LiveMap, type LiveQuote } from '@/lib/live-quotes';
import { getRayfinClient } from '@/lib/rayfin-client';
import { cn } from '@/lib/utils';

// Shapes come from the generated functions contract, so they cannot drift from the backend.
type ScreenerReport = AppFunctionsSchema['getScreener']['output'];
type IndexSnapshot = ScreenerReport['indices'][number];
type TradeIdea = ScreenerReport['ideas'][number];
type FnoIdea = ScreenerReport['fno'][number];
type NewsItem = ScreenerReport['news'][number];

/** Google Finance page for an NSE symbol. */
const googleFinanceUrl = (symbol: string) =>
  symbol === 'NIFTY'
    ? 'https://www.google.com/finance/quote/NIFTY_50:INDEXNSE'
    : symbol === 'BANKNIFTY'
      ? 'https://www.google.com/finance/quote/NIFTY_BANK:INDEXNSE'
      : `https://www.google.com/finance/quote/${encodeURIComponent(symbol)}:NSE`;

const MAX_WATCH = 20;
const POLL_MS = 10_000;
const MAX_POLLS = 60; // 10 minutes

type Phase = 'idle' | 'starting' | 'running' | 'loading';
type IdeaTab = 'LONG' | 'MOMENTUM' | 'SHORT';

// ---------------------------------------------------------------- helpers

const inr = (value: number | null, digits = 2) =>
  value === null
    ? '—'
    : value.toLocaleString('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const signed = (value: number | null, suffix = '%') =>
  value === null ? '—' : `${value > 0 ? '+' : ''}${value.toFixed(2)}${suffix}`;
const message = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong.');
const norm = (text: string) => text.trim().toLowerCase();

function formatRunTime(value: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }) + ' IST';
}

function timeAgo(value: string): { label: string; time: number } {
  const time = Date.parse(value);
  if (Number.isNaN(time)) return { label: '', time: 0 };
  const minutes = Math.max(0, Math.round((Date.now() - time) / 60_000));
  if (minutes < 60) return { label: `${minutes || 1}m ago`, time };
  const hours = Math.round(minutes / 60);
  if (hours < 48) return { label: `${hours}h ago`, time };
  return { label: `${Math.round(hours / 24)}d ago`, time };
}

function biasTone(bias: string) {
  if (bias.includes('Bullish')) return 'bg-success/15 text-success';
  if (bias.includes('Bearish')) return 'bg-destructive/15 text-destructive';
  return 'bg-muted text-muted-foreground';
}

/** A short, human read of the bias. */
function vibe(bias: string) {
  if (bias === 'Strong Bullish') return 'Bulls are cooking 🔥';
  if (bias === 'Bullish') return 'Leaning green 🌱';
  if (bias === 'Strong Bearish') return 'Bears in control 🧊';
  if (bias === 'Bearish') return 'Leaning red 🥀';
  return 'Mixed signals 🤷';
}

// ---------------------------------------------------------------- live prices

/** Current price, today's move and a Google Finance link for one card. */
function LivePrice({ symbol, quote }: { symbol: string; quote: LiveQuote | undefined }) {
  const up = (quote?.changePct ?? 0) >= 0;
  const time = quote?.asOf
    ? new Date(quote.asOf).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })
    : null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-200 rounded-2xl border border-border bg-card/70 px-400 py-300">
      <div className="flex flex-wrap items-baseline gap-300">
        <span className="text-100 font-semibold uppercase tracking-wider text-muted-foreground">Now</span>
        {quote?.ok && quote.price !== null ? (
          <>
            <span className="font-mono text-500 font-bold tabular-nums">₹{inr(quote.price)}</span>
            {quote.changePct !== null ? (
              <span
                className={cn(
                  'inline-flex items-center gap-100 rounded-full px-200 py-100 font-mono text-200 font-bold tabular-nums',
                  up ? 'bg-success/15 text-success' : 'bg-destructive/15 text-destructive'
                )}
                aria-label={`${up ? 'Up' : 'Down'} ${Math.abs(quote.changePct).toFixed(2)} percent today`}
              >
                {up ? '▲' : '▼'} {signed(quote.changePct)} today
              </span>
            ) : null}
            {time ? <span className="text-200 text-muted-foreground">as of {time} IST</span> : null}
          </>
        ) : quote && !quote.ok ? (
          <span className="text-200 text-muted-foreground">{quote.error ?? 'Live price unavailable.'}</span>
        ) : (
          <span className="h-400 w-[120px] animate-pulse rounded-full bg-muted motion-reduce:animate-none" aria-label="Loading live price" />
        )}
      </div>
      <a
        href={googleFinanceUrl(symbol)}
        target="_blank"
        rel="noreferrer noopener"
        className="inline-flex items-center gap-100 rounded-full border border-border px-300 py-100 text-200 font-semibold hover:border-primary hover:text-brand-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        Google Finance <ArrowUpRight className="icon-size-100" aria-hidden="true" />
        <span className="sr-only">(opens {symbol} in a new tab)</span>
      </a>
    </div>
  );
}

// ---------------------------------------------------------------- watchlist

const watchSymbol = (nse: string) => (nse === 'NIFTY' ? '^NSEI' : `${nse}.NS`);

interface Watch {
  has(nse: string): boolean;
  add(nse: string): void;
  pending: string | null;
}

/** Lets screener cards save a stock to the user's watchlist (WatchItem records). */
function useWatch(): Watch & { error: string | null; clearError(): void } {
  const [symbols, setSymbols] = useState<Set<string>>(new Set());
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getRayfinClient()
      .then((client) => client.data.WatchItem.select(['id', 'symbol']).first(100).execute())
      .then(
        (rows) => {
          if (active) setSymbols(new Set(rows.map((row) => row.symbol)));
        },
        (err: unknown) => {
          if (active) setError(`Could not load your watchlist: ${message(err)}`);
        }
      );
    return () => {
      active = false;
    };
  }, []);

  const add = (nse: string) => {
    const symbol = watchSymbol(nse);
    if (symbols.has(symbol) || pending) return;
    if (symbols.size >= MAX_WATCH) {
      setError(`Your watchlist is full (${MAX_WATCH} tickers). Remove one in My watchlist first.`);
      return;
    }
    setPending(nse);
    setError(null);
    void (async () => {
      try {
        const client = await getRayfinClient();
        const session = client.auth.getSession();
        if (!session.isAuthenticated || !session.user) throw new Error('You are not signed in.');
        const saved = await client.data.WatchItem.create({ symbol, createdAt: new Date(), owner_id: session.user.id });
        setSymbols((current) => new Set(current).add(saved.symbol));
      } catch (err) {
        setError(`Could not add ${nse} to your watchlist: ${message(err)}`);
      } finally {
        setPending(null);
      }
    })();
  };

  return { has: (nse) => symbols.has(watchSymbol(nse)), add, pending, error, clearError: () => setError(null) };
}

function WatchButton({ symbol, watch }: { symbol: string; watch: Watch }) {
  const saved = watch.has(symbol);
  const busy = watch.pending === symbol;
  return (
    <button
      type="button"
      onClick={() => watch.add(symbol)}
      disabled={saved || watch.pending !== null}
      aria-label={saved ? `${symbol} is in your watchlist` : `Add ${symbol} to your watchlist`}
      className={cn(
        'inline-flex shrink-0 items-center gap-100 rounded-full border px-300 py-100 text-200 font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default',
        saved ? 'border-success/40 bg-success/10 text-success' : 'border-border hover:border-primary hover:text-brand-foreground disabled:opacity-50'
      )}
    >
      {saved ? <Check className="icon-size-100" aria-hidden="true" /> : <Star className="icon-size-100" aria-hidden="true" />}
      {saved ? 'Watching' : busy ? 'Adding…' : 'Watch'}
    </button>
  );
}

// ---------------------------------------------------------------- small UI

function Badge({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-100 rounded-full px-300 py-100 text-200 font-semibold', className)}>
      {children}
    </span>
  );
}

function NewBadge() {
  return (
    <span className="inline-flex items-center gap-100 rounded-full bg-accent px-300 py-100 text-200 font-extrabold uppercase tracking-wider text-accent-foreground">
      <span className="relative flex h-200 w-200" aria-hidden="true">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent-foreground opacity-40 motion-reduce:animate-none" />
        <span className="relative inline-flex h-200 w-200 rounded-full bg-accent-foreground" />
      </span>
      New
    </span>
  );
}

function Stat({ label, value, tone, sub }: { label: string; value: string; tone?: string; sub?: string | null }) {
  return (
    <div className="flex flex-col gap-100 rounded-xl bg-muted/60 px-300 py-200">
      <span className="text-100 font-semibold uppercase tracking-wider text-muted-foreground">{label}</span>
      <span className={cn('font-mono text-300 font-semibold tabular-nums', tone)}>{value}</span>
      {sub ? (
        <span className={cn('w-fit rounded-full px-200 font-mono text-200 font-bold tabular-nums', tone ? `${tone} bg-current/10` : 'text-muted-foreground')}>
          {sub}
        </span>
      ) : null}
    </div>
  );
}

/** Percentage move from entry to a price, e.g. "+11.2%". */
function movePct(entry: number | null, price: number | null): string | null {
  if (entry === null || price === null || entry <= 0) return null;
  const pct = ((price - entry) / entry) * 100;
  return `${pct > 0 ? '+' : ''}${pct.toFixed(1)}%`;
}

function SectionTitle({ icon, title, kicker }: { icon: ReactNode; title: string; kicker: string }) {
  return (
    <div className="flex flex-col gap-100">
      <span className="inline-flex items-center gap-200 text-200 font-semibold uppercase tracking-widest text-brand-foreground">
        {icon}
        {kicker}
      </span>
      <h2 className="text-hero-700 font-bold leading-tight">{title}</h2>
    </div>
  );
}

// ---------------------------------------------------------------- market

function IndexCard({ index }: { index: IndexSnapshot }) {
  const up = (index.changePct ?? 0) >= 0;
  return (
    <article className="glass lift flex flex-col gap-400 rounded-3xl p-500">
      <div className="flex flex-wrap items-start justify-between gap-200">
        <div>
          <h3 className="text-400 font-bold">{index.name}</h3>
          <p className="text-200 text-muted-foreground">{vibe(index.bias)}</p>
        </div>
        <Badge className={biasTone(index.bias)}>{index.bias}</Badge>
      </div>
      <div className="flex flex-wrap items-end gap-300">
        <span className="font-mono text-hero-800 font-bold tabular-nums leading-none">{inr(index.close)}</span>
        <span className={cn('inline-flex items-center gap-100 font-mono text-300 font-semibold', up ? 'text-success' : 'text-destructive')}>
          {up ? <TrendingUp className="icon-size-200" aria-hidden="true" /> : <TrendingDown className="icon-size-200" aria-hidden="true" />}
          {signed(index.changePct)}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-200 sm:grid-cols-3">
        <Stat label="RSI" value={index.rsi?.toFixed(1) ?? '—'} tone={(index.rsi ?? 0) > 70 ? 'text-destructive' : undefined} />
        <Stat label="ADX" value={index.adx?.toFixed(1) ?? '—'} />
        <Stat label="1 month" value={signed(index.ret1m)} />
        <Stat label="Support" value={`${inr(index.support1, 0)} · ${inr(index.support2, 0)}`} />
        <Stat label="Resistance" value={`${inr(index.resistance1, 0)} · ${inr(index.resistance2, 0)}`} />
        <Stat label="52w high" value={inr(index.high52w, 0)} />
      </div>
      {index.overboughtReasons ? (
        <p className="rounded-2xl border border-destructive/30 bg-destructive/10 px-400 py-300 text-200 text-destructive">
          <span className="font-bold">Stretched:</span> {index.overboughtReasons}. Don’t chase here, wait for a pullback.
        </p>
      ) : null}
      <details className="group text-200">
        <summary className="cursor-pointer font-semibold text-brand-foreground">Why {index.bias.toLowerCase()}? ({index.bullishReasons.length + index.bearishReasons.length} signals)</summary>
        <ul className="mt-300 flex flex-col gap-200">
          {index.bullishReasons.map((r) => <li key={r} className="flex gap-200"><span className="text-success">▲</span>{r}</li>)}
          {index.bearishReasons.map((r) => <li key={r} className="flex gap-200"><span className="text-destructive">▼</span>{r}</li>)}
          {index.notes.map((r) => <li key={r} className="flex gap-200 text-muted-foreground"><span>•</span>{r}</li>)}
        </ul>
      </details>
    </article>
  );
}

// ---------------------------------------------------------------- ideas

/** "Show details" button that expands the long part of a card. */
function DetailsToggle({ open, onToggle, controls, label }: { open: boolean; onToggle(): void; controls: string; label: string }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-controls={controls}
      className="inline-flex w-full items-center justify-between gap-200 rounded-2xl border border-border px-400 py-200 text-200 font-semibold transition-colors hover:border-primary hover:text-brand-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span>{open ? 'Hide details' : label}</span>
      <ChevronDown className={cn('icon-size-200 transition-transform', open && 'rotate-180')} aria-hidden="true" />
    </button>
  );
}

function IdeaCard({ idea, watch, quote, runAt, highlighted }: { idea: TradeIdea; watch: Watch; quote: LiveQuote | undefined; runAt: string | null; highlighted: boolean }) {
  const short = idea.side === 'SHORT';
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  return (
    <article
      id={`idea-${idea.side}-${idea.symbol}`}
      className={cn(
        'glass lift flex scroll-mt-[120px] flex-col gap-400 rounded-3xl p-500 transition-shadow',
        idea.isNew && 'ring-2 ring-accent',
        highlighted && 'ring-4 ring-primary shadow-2xl shadow-primary/30'
      )}
      aria-label={idea.isNew ? `New suggestion: ${idea.symbol}` : undefined}
    >
      <div className="flex items-start justify-between gap-300">
        <div className="min-w-0">
          <div className="flex items-center gap-200">
            <span className="rounded-full bg-foreground px-200 py-100 font-mono text-100 font-bold text-background">#{idea.rank}</span>
            <h4 className="truncate font-mono text-500 font-bold">{idea.symbol}</h4>
          </div>
          <p className="truncate text-200 text-muted-foreground">{idea.company}</p>
          <p className="mt-100 text-200 text-muted-foreground">
            <span className="font-semibold text-foreground">Refreshed</span> {shortIst(runAt)}
          </p>
        </div>
        <WatchButton symbol={idea.symbol} watch={watch} />
      </div>
      <FirstSuggested
        firstSuggested={idea.firstSuggested}
        firstPrice={idea.firstPrice}
        priceNow={quote?.ok && quote.price !== null ? quote.price : idea.close}
        runAt={runAt}
        side={idea.side}
      />
      <div className="flex flex-wrap gap-100">
        {idea.isNew ? <NewBadge /> : null}
        <Badge className={biasTone(idea.bias)}>{idea.bias}</Badge>
        <Badge className="bg-secondary text-secondary-foreground">{idea.setup}</Badge>
        {idea.inFno ? <Badge className="bg-accent text-accent-foreground">F&amp;O</Badge> : null}
        {idea.againstMarket ? <Badge className="bg-destructive/15 text-destructive">vs market trend</Badge> : null}
      </div>
      <LivePrice symbol={idea.symbol} quote={quote} />
      <div className="grid grid-cols-2 gap-200 sm:grid-cols-4">
        <Stat label={idea.entryStyle || 'Entry'} value={`₹${inr(idea.entry)}`} />
        <Stat label="Stop" value={`₹${inr(idea.stop)}`} tone="text-destructive" sub={movePct(idea.entry, idea.stop)} />
        <Stat label={`T1 · ${idea.rewardRisk?.toFixed(1) ?? '—'}R`} value={`₹${inr(idea.target1)}`} tone="text-success" sub={movePct(idea.entry, idea.target1)} />
        <Stat label="T2" value={`₹${inr(idea.target2)}`} tone="text-success" sub={movePct(idea.entry, idea.target2)} />
        <Stat label="Last close" value={`₹${inr(idea.close)}`} />
        <Stat label={short ? 'Above 52w low' : 'Room to 52w hi'} value={idea.roomTo52wHighPct === null ? '—' : `${idea.roomTo52wHighPct.toFixed(1)}%`} />
        <Stat label="1m · 3m" value={`${signed(idea.ret1m)} · ${signed(idea.ret3m)}`} />
        <Stat label="RSI · Vol" value={`${idea.rsi?.toFixed(0) ?? '—'} · ${idea.volRatio?.toFixed(1) ?? '—'}x`} />
      </div>
      <DetailsToggle
        open={open}
        onToggle={() => setOpen((v) => !v)}
        controls={detailsId}
        label={`Why ${short ? 'bearish' : 'bullish'} · ${idea.why.length} signals${idea.risks.length ? ` · ${idea.risks.length} risk${idea.risks.length > 1 ? 's' : ''}` : ''}`}
      />
      {open ? (
        <div id={detailsId} className="flex flex-col gap-300">
          <ul className="flex flex-col gap-100 text-200">
            {idea.why.map((r) => (
              <li key={r} className="flex gap-200">
                <span className={short ? 'text-destructive' : 'text-success'} aria-hidden="true">{short ? '▼' : '▲'}</span>
                {r}
              </li>
            ))}
          </ul>
          {idea.patterns ? (
            <p className="text-200"><span className="font-bold">🕯️ Candles:</span> {idea.patterns}</p>
          ) : null}
          {idea.risks.length ? (
            <p className="rounded-2xl bg-muted/70 px-300 py-200 text-200 text-muted-foreground">
              <span className="font-bold text-foreground">Watch out:</span> {idea.risks.join(' · ')}
            </p>
          ) : null}
          <p className="text-200 text-muted-foreground">⏳ {idea.holdingPeriod}</p>
        </div>
      ) : null}
    </article>
  );
}

type SetupFilter = 'all' | 'Breakout' | 'Pullback' | 'Reversal' | 'Trend';
type IdeaSort = 'score' | 'room' | 'rr' | 'risk';
const SETUP_OPTIONS = [
  ['all', 'All setups'], ['Breakout', 'Breakout'], ['Pullback', 'Pullback'], ['Reversal', 'Bottom reversal'], ['Trend', 'Trend'],
] as const;
const ROOM_OPTIONS = [['0', 'Any room'], ['5', '≥ 5%'], ['10', '≥ 10%'], ['15', '≥ 15%']] as const;
const IDEA_SORTS = [['score', 'Signal score'], ['room', 'Room to run'], ['rr', 'Reward : risk'], ['risk', 'Lowest risk %']] as const;

function matchesSetup(idea: TradeIdea, setup: SetupFilter) {
  if (setup === 'all') return true;
  if (setup === 'Pullback') return idea.setup.startsWith('Pullback');
  if (setup === 'Reversal') return idea.setup.startsWith('Bottom');
  if (setup === 'Trend') return idea.setup.startsWith('Trend') || idea.setup.startsWith('Momentum');
  return idea.setup.startsWith(setup);
}

function IdeasSection({ ideas, skipped, watch, baseline, live, runAt }: { ideas: TradeIdea[]; skipped: ScreenerReport['skipped']; watch: Watch; baseline: string | null; live: LiveMap; runAt: string | null }) {
  const [tab, setTab] = useState<IdeaTab>('LONG');
  const [focus, setFocus] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [setup, setSetup] = useState<SetupFilter>('all');
  const [room, setRoom] = useState<(typeof ROOM_OPTIONS)[number][0]>('0');
  const [fnoOnly, setFnoOnly] = useState(false);
  const [strongOnly, setStrongOnly] = useState(false);
  const [withMarket, setWithMarket] = useState(false);
  const [newOnly, setNewOnly] = useState(false);
  const [sort, setSort] = useState<IdeaSort>('score');

  const inTab = ideas.filter((i) => i.side === tab);
  const shown = useMemo(() => {
    const q = norm(query);
    const list = inTab.filter(
      (i) =>
        (!q || norm(i.symbol).includes(q) || norm(i.company).includes(q)) &&
        matchesSetup(i, setup) &&
        (i.roomTo52wHighPct ?? 0) >= Number(room) &&
        (!fnoOnly || i.inFno) &&
        (!strongOnly || i.bias.startsWith('Strong')) &&
        (!withMarket || !i.againstMarket) &&
        (!newOnly || i.isNew)
    );
    const key: Record<IdeaSort, (i: TradeIdea) => number> = {
      score: (i) => Math.abs(i.netScore ?? 0),
      room: (i) => i.roomTo52wHighPct ?? -Infinity,
      rr: (i) => i.rewardRisk ?? -Infinity,
      risk: (i) => -(i.riskPct ?? Infinity),
    };
    return [...list].sort((a, b) => key[sort](b) - key[sort](a));
  }, [inTab, query, setup, room, fnoOnly, strongOnly, withMarket, newOnly, sort]);

  const active = query !== '' || setup !== 'all' || room !== '0' || fnoOnly || strongOnly || withMarket || newOnly || sort !== 'score';
  const reset = () => {
    setQuery(''); setSetup('all'); setRoom('0'); setFnoOnly(false); setStrongOnly(false); setWithMarket(false); setNewOnly(false); setSort('score');
  };
  // Jump to a card from the "new suggestions" banner: switch tab, clear filters, scroll and highlight.
  useEffect(() => {
    if (!focus) return;
    const scroll = window.setTimeout(() => {
      document.getElementById(focus)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
    const clear = window.setTimeout(() => setFocus(null), 2600);
    return () => {
      window.clearTimeout(scroll);
      window.clearTimeout(clear);
    };
  }, [focus]);
  const jumpTo = (idea: TradeIdea) => {
    reset();
    setTab(idea.side as IdeaTab);
    setFocus(`idea-${idea.side}-${idea.symbol}`);
  };
  const count = (side: IdeaTab) => ideas.filter((i) => i.side === side).length;
  const newCount = (side: IdeaTab) => ideas.filter((i) => i.side === side && i.isNew).length;
  const totalNew = ideas.filter((i) => i.isNew).length;
  const tabs: Array<[IdeaTab, string, string]> = [
    ['LONG', '🌱 Fresh longs', 'Bullish setups that have NOT already run: 1-month gain ≤ 12%, RSI ≤ 75, ≤ 15% above the 50-DMA.'],
    ['MOMENTUM', '🚀 Momentum leaders', 'Already up but still strengthening with volume. Higher risk: buy the dip, never chase.'],
    ['SHORT', '🧊 Shorts', 'Bearish setups that have not already crashed. Mind the market trend.'],
  ];

  return (
    <section aria-labelledby="ideas-title" className="flex flex-col gap-400">
      <div id="ideas-title">
        <SectionTitle icon={<Sparkles className="icon-size-200" aria-hidden="true" />} kicker="Today’s setups" title="Stock ideas" />
      </div>
      <div role="tablist" aria-label="Idea lists" className="flex flex-wrap gap-200">
        {tabs.map(([key, label]) => (
          <button
            key={key}
            role="tab"
            type="button"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={cn(
              'rounded-full border px-400 py-200 text-300 font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              tab === key ? 'border-transparent bg-primary text-primary-foreground' : 'glass hover:border-primary/50'
            )}
          >
            {label} <span className="ml-100 font-mono opacity-80">{count(key)}</span>
            {newCount(key) ? <span className="ml-200 rounded-full bg-accent px-200 py-100 text-100 font-extrabold text-accent-foreground">+{newCount(key)} new</span> : null}
          </button>
        ))}
      </div>
      {totalNew ? (
        <div className="flex flex-wrap items-center justify-between gap-300 rounded-3xl border-2 border-accent bg-accent/15 px-500 py-400">
          <p className="text-400 font-bold">
            🆕 {totalNew} new suggestion{totalNew > 1 ? 's' : ''}
            <span className="font-normal text-muted-foreground">{baseline ? ` since the ${baseline}` : ''}</span>
          </p>
          <p className="flex flex-wrap gap-100">
            {ideas.filter((i) => i.isNew).map((i) => (
              <button
                key={`${i.side}-${i.symbol}`}
                type="button"
                onClick={() => jumpTo(i)}
                title={`Show ${i.symbol} in ${i.side.toLowerCase()} ideas`}
                className="rounded-full bg-card px-300 py-100 font-mono text-200 font-bold transition-colors hover:bg-primary hover:text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {i.symbol} <span className="font-normal opacity-70">{i.side.toLowerCase()} →</span>
              </button>
            ))}
          </p>
        </div>
      ) : baseline ? (
        <p className="text-200 text-muted-foreground">No new suggestions since the {baseline}: same names as before.</p>
      ) : null}
      <p className="text-300 text-muted-foreground">{tabs.find(([key]) => key === tab)?.[2]}</p>
      <FilterBar shown={shown.length} total={inTab.length} onReset={reset} active={active}>
        <SearchBox id="idea-search" label="Search ideas" value={query} onChange={setQuery} placeholder="Search symbol or company" />
        <ChipGroup label="Setup" options={SETUP_OPTIONS} value={setup} onChange={setSetup} />
        <ChipGroup label="Room" options={ROOM_OPTIONS} value={room} onChange={setRoom} />
        <Toggle label="F&O only" checked={fnoOnly} onChange={setFnoOnly} />
        <Toggle label="Strong only" checked={strongOnly} onChange={setStrongOnly} />
        <Toggle label="With market trend" checked={withMarket} onChange={setWithMarket} />
        <Toggle label="🆕 New only" checked={newOnly} onChange={setNewOnly} />
        <SortSelect id="idea-sort" value={sort} options={IDEA_SORTS} onChange={setSort} />
      </FilterBar>
      {shown.length === 0 ? (
        <EmptyState title="Nothing matches" hint={inTab.length ? 'Loosen a filter to see more ideas.' : 'No stock passed every rule for this list today.'} />
      ) : (
        <div className="grid gap-400 lg:grid-cols-2">
          {shown.map((idea) => <IdeaCard key={`${idea.side}-${idea.symbol}`} idea={idea} watch={watch} quote={live.get(idea.symbol)} runAt={runAt} highlighted={focus === `idea-${idea.side}-${idea.symbol}`} />)}
        </div>
      )}
      {skipped.length ? (
        <details className="glass rounded-2xl px-400 py-300 text-200 text-muted-foreground">
          <summary className="cursor-pointer font-semibold">🔍 Checked but left out ({skipped.length})</summary>
          <ul className="mt-200 flex flex-col gap-100">
            {skipped.map((s) => (
              <li key={`${s.side}-${s.symbol}`}><span className="font-mono font-semibold text-foreground">{s.symbol}</span> ({s.side.toLowerCase()}): {s.reason}</li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}

// ---------------------------------------------------------------- F&O

type FnoView = 'all' | 'Bullish' | 'Bearish';
type FnoKind = 'all' | 'spread' | 'outright' | 'wait';
const FNO_VIEWS = [['all', 'All'], ['Bullish', 'Bullish'], ['Bearish', 'Bearish']] as const;
const FNO_KINDS = [['all', 'All'], ['spread', 'Spreads'], ['outright', 'Buy call/put'], ['wait', 'Wait']] as const;

function fnoKind(f: FnoIdea): FnoKind {
  if (f.strategy.startsWith('No fresh')) return 'wait';
  if (f.strategy.startsWith('Buy ATM')) return 'outright';
  return 'spread';
}

const rupees = (value: number | null) => (value === null ? '—' : `₹${inr(value)}`);
const wholeRupees = (value: number) => `₹${Math.round(value).toLocaleString('en-IN')}`;
const longDate = (iso: string) => {
  const d = new Date(`${iso}T00:00:00+05:30`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
};

/**
 * Money per lot for an F&O idea, worked out only from real numbers: the NSE lot size,
 * the strikes and the stock's own target and stop. Option premiums are not available, so the
 * option figure is what the contract is worth at expiry if the stock is at the target.
 */
function fnoMoney(f: FnoIdea, now: number | null) {
  const { lotSize: lot, atmStrike: atm, farStrike: far, underlyingEntry: entry, underlyingStop: stop, underlyingTarget: target } = f;
  if (lot === null || atm === null || target === null) return null;
  const bullish = f.view.includes('Bullish');
  const kind = bullish ? 'Call' : 'Put';
  const perShareAtTarget = Math.max(0, bullish ? target - atm : atm - target);
  const spreadPerShare = far === null ? null : Math.max(0, Math.min(Math.abs(far - atm), perShareAtTarget));
  const base = now ?? entry;
  return {
    lot,
    kind,
    code: bullish ? 'CE' : 'PE',
    atm,
    far,
    optionAtTarget: perShareAtTarget * lot,
    perShareAtTarget,
    spreadAtTarget: spreadPerShare === null ? null : spreadPerShare * lot,
    spreadPerShare,
    contractValue: base === null ? null : base * lot,
    futuresAtTarget: entry === null ? null : Math.abs(target - entry) * lot,
    futuresAtStop: entry === null || stop === null ? null : Math.abs(entry - stop) * lot,
    spreadOnly: f.strategy.startsWith('Bull Call Spread') || f.strategy.startsWith('Bear Put Spread'),
  };
}

function MoneyRow({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: string }) {
  return (
    <div className="flex flex-col gap-100 rounded-xl bg-card/70 px-300 py-200">
      <span className="text-200 text-muted-foreground">{label}</span>
      <span className={cn('font-mono text-400 font-bold tabular-nums', tone)}>{value}</span>
      {hint ? <span className="text-200 text-muted-foreground">{hint}</span> : null}
    </div>
  );
}

function FnoCard({ idea: f, watch, isNew, quote }: { idea: FnoIdea; watch: Watch; isNew: boolean; quote: LiveQuote | undefined }) {
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  const now = quote?.ok ? quote.price : null;
  const money = fnoMoney(f, now);
  const bullish = f.view.includes('Bullish');
  const target = f.underlyingTarget;
  const stop = f.underlyingStop;
  const fromNow = (price: number | null) => movePct(now ?? f.underlyingEntry, price);
  const nseOptions = `https://www.nseindia.com/get-quotes/derivatives?symbol=${encodeURIComponent(f.symbol)}`;
  return (
    <article className={cn('glass lift flex flex-col gap-300 rounded-3xl p-400', isNew && 'ring-2 ring-accent')}>
      <div className="flex items-start justify-between gap-200">
        <div className="flex flex-wrap items-center gap-200">
          <h3 className="font-mono text-400 font-bold">{f.symbol}</h3>
          {isNew ? <NewBadge /> : null}
          <Badge className={biasTone(f.view)}>{f.view}</Badge>
        </div>
        <WatchButton symbol={f.symbol} watch={watch} />
      </div>
      <LivePrice symbol={f.symbol} quote={quote} />

      {target !== null ? (
        <p className="text-300">
          <span className="font-bold">The idea:</span> {f.symbol} {bullish ? 'rises' : 'falls'} to{' '}
          <span className="font-mono font-bold text-success">{rupees(target)}</span>
          {f.expiry ? <> before the <span className="font-semibold">{longDate(f.expiry)}</span> expiry</> : null}.
          {stop !== null ? <> Get out if it closes {bullish ? 'below' : 'above'} <span className="font-mono font-bold text-destructive">{rupees(stop)}</span>.</> : null}
        </p>
      ) : (
        <p className="text-300 font-bold">{f.strategy}</p>
      )}

      {target !== null ? (
        <div className="grid grid-cols-1 gap-200 min-[420px]:grid-cols-3">
          <Stat label="Stock entry" value={rupees(f.underlyingEntry)} />
          <Stat label="Exit if closes" value={rupees(stop)} tone="text-destructive" sub={fromNow(stop)} />
          <Stat label="Stock target" value={rupees(target)} tone="text-success" sub={fromNow(target)} />
        </div>
      ) : null}

      <div className="flex flex-col gap-200 rounded-2xl bg-muted/60 p-300">
        <p className="text-100 font-semibold uppercase tracking-wider text-muted-foreground">What to buy</p>
        {money ? (
          <p className="text-300">
            {money.spreadOnly ? (
              <>Buy 1 lot of the <span className="font-mono font-bold">{money.atm} {money.code}</span> and sell 1 lot of the{' '}
                <span className="font-mono font-bold">{money.far} {money.code}</span> (a spread: cheaper, but profit is capped).</>
            ) : (
              <>Buy 1 lot of the <span className="font-mono font-bold">{money.atm} {money.code}</span> ({money.kind} option at strike ₹{money.atm.toLocaleString('en-IN')}).
                {money.far !== null ? <> Cheaper option: also sell the <span className="font-mono font-bold">{money.far} {money.code}</span>.</> : null}</>
            )}
          </p>
        ) : null}
        <p className="font-mono text-200 text-muted-foreground">{f.legs}</p>
        <p className="text-200 text-muted-foreground">
          1 lot = <span className="font-semibold text-foreground">{f.lotSize?.toLocaleString('en-IN') ?? '—'} shares</span>
          {f.expiry ? <> · expires <span className="font-semibold text-foreground">{longDate(f.expiry)}</span></> : null}
        </p>
      </div>

      {money ? (
        <div className="flex flex-col gap-200">
          <p className="text-100 font-semibold uppercase tracking-wider text-muted-foreground">Money for 1 lot</p>
          <div className="grid grid-cols-1 gap-200 min-[420px]:grid-cols-2">
            {money.spreadOnly ? null : (
              <MoneyRow
                label={`${money.kind} worth at target`}
                value={wholeRupees(money.optionAtTarget)}
                tone="text-success"
                hint={`Your profit = this − premium paid. Only worth it if the premium is under ₹${money.perShareAtTarget.toFixed(2)} per share.`}
              />
            )}
            {money.spreadAtTarget !== null ? (
              <MoneyRow
                label="Spread worth at target"
                value={wholeRupees(money.spreadAtTarget)}
                tone="text-success"
                hint={`Profit = this − net premium paid (buy price − sell price). Worth it only if net premium is under ₹${money.spreadPerShare?.toFixed(2)} per share.`}
              />
            ) : null}
            <MoneyRow
              label="Premium (cost) right now"
              value="Check on NSE"
              hint="Live option prices can’t be fetched automatically. Max loss on a bought option = premium × lot."
            />
            {money.contractValue !== null ? (
              <MoneyRow
                label={`Futures instead: 1 lot of stock worth`}
                value={wholeRupees(money.contractValue)}
                hint={
                  money.futuresAtTarget !== null && money.futuresAtStop !== null
                    ? `≈ +${wholeRupees(money.futuresAtTarget)} at target, −${wholeRupees(money.futuresAtStop)} at the exit price. Broker asks only a margin (part of this).`
                    : undefined
                }
              />
            ) : null}
          </div>
          <a
            href={nseOptions}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex w-fit items-center gap-100 rounded-full border border-border px-300 py-100 text-200 font-semibold hover:border-primary hover:text-brand-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            See live option prices on NSE <ArrowUpRight className="icon-size-100" aria-hidden="true" />
          </a>
        </div>
      ) : null}

      {f.why || f.notes ? (
        <>
          <DetailsToggle open={open} onToggle={() => setOpen((v) => !v)} controls={detailsId} label="Why this trade & notes" />
          {open ? (
            <div id={detailsId} className="flex flex-col gap-200">
              {f.why ? <p className="text-200"><span className="font-bold">Why:</span> {f.why.split(' | ').join(' · ')}</p> : null}
              {f.exitRule ? <p className="text-200"><span className="font-bold">Exit plan:</span> {f.exitRule}</p> : null}
              {f.notes ? <p className="text-200 text-muted-foreground">{f.notes}</p> : null}
              <p className="text-200 text-muted-foreground">
                CE = call option (gains when the stock rises). PE = put option (gains when it falls). Strike = the price the option is built on. Not investment advice.
              </p>
            </div>
          ) : null}
        </>
      ) : null}
    </article>
  );
}

function FnoSection({ rows, watch, newSymbols, live }: { rows: FnoIdea[]; watch: Watch; newSymbols: Set<string>; live: LiveMap }) {
  const [query, setQuery] = useState('');
  const [view, setView] = useState<FnoView>('all');
  const [kind, setKind] = useState<FnoKind>('all');
  const shown = rows.filter(
    (f) =>
      (!query || norm(f.symbol).includes(norm(query))) &&
      (view === 'all' || f.view.includes(view)) &&
      (kind === 'all' || fnoKind(f) === kind)
  );
  const active = query !== '' || view !== 'all' || kind !== 'all';
  return (
    <section aria-labelledby="fno-title" className="flex flex-col gap-400">
      <div id="fno-title">
        <SectionTitle icon={<Flame className="icon-size-200" aria-hidden="true" />} kicker="Derivatives" title="F&O ideas" />
      </div>
      <p className="text-300 text-muted-foreground">
        Real NSE lot sizes and strike steps. Live premiums, OI and IV aren’t available (NSE blocks automated access), so check them with your broker and confirm the strike exists.
      </p>
      <FilterBar shown={shown.length} total={rows.length} onReset={() => { setQuery(''); setView('all'); setKind('all'); }} active={active}>
        <SearchBox id="fno-search" label="Search F&O ideas" value={query} onChange={setQuery} placeholder="Search underlying" />
        <ChipGroup label="View" options={FNO_VIEWS} value={view} onChange={setView} />
        <ChipGroup label="Structure" options={FNO_KINDS} value={kind} onChange={setKind} />
      </FilterBar>
      {shown.length === 0 ? (
        <EmptyState title="Nothing matches" hint={rows.length ? 'Loosen a filter.' : 'No F&O stock passed every rule today.'} />
      ) : (
        <div className="grid gap-300 md:grid-cols-2">
          {shown.map((f) => <FnoCard key={`${f.symbol}-${f.strategy}`} idea={f} watch={watch} isNew={newSymbols.has(f.symbol)} quote={live.get(f.symbol)} />)}
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- news

type NewsScope = 'all' | 'market' | 'stock';
type NewsMood = 'all' | 'Positive' | 'Negative' | 'Neutral';
type NewsSort = 'newest' | 'oldest';
const NEWS_SCOPES = [['all', 'All'], ['market', 'Market'], ['stock', 'Picked stocks']] as const;
const NEWS_MOODS = [['all', 'Any mood'], ['Positive', '🟢 Positive'], ['Negative', '🔴 Negative'], ['Neutral', '⚪ Neutral']] as const;
const NEWS_SORTS = [['newest', 'Newest first'], ['oldest', 'Oldest first']] as const;

function NewsSection({ items }: { items: NewsItem[] }) {
  const [scope, setScope] = useState<NewsScope>('all');
  const [mood, setMood] = useState<NewsMood>('all');
  const [source, setSource] = useState('all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<NewsSort>('newest');

  const sources = useMemo(
    () => ['all', ...Array.from(new Set(items.map((n) => n.source).filter(Boolean))).sort()],
    [items]
  );
  const shown = useMemo(() => {
    const q = norm(query);
    const list = items
      .map((n) => ({ ...n, ago: timeAgo(n.published) }))
      .filter(
        (n) =>
          (scope === 'all' || n.scope === scope) &&
          (mood === 'all' || n.sentiment === mood) &&
          (source === 'all' || n.source === source) &&
          (!q || norm(n.title).includes(q) || norm(n.symbol).includes(q))
      );
    return list.sort((a, b) => (sort === 'newest' ? b.ago.time - a.ago.time : a.ago.time - b.ago.time));
  }, [items, scope, mood, source, query, sort]);
  const active = scope !== 'all' || mood !== 'all' || source !== 'all' || query !== '' || sort !== 'newest';

  return (
    <section aria-labelledby="news-title" className="flex flex-col gap-400">
      <div id="news-title">
        <SectionTitle icon={<Newspaper className="icon-size-200" aria-hidden="true" />} kicker="What the street is saying" title="Trader news" />
      </div>
      <p className="text-300 text-muted-foreground">
        Economic Times, Moneycontrol and Google News. The mood tag is a simple keyword read, not real understanding, so open the article.
      </p>
      <FilterBar shown={shown.length} total={items.length} onReset={() => { setScope('all'); setMood('all'); setSource('all'); setQuery(''); setSort('newest'); }} active={active}>
        <SearchBox id="news-search" label="Search news" value={query} onChange={setQuery} placeholder="Search headline or symbol" />
        <ChipGroup label="About" options={NEWS_SCOPES} value={scope} onChange={setScope} />
        <ChipGroup label="Mood" options={NEWS_MOODS} value={mood} onChange={setMood} />
        <div className="flex items-center gap-200">
          <label htmlFor="news-source" className="text-200 font-semibold uppercase tracking-wider text-muted-foreground">Source</label>
          <select
            id="news-source"
            value={source}
            onChange={(e) => setSource(e.target.value)}
            className="max-w-[200px] rounded-full border border-input bg-card/70 px-300 py-100 text-200 font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {sources.map((s) => <option key={s} value={s}>{s === 'all' ? 'All sources' : s}</option>)}
          </select>
        </div>
        <SortSelect id="news-sort" value={sort} options={NEWS_SORTS} onChange={setSort} />
      </FilterBar>
      {shown.length === 0 ? (
        <EmptyState title="No headlines match" hint={items.length ? 'Loosen a filter.' : 'The news feeds returned nothing on the last run.'} />
      ) : (
        <ul className="grid gap-300 md:grid-cols-2">
          {shown.map((n, i) => (
            <li key={`${n.link}-${i}`} className="glass lift flex flex-col gap-300 rounded-3xl p-400">
              <div className="flex flex-wrap items-center gap-200 text-200 text-muted-foreground">
                {n.symbol ? <span className="rounded-full bg-foreground px-200 py-100 font-mono font-bold text-background">{n.symbol}</span> : null}
                <span className="font-semibold">{n.source || 'News'}</span>
                {n.ago.label ? <span>· {n.ago.label}</span> : null}
                <Badge
                  className={cn(
                    'ml-auto',
                    n.sentiment === 'Positive' ? 'bg-success/15 text-success'
                      : n.sentiment === 'Negative' ? 'bg-destructive/15 text-destructive'
                        : 'bg-muted text-muted-foreground'
                  )}
                >
                  {n.sentiment}
                </Badge>
              </div>
              <p className="text-400 font-semibold leading-snug">{n.title}</p>
              {n.link ? (
                <a
                  href={n.link}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex w-fit items-center gap-100 rounded-full bg-primary px-400 py-200 text-200 font-bold text-primary-foreground transition-transform hover:-translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Read article <ArrowUpRight className="icon-size-200" aria-hidden="true" />
                  <span className="sr-only">(opens in a new tab)</span>
                </a>
              ) : (
                <span className="text-200 text-muted-foreground">No link provided by the feed.</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- market section

type IndexPick = 'all' | 'NIFTY 50' | 'NIFTY BANK';
const INDEX_PICKS = [['all', 'Both'], ['NIFTY 50', 'Nifty 50'], ['NIFTY BANK', 'Bank Nifty']] as const;

function MarketSection({ indices }: { indices: IndexSnapshot[] }) {
  const [pick, setPick] = useState<IndexPick>('all');
  const shown = indices.filter((i) => pick === 'all' || i.name === pick);
  const head = indices[0];
  return (
    <section aria-labelledby="market-title" className="flex flex-col gap-400">
      <div id="market-title">
        <SectionTitle icon={<TrendingUp className="icon-size-200" aria-hidden="true" />} kicker="Market vibe check" title="Nifty & Bank Nifty" />
      </div>
      {head ? (
        <div className="flex flex-wrap gap-200">
          <Badge className="glass">India VIX <span className="font-mono">{head.vix?.toFixed(2) ?? '—'}</span> · {head.vixState}</Badge>
          <Badge className="glass">{head.breadthAbove50?.toFixed(0) ?? '—'}% above 50-DMA</Badge>
          <Badge className="glass">{head.breadthAbove200?.toFixed(0) ?? '—'}% above 200-DMA</Badge>
          <Badge className="glass"><span className="text-success">▲ {head.advancers ?? '—'}</span> / <span className="text-destructive">▼ {head.decliners ?? '—'}</span></Badge>
        </div>
      ) : null}
      <FilterBar shown={shown.length} total={indices.length} onReset={() => setPick('all')} active={pick !== 'all'}>
        <ChipGroup label="Index" options={INDEX_PICKS} value={pick} onChange={setPick} />
      </FilterBar>
      <div className={cn('grid gap-400', shown.length > 1 && 'md:grid-cols-2')}>
        {shown.map((index) => <IndexCard key={index.name} index={index} />)}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- page

export type ScreenerSection = 'top' | 'market' | 'ideas' | 'fno' | 'news' | 'metals';

export function Screener({ section }: { section: ScreenerSection }) {
  const [report, setReport] = useState<ScreenerReport | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [phase, setPhase] = useState<Phase>('idle');
  const [runError, setRunError] = useState<string | null>(null);
  const [jobStatus, setJobStatus] = useState<string | null>(null);
  const [jobs, setJobs] = useState<ScanJob[]>([]);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [justFinished, setJustFinished] = useState(false);
  const cancelled = useRef(false);
  const watch = useWatch();
  const liveSymbols = useMemo(
    () => (report?.ok ? [...report.ideas.map((i) => i.symbol), ...report.fno.map((f) => f.symbol)] : []),
    [report]
  );
  const live = useLiveQuotes(section === 'top' || section === 'ideas' || section === 'fno' ? liveSymbols : []);

  useEffect(() => {
    let active = true;
    getRayfinClient()
      .then((client) => client.functions.getScreener.invoke(undefined, { timeoutMs: 30_000 }))
      .then(
        (result) => {
          if (!active) return;
          setReport(result);
          setLoadError(null);
        },
        (error: unknown) => {
          if (active) setLoadError(message(error));
        }
      );
    return () => {
      active = false;
    };
  }, [reload]);

  useEffect(() => () => {
    cancelled.current = true;
  }, []);

  const runNow = useCallback(async () => {
    setRunError(null);
    setJustFinished(false);
    setJobStatus(null);
    setJobs([]);
    setStartedAt(Date.now());
    setPhase('starting');
    try {
      const client = await getRayfinClient();
      // Starts every notebook at once; the refresh is done when all of them have finished.
      const started = await client.functions.runScreener.invoke(undefined, { timeoutMs: 60_000 });
      if (!started.ok) throw new Error(started.error ?? 'The screener did not start.');
      const tokens = started.jobs.filter((j) => j.jobId).map((j) => `${j.notebook}:${j.jobId}`);
      if (!tokens.length) throw new Error(started.failures.join('; ') || 'No screener notebook started.');
      setPhase('running');
      setJobs(started.jobs);
      setJobStatus(started.status);
      for (let i = 0; i < MAX_POLLS; i += 1) {
        await new Promise((resolve) => setTimeout(resolve, POLL_MS));
        if (cancelled.current) return;
        const run = await client.functions.getScreenerRun.invoke({ jobs: tokens }, { timeoutMs: 30_000 });
        if (!run.ok) throw new Error(run.error ?? 'Could not check the screener run.');
        setJobs(run.jobs);
        setJobStatus(run.status);
        if (run.status === 'Completed') {
          setPhase('idle');
          setReload((n) => n + 1);
          const failed = [...started.failures, ...run.failures];
          if (failed.length) {
            setRunError(`Some parts did not refresh: ${failed.join('; ')}. The rest of the data is new.`);
          } else {
            setJustFinished(true);
            window.setTimeout(() => setJustFinished(false), 6000);
          }
          return;
        }
      }
      throw new Error('The screener is still running after 10 minutes. Check the notebooks in Fabric.');
    } catch (error) {
      setRunError(message(error));
      setPhase('idle');
    }
  }, []);

  return (
    <div className="flex flex-col gap-800">
      <ScanStrip
        runAt={formatRunTime(report?.runAt ?? null)}
        details={
          (report?.analysed ? `${report.analysed} NSE stocks scanned` : 'Waiting for the first scan') +
          (report?.expiry ? ` · F&O expiry ${report.expiry}` : '')
        }
        phase={phase}
        jobStatus={jobStatus}
        jobs={jobs}
        startedAt={startedAt}
        justFinished={justFinished}
        onRun={() => void runNow()}
      />

      {runError ? <ErrorState message={runError} onRetry={() => void runNow()} /> : null}
      {(section === 'top' || section === 'ideas' || section === 'fno') && report?.ok ? (
        <p className="-mt-400 text-200 text-muted-foreground" aria-live="polite">
          {live.error
            ? `Live prices unavailable: ${live.error}`
            : live.updatedAt
              ? `Live prices (Yahoo, about 15 min delayed) updated ${live.updatedAt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}, refreshing every minute.`
              : 'Loading live prices…'}
        </p>
      ) : null}
      {watch.error ? <ErrorState message={watch.error} onRetry={watch.clearError} /> : null}

      {loadError ? (
        <ErrorState message={`Could not load the screener: ${loadError}`} onRetry={() => setReload((n) => n + 1)} />
      ) : !report ? (
        <LoadingState rows={6} />
      ) : !report.ok ? (
        <EmptyState title="No screener data yet" hint={report.error ?? 'Press “Run fresh scan” to start.'} />
      ) : (
        <>
          {section === 'top' ? <TopPicksSection ideas={report.ideas} sectors={report.sectors} live={live.quotes} runAt={report.runAt} /> : null}
          {section === 'market' ? <MarketSection indices={report.indices} /> : null}
          {section === 'market' ? <SectorSection sectors={report.sectors} /> : null}
          {section === 'metals' ? <MetalsSection metals={report.metals} /> : null}
          {section === 'ideas' ? <IdeasSection ideas={report.ideas} skipped={report.skipped} watch={watch} baseline={report.baseline} live={live.quotes} runAt={report.runAt} /> : null}
          {section === 'fno' ? <FnoSection rows={report.fno} watch={watch} newSymbols={new Set(report.ideas.filter((i) => i.isNew).map((i) => i.symbol))} live={live.quotes} /> : null}
          {section === 'news' ? <NewsSection items={report.news} /> : null}
        </>
      )}
    </div>
  );
}
