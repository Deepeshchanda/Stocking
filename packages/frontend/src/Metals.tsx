import { useId, useMemo, useState } from 'react';
import { ArrowUpRight, ChevronDown, Coins } from 'lucide-react';
import type { AppFunctionsSchema } from '@rayfin-app/functions/types';

import { ChipGroup, FilterBar, SortSelect } from '@/components/filters';
import { EmptyState } from '@/components/states';
import { PriceChart } from '@/components/PriceChart';
import { useLiveQuotes, type LiveQuote } from '@/lib/live-quotes';
import { cn } from '@/lib/utils';

type Metals = AppFunctionsSchema['getScreener']['output']['metals'];
type Etf = Metals['etfs'][number];

const inr = (value: number | null) =>
  value === null ? '—' : `₹${value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pct = (value: number | null, digits = 2) =>
  value === null ? '—' : `${value > 0 ? '+' : ''}${value.toFixed(digits)}%`;
const tone = (value: number | null) =>
  value === null ? 'text-muted-foreground' : value >= 0 ? 'text-success' : 'text-destructive';
const move = (from: number | null, to: number | null) =>
  from === null || to === null || from === 0 ? null : ((to - from) / from) * 100;

function biasTone(bias: string) {
  if (bias.includes('Bullish')) return 'bg-success/15 text-success';
  if (bias.includes('Bearish')) return 'bg-destructive/15 text-destructive';
  return 'bg-muted text-muted-foreground';
}

function EtfCard({ etf, quote }: { etf: Etf; quote: LiveQuote | undefined }) {
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  const live = quote?.ok && quote.price !== null;
  const price = live ? quote.price : etf.close;
  const today = live ? quote.changePct : etf.changePct;
  return (
    <article className={cn('glass lift flex flex-col gap-300 rounded-3xl p-500', etf.tata && 'ring-2 ring-accent')}>
      <div className="flex items-start justify-between gap-200">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-200">
            <span aria-hidden="true">{etf.metal === 'Gold' ? '🥇' : '🥈'}</span>
            <h3 className="truncate font-mono text-400 font-bold">{etf.symbol}</h3>
            {etf.tata ? <span className="rounded-full bg-accent px-200 py-100 text-100 font-extrabold uppercase text-accent-foreground">Tata</span> : null}
          </div>
          <p className="truncate text-200 text-muted-foreground">{etf.name}</p>
        </div>
        <span className={cn('rounded-full px-300 py-100 text-200 font-semibold', biasTone(etf.bias))}>{etf.bias}</span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-200 rounded-2xl border border-border bg-card/70 px-400 py-300">
        <div className="flex flex-wrap items-baseline gap-300">
          <span className="text-100 font-semibold uppercase tracking-wider text-muted-foreground">{live ? 'Now' : 'Last close'}</span>
          <span className="font-mono text-500 font-bold tabular-nums">{inr(price)}</span>
          <span className={cn('rounded-full px-200 py-100 font-mono text-200 font-bold', (today ?? 0) >= 0 ? 'bg-success/15 text-success' : 'bg-destructive/15 text-destructive')}>
            {(today ?? 0) >= 0 ? '▲' : '▼'} {pct(today)} today
          </span>
        </div>
        <a
          href={`https://www.google.com/finance/quote/${encodeURIComponent(etf.symbol)}:NSE`}
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex items-center gap-100 rounded-full border border-border px-300 py-100 text-200 font-semibold hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Google Finance <ArrowUpRight className="icon-size-100" aria-hidden="true" />
        </a>
      </div>
      <div className="grid grid-cols-4 gap-200 text-200">
        {([['1 week', etf.ret1w], ['1 month', etf.ret1m], ['3 months', etf.ret3m], ['1 year', etf.ret1y]] as const).map(([label, value]) => (
          <div key={label} className="rounded-xl bg-muted/60 px-200 py-200">
            <p className="text-muted-foreground">{label}</p>
            <p className={cn('font-mono font-semibold', tone(value))}>{pct(value, 1)}</p>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-200 text-200 sm:grid-cols-4">
        <div><p className="text-muted-foreground">{etf.entryStyle || 'Entry'}</p><p className="font-mono font-semibold">{inr(etf.entry)}</p></div>
        <div><p className="text-muted-foreground">Stop</p><p className="font-mono font-semibold text-destructive">{inr(etf.stop)} <span className="text-100">{pct(move(etf.entry, etf.stop), 1)}</span></p></div>
        <div><p className="text-muted-foreground">Target 1</p><p className="font-mono font-semibold text-success">{inr(etf.target1)} <span className="text-100">{pct(move(etf.entry, etf.target1), 1)}</span></p></div>
        <div><p className="text-muted-foreground">52w high</p><p className="font-mono font-semibold">{inr(etf.high52w)} <span className="text-100 text-muted-foreground">{pct(etf.pctFromHigh, 1)}</span></p></div>
      </div>
      {etf.stretched ? <p className="rounded-2xl bg-destructive/10 px-300 py-200 text-200 text-destructive">Stretched: {etf.stretched}. Wait for a pullback rather than chasing.</p> : null}
      {etf.patterns.length ? (
        <ul className="flex flex-col gap-100 rounded-2xl bg-muted/60 px-300 py-200 text-200" aria-label="Chart patterns and swing setups">
          {etf.patterns.map((p) => <li key={p} className="flex gap-200"><span aria-hidden="true">📐</span>{p}</li>)}
        </ul>
      ) : null}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={detailsId}
        className="inline-flex w-full items-center justify-between rounded-2xl border border-border px-400 py-200 text-200 font-semibold hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span>{open ? 'Hide details' : `Why ${etf.bias.toLowerCase()} · ${etf.why.length + etf.risks.length} signals`}</span>
        <ChevronDown className={cn('icon-size-200 transition-transform', open && 'rotate-180')} aria-hidden="true" />
      </button>
      {open ? (
        <ul id={detailsId} className="flex flex-col gap-100 text-200">
          {etf.why.map((r) => <li key={r} className="flex gap-200"><span className="text-success" aria-hidden="true">▲</span>{r}</li>)}
          {etf.risks.map((r) => <li key={r} className="flex gap-200"><span className="text-destructive" aria-hidden="true">▼</span>{r}</li>)}
          <li className="text-muted-foreground">RSI {etf.rsi?.toFixed(0) ?? '—'} · volume {etf.volRatio?.toFixed(1) ?? '—'}× its 20-day average · 52w low {inr(etf.low52w)}</li>
        </ul>
      ) : null}
    </article>
  );
}

type MetalFilter = 'all' | 'Gold' | 'Silver';
type SortKey = 'tata' | 'today' | 'month' | 'year';
const METALS = [['all', 'Gold & silver'], ['Gold', '🥇 Gold'], ['Silver', '🥈 Silver']] as const;
const SORTS = [['tata', 'Tata first'], ['today', 'Today’s move'], ['month', '1-month return'], ['year', '1-year return']] as const;

export function MetalsSection({ metals }: { metals: Metals }) {
  const [metal, setMetal] = useState<MetalFilter>('all');
  const [sort, setSort] = useState<SortKey>('tata');
  const live = useLiveQuotes(metals.etfs.map((e) => e.symbol));
  const shown = useMemo(() => {
    const key: Record<SortKey, (e: Etf) => number> = {
      tata: (e) => (e.tata ? 1 : 0),
      today: (e) => e.changePct ?? -Infinity,
      month: (e) => e.ret1m ?? -Infinity,
      year: (e) => e.ret1y ?? -Infinity,
    };
    return metals.etfs.filter((e) => metal === 'all' || e.metal === metal).sort((a, b) => key[sort](b) - key[sort](a));
  }, [metals.etfs, metal, sort]);

  if (!metals.etfs.length) return <EmptyState title="No gold & silver data yet" hint="It is added by the next screener scan." />;

  return (
    <section aria-labelledby="metals-title" className="flex flex-col gap-500">
      <div className="flex flex-col gap-100">
        <span className="inline-flex items-center gap-200 text-200 font-semibold uppercase tracking-widest text-brand-foreground">
          <Coins className="icon-size-200" aria-hidden="true" /> Precious metals
        </span>
        <h2 id="metals-title" className="text-hero-700 font-bold leading-tight">Gold & Silver ETFs</h2>
        <p className="text-300 text-muted-foreground">
          Tata Gold and Tata Silver first, with the other large gold and silver ETFs on NSE. Each ETF gets the same technical rules as stocks.
          Prices are live (Yahoo, about 15 min delayed) while the page is open.
        </p>
      </div>

      <PriceChart
        title="Price chart"
        options={[
          ...[...metals.etfs].sort((a, b) => Number(b.tata) - Number(a.tata)).map((e) => ({ ticker: `${e.symbol}.NS`, label: e.name })),
          { ticker: 'GC=F', label: 'Gold (COMEX, $/oz)' },
          { ticker: 'SI=F', label: 'Silver (COMEX, $/oz)' },
        ]}
      />

      <div className="grid gap-300 sm:grid-cols-2 xl:grid-cols-4">
        {metals.drivers.map((d) => (
          <div key={d.ticker} className="glass flex flex-col gap-100 rounded-3xl p-400">
            <span className="text-100 font-semibold uppercase tracking-wider text-muted-foreground">{d.name}</span>
            <span className="font-mono text-500 font-bold tabular-nums">{d.close?.toLocaleString('en-IN', { maximumFractionDigits: 2 }) ?? '—'}</span>
            <span className="text-200">
              <span className={tone(d.changePct)}>{pct(d.changePct)}</span> today · <span className={tone(d.ret1w)}>{pct(d.ret1w, 1)}</span> 1w ·{' '}
              <span className={tone(d.ret1m)}>{pct(d.ret1m, 1)}</span> 1m
            </span>
            <span className="text-100 text-muted-foreground">as of {d.asOf}</span>
          </div>
        ))}
        {metals.goldInr10g !== null ? (
          <div className="glass flex flex-col gap-100 rounded-3xl p-400">
            <span className="text-100 font-semibold uppercase tracking-wider text-muted-foreground">International gold in ₹ / 10 g</span>
            <span className="font-mono text-500 font-bold tabular-nums">₹{metals.goldInr10g.toLocaleString('en-IN')}</span>
            <span className="text-200 text-muted-foreground">COMEX price × USD/INR, before Indian import duty and GST</span>
          </div>
        ) : null}
      </div>

      <FilterBar shown={shown.length} total={metals.etfs.length} active={metal !== 'all' || sort !== 'tata'} onReset={() => { setMetal('all'); setSort('tata'); }}>
        <ChipGroup label="Metal" options={METALS} value={metal} onChange={setMetal} />
        <SortSelect id="metal-sort" value={sort} options={SORTS} onChange={setSort} />
      </FilterBar>
      <div className="grid gap-400 lg:grid-cols-2">
        {shown.map((e) => <EtfCard key={e.symbol} etf={e} quote={live.quotes.get(e.symbol)} />)}
      </div>

      {metals.news.length ? (
        <div className="glass flex flex-col gap-200 rounded-3xl p-400">
          <h3 className="text-400 font-bold">Gold & silver headlines</h3>
          {metals.news.map((h) => (
            <a key={h.link || h.title} href={h.link} target="_blank" rel="noreferrer noopener" className="inline-flex items-start gap-100 text-300 hover:underline">
              <ArrowUpRight className="mt-100 icon-size-200 shrink-0" aria-hidden="true" />
              <span>{h.title} <span className="text-200 text-muted-foreground">· {h.source}</span></span>
            </a>
          ))}
        </div>
      ) : null}
      <p className="text-200 text-muted-foreground">ETF prices can differ slightly from the metal price (tracking error, expense ratio, iNAV premium or discount). Not investment advice.</p>
    </section>
  );
}
