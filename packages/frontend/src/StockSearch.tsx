import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ArrowDownRight, ArrowUpRight, ExternalLink, Search } from 'lucide-react';
import type { AppFunctionsSchema } from '@rayfin-app/functions/types';

import { PriceChart } from '@/components/PriceChart';
import { ErrorState, LoadingState } from '@/components/states';
import { shortIst, useLiveQuotes } from '@/lib/live-quotes';
import { getRayfinClient } from '@/lib/rayfin-client';
import { cn } from '@/lib/utils';

type StockIndex = AppFunctionsSchema['getStockIndex']['output'];
type Entry = StockIndex['stocks'][number];
type Profile = AppFunctionsSchema['getStockProfile']['output'];
type Pattern = Profile['patterns'][number];

const inr = (v: number | null) =>
  v === null ? '—' : `₹${v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const signed = (v: number | null, digits = 1) => (v === null ? '—' : `${v > 0 ? '+' : ''}${v.toFixed(digits)}%`);
const signTone = (v: number | null) => (v === null ? '' : v > 0 ? 'text-success' : v < 0 ? 'text-destructive' : '');
const from = (price: number | null, level: number | null) =>
  price === null || level === null || price === 0 ? null : ((level - price) / price) * 100;

const TONE: Record<string, string> = {
  buy: 'bg-success/15 text-success',
  wait: 'bg-primary/15 text-brand-foreground',
  neutral: 'bg-muted text-muted-foreground',
  sell: 'bg-destructive/15 text-destructive',
};
const SENTIMENT: Record<string, string> = {
  Positive: 'bg-success/15 text-success',
  Negative: 'bg-destructive/15 text-destructive',
  Mixed: 'bg-primary/15 text-brand-foreground',
};
const STATUS: Record<string, string> = {
  Breakout: 'bg-success/15 text-success',
  Forming: 'bg-primary/15 text-brand-foreground',
  Failed: 'bg-destructive/15 text-destructive',
  Active: 'bg-success/15 text-success',
  Info: 'bg-muted text-muted-foreground',
};

/** Matches by symbol first, then by company name. */
function searchStocks(stocks: Entry[], query: string, max = 8): Entry[] {
  const q = query.trim().toUpperCase();
  if (!q) return [];
  const starts = stocks.filter((s) => s.displaySymbol.startsWith(q));
  const contains = stocks.filter(
    (s) =>
      !s.displaySymbol.startsWith(q) &&
      (s.displaySymbol.includes(q) || s.company.toUpperCase().includes(q) || s.aliases.toUpperCase().includes(q))
  );
  return [...starts, ...contains].slice(0, max);
}

function Card({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={cn('glass flex flex-col gap-300 rounded-3xl p-500', className)}>
      <h3 className="text-400 font-bold">{title}</h3>
      {children}
    </section>
  );
}

function Tile({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: string }) {
  return (
    <div className="min-w-0 rounded-2xl bg-muted/60 p-300">
      <p className="text-100 font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className={cn('whitespace-nowrap font-mono text-300 font-bold tabular-nums', tone)}>{value}</p>
      {sub ? <p className={cn('text-200 tabular-nums text-muted-foreground', tone)}>{sub}</p> : null}
    </div>
  );
}

function PatternCard({ p, price }: { p: Pattern; price: number | null }) {
  const Icon = p.direction === 'bear' ? ArrowDownRight : ArrowUpRight;
  const levelLabel = p.rule === 'S' ? 'Entry' : p.status === 'Info' ? 'Top' : 'Trigger';
  const invalidLabel = p.rule === 'S' ? 'Stop' : p.status === 'Info' ? 'Bottom' : 'Cancels below';
  return (
    <article className="flex flex-col gap-200 rounded-2xl border border-border p-400">
      <div className="flex flex-wrap items-center gap-200">
        {p.direction !== 'neutral' ? (
          <Icon className={cn('icon-size-200', p.direction === 'bear' ? 'text-destructive' : 'text-success')} aria-hidden="true" />
        ) : null}
        <h4 className="text-300 font-bold">{p.name}</h4>
        <span className={cn('rounded-full px-200 py-[2px] text-100 font-bold', STATUS[p.status] ?? STATUS.Info)}>
          {p.status === 'Active' ? 'Setup today' : p.status}
          {p.status === 'Breakout' && p.sessionsAgo !== null ? ` · ${p.sessionsAgo === 0 ? 'today' : `${p.sessionsAgo}d ago`}` : ''}
        </span>
      </div>
      <p className="text-200 text-muted-foreground">{p.detail}</p>
      <div className="grid grid-cols-1 gap-200 min-[420px]:grid-cols-3">
        <Tile label={levelLabel} value={inr(p.level)} sub={signed(from(price, p.level))} />
        <Tile label="Target" value={inr(p.target)} sub={p.target !== null ? signed(from(price, p.target)) : 'not measured'} tone={p.target !== null ? 'text-success' : ''} />
        <Tile label={invalidLabel} value={inr(p.invalidation)} sub={signed(from(price, p.invalidation))} tone="text-destructive" />
      </div>
    </article>
  );
}

function Reasons({ title, items, tone }: { title: string; items: string[]; tone: 'bull' | 'bear' | 'info' }) {
  if (!items.length) return null;
  return (
    <div className="flex flex-col gap-100">
      <p className="text-200 font-semibold uppercase tracking-wider text-muted-foreground">{title}</p>
      <ul className="flex flex-col gap-100 text-300">
        {items.map((r) => (
          <li key={r} className="flex gap-200">
            <span aria-hidden="true" className={tone === 'bull' ? 'text-success' : tone === 'bear' ? 'text-destructive' : 'text-muted-foreground'}>
              {tone === 'bull' ? '▲' : tone === 'bear' ? '▼' : '•'}
            </span>
            <span className="min-w-0 break-words">{r}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ProfileView({ profile }: { profile: Profile }) {
  const live = useLiveQuotes([profile.symbol]);
  const quote = live.quotes.get(profile.symbol);
  const price = quote?.ok && quote.price !== null ? quote.price : profile.price.close;
  const change = quote?.ok ? quote.changePct : profile.price.changePct;
  const v = profile.verdict;
  const up = profile.upside;
  const lv = profile.levels;
  const res = profile.results;
  const levels: Array<[string, number | null]> = [
    ['Resistance R2', lv.r2], ['Resistance R1', lv.r1], ['20-day high', lv.high20d], ['Swing high', lv.swingHigh],
    ['Pivot', lv.pivot], ['20-DMA', profile.technicals.sma20], ['50-DMA', profile.technicals.sma50],
    ['200-DMA', profile.technicals.sma200], ['Swing low', lv.swingLow], ['20-day low', lv.low20d],
    ['Support S1', lv.s1], ['Support S2', lv.s2],
  ];
  const sortedLevels = levels.filter((l): l is [string, number] => l[1] !== null).sort((a, b) => b[1] - a[1]);

  return (
    <div className="flex flex-col gap-400">
      <header className="glass flex flex-wrap items-end justify-between gap-400 rounded-3xl p-500">
        <div className="flex min-w-0 flex-col gap-100">
          <h2 className="break-words font-mono text-hero-700 font-bold leading-tight">{profile.displaySymbol}</h2>
          <p className="break-words text-300 text-muted-foreground">
            {profile.company}{profile.industry ? ` · ${profile.industry}` : ''}
          </p>
          <div className="mt-100 flex flex-wrap gap-100">
            <span className="rounded-full bg-muted px-200 py-[2px] text-100 font-bold">{profile.exchange}{profile.bseCode ? ` · ${profile.bseCode}` : ''}</span>
            {profile.isEtf ? <span className="rounded-full bg-primary/15 px-200 py-[2px] text-100 font-bold text-brand-foreground">ETF</span> : null}
            {profile.inNifty50 ? <span className="rounded-full bg-muted px-200 py-[2px] text-100 font-semibold">Nifty 50</span> : null}
            {profile.inFno ? <span className="rounded-full bg-muted px-200 py-[2px] text-100 font-semibold">F&amp;O · lot {profile.lotSize ?? '—'}</span> : null}
            <span className="rounded-full bg-muted px-200 py-[2px] text-100 font-semibold">Score {profile.score.net ?? '—'} · {profile.score.bias}</span>
          </div>
        </div>
        <div className="flex flex-col items-start gap-100 sm:items-end">
          <p className="font-mono text-hero-700 font-bold tabular-nums leading-tight">{inr(price)}</p>
          <p className={cn('text-300 font-semibold tabular-nums', signTone(change))}>{signed(change, 2)} today</p>
          <p className="text-100 text-muted-foreground">
            {quote?.ok ? `Live · ${shortIst(quote.asOf)}` : `Close of ${profile.asOf ?? '—'}`}
          </p>
        </div>
      </header>

      <section className="glass flex flex-col gap-300 rounded-3xl p-500" aria-label="Verdict">
        <p className="text-200 font-semibold uppercase tracking-widest text-muted-foreground">Is it a good time to buy or sell?</p>
        <span className={cn('w-fit rounded-full px-400 py-200 text-500 font-bold', TONE[v.tone] ?? TONE.neutral)}>{v.action}</span>
        <p className="text-300">{v.headline}</p>
        <div className="grid gap-300 md:grid-cols-2">
          <div className="rounded-2xl bg-muted/60 p-300">
            <p className="text-200 font-semibold">If you don’t own it</p>
            <p className="text-300">{v.newBuyers}</p>
          </div>
          <div className="rounded-2xl bg-muted/60 p-300">
            <p className="text-200 font-semibold">If you already own it</p>
            <p className="text-300">{v.holders}</p>
          </div>
        </div>
        <p className="text-200 text-muted-foreground">Market (Nifty) is {profile.marketBias.toLowerCase() || 'unknown'}. Scored on daily data from the last scan ({shortIst(profile.generatedAt)}).</p>
      </section>

      <div className="grid gap-400 xl:grid-cols-2">
        <Card title="📐 Is it forming anything?">
          {profile.patterns.length ? (
            profile.patterns.map((p) => <PatternCard key={`${p.name}-${p.status}`} p={p} price={price} />)
          ) : (
            <p className="text-300 text-muted-foreground">No clear chart pattern right now (checked: cup and handle, head and shoulders, double/triple tops and bottoms, triangles, wedges, flags, channels, ranges, VCP).</p>
          )}
        </Card>
        <Card title="🔁 Swing setups today">
          {profile.swingSetups.length ? (
            profile.swingSetups.map((p) => <PatternCard key={p.name} p={p} price={price} />)
          ) : (
            <p className="text-300 text-muted-foreground">No swing entry today (checked: 21-EMA pullback, Fibonacci bounce, higher swing low, breakout retest).</p>
          )}
          {lv.swingHigh !== null && lv.swingLow !== null ? (
            <p className="text-200 text-muted-foreground">
              Last swing: {inr(lv.swingLow)} → {inr(lv.swingHigh)} ({lv.swingLeg === 'up' ? 'up-leg' : 'down-leg'}); price is {lv.positionPct?.toFixed(0) ?? '—'}% of the way up.
              Fibonacci 38.2% {inr(lv.fib382)}, 50% {inr(lv.fib50)}, 61.8% {inr(lv.fib618)}.
            </p>
          ) : null}
          {profile.candles.length ? (
            <Reasons title="Candles today" items={profile.candles.map((c) => c.why)} tone="info" />
          ) : null}
        </Card>
      </div>

      <Card title="🚀 How much can it grow?">
        <div className="grid grid-cols-2 gap-200 md:grid-cols-5">
          <Tile label="Target 1" value={inr(up.target1)} sub={signed(from(price, up.target1))} tone="text-success" />
          <Tile label="Target 2" value={inr(up.target2)} sub={signed(from(price, up.target2))} tone="text-success" />
          <Tile label="52-week high" value={inr(up.high52w)} sub={signed(from(price, up.high52w))} />
          <Tile label={up.pattern ? `${up.pattern} target` : 'Pattern target'} value={inr(up.patternTarget)} sub={up.patternTarget !== null ? signed(from(price, up.patternTarget)) : 'none'} tone="text-success" />
          <Tile label="Stop for a buy" value={inr(up.stop)} sub={signed(from(price, up.stop))} tone="text-destructive" />
        </div>
        <p className="text-200 text-muted-foreground">
          Targets are capped at a realistic one-month move (4.5× the daily range). They are possibilities, not promises; the stop is where the idea is wrong.
        </p>
      </Card>

      <div className="grid gap-400 xl:grid-cols-2">
        <Card title="📊 Quarterly results">
          <div className="flex flex-wrap items-center gap-200">
            <span className={cn('rounded-full px-300 py-100 text-300 font-bold', SENTIMENT[res.sentiment] ?? 'bg-muted text-muted-foreground')}>{res.sentiment}</span>
            {res.latestQuarter ? <span className="text-200 text-muted-foreground">{res.latestQuarter}</span> : null}
          </div>
          <Reasons title="What the numbers say" items={res.points} tone="info" />
          {res.quarters.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[480px] text-left text-200 tabular-nums">
                <thead className="text-100 uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="py-100 pr-200">Quarter</th>
                    <th className="py-100 pr-200 text-right">Revenue ₹ cr</th>
                    <th className="py-100 pr-200 text-right">Op. profit</th>
                    <th className="py-100 pr-200 text-right">Net profit</th>
                    <th className="py-100 pr-200 text-right">Margin</th>
                    <th className="py-100 text-right">EPS</th>
                  </tr>
                </thead>
                <tbody>
                  {[...res.quarters].reverse().map((q) => (
                    <tr key={q.quarterEnd} className="border-t border-border">
                      <td className="py-100 pr-200">{q.label.replace(' quarter', '')}</td>
                      <td className="py-100 pr-200 text-right font-mono">{q.revenueCr?.toLocaleString('en-IN') ?? '—'}</td>
                      <td className="py-100 pr-200 text-right font-mono">{q.operatingProfitCr?.toLocaleString('en-IN') ?? '—'}</td>
                      <td className={cn('py-100 pr-200 text-right font-mono', signTone(q.netProfitCr))}>{q.netProfitCr?.toLocaleString('en-IN') ?? '—'}</td>
                      <td className="py-100 pr-200 text-right font-mono">{q.netMarginPct !== null ? `${q.netMarginPct.toFixed(1)}%` : '—'}</td>
                      <td className="py-100 text-right font-mono">{q.eps ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          {profile.isEtf ? null : (
          <div className="flex flex-col gap-100">
            <p className="text-200 font-semibold uppercase tracking-wider text-muted-foreground">Results headlines · {profile.resultsNewsTone}</p>
            {profile.resultsNews.length ? (
              <ul className="flex flex-col gap-200">
                {profile.resultsNews.map((n) => (
                  <li key={n.title} className="flex gap-200 text-300">
                    <span aria-hidden="true" className={n.sentiment === 'Positive' ? 'text-success' : n.sentiment === 'Negative' ? 'text-destructive' : 'text-muted-foreground'}>●</span>
                    <span className="min-w-0">
                      {n.link ? (
                        <a href={n.link} target="_blank" rel="noreferrer noopener" className="hover:underline">{n.title}</a>
                      ) : n.title}
                      <span className="block text-100 text-muted-foreground">{n.source}{n.published ? ` · ${n.published.slice(0, 16)}` : ''} · {n.sentiment}</span>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-300 text-muted-foreground">No results headlines naming this company in the last 4 months.</p>
            )}
          </div>
          )}
          <p className={cn('text-100 text-muted-foreground', profile.isEtf && 'hidden')}>Numbers: Yahoo Finance (free, may lag the exchange filing). Headlines: Google News. The positive/negative read comes from growth and margins, not opinions.</p>
        </Card>

        <Card title="🧭 Key levels">
          <ul className="flex flex-col">
            {sortedLevels.map(([label, value]) => {
              const d = from(price, value);
              return (
                <li key={label} className="flex items-center justify-between gap-200 border-t border-border py-[6px] text-300 first:border-t-0">
                  <span>{label}</span>
                  <span className="font-mono tabular-nums">
                    {inr(value)} <span className={cn('text-200', signTone(d))}>{signed(d)}</span>
                  </span>
                </li>
              );
            })}
          </ul>
          <div className="grid grid-cols-2 gap-200 sm:grid-cols-4">
            <Tile label="RSI" value={profile.technicals.rsi?.toFixed(0) ?? '—'} />
            <Tile label="ADX" value={profile.technicals.adx?.toFixed(0) ?? '—'} />
            <Tile label="Supertrend" value={profile.technicals.supertrend || '—'} tone={profile.technicals.supertrend === 'Green' ? 'text-success' : 'text-destructive'} />
            <Tile label="Volume" value={profile.technicals.volRatio !== null ? `${profile.technicals.volRatio.toFixed(1)}×` : '—'} sub="vs 20-day avg" />
          </div>
          <div className="grid grid-cols-3 gap-200 sm:grid-cols-5">
            {([['1W', profile.price.ret1w], ['1M', profile.price.ret1m], ['3M', profile.price.ret3m], ['6M', profile.price.ret6m], ['1Y', profile.price.ret1y]] as const).map(([k, val]) => (
              <Tile key={k} label={k} value={signed(val)} tone={signTone(val)} />
            ))}
          </div>
        </Card>
      </div>

      <Card title="🔍 Why: every rule that fired">
        <div className="grid gap-400 md:grid-cols-2">
          <Reasons title="Bullish" items={profile.bullish} tone="bull" />
          <Reasons title="Bearish" items={profile.bearish} tone="bear" />
        </div>
        <Reasons title="Already ran" items={profile.extended} tone="info" />
        <Reasons title="Already fell hard" items={profile.crashed} tone="info" />
        <Reasons title="Notes" items={profile.notes} tone="info" />
      </Card>

      <PriceChart
        key={profile.symbol}
        title={`${profile.displaySymbol} price`}
        options={[{ ticker: profile.exchange === 'BSE' ? profile.symbol : `${profile.symbol}.NS`, label: `${profile.displaySymbol} (${profile.exchange})` }]}
      />

      <a
        href={
          profile.exchange === 'BSE'
            ? `https://www.google.com/finance/quote/${encodeURIComponent(profile.bseCode || profile.displaySymbol)}:BOM`
            : `https://www.nseindia.com/get-quotes/equity?symbol=${encodeURIComponent(profile.symbol)}`
        }
        target="_blank"
        rel="noreferrer noopener"
        className="inline-flex w-fit items-center gap-100 text-200 font-semibold text-brand-foreground hover:underline"
      >
        Check {profile.displaySymbol} on {profile.exchange === 'BSE' ? 'BSE (Google Finance)' : 'NSE'} <ExternalLink className="icon-size-100" aria-hidden="true" />
      </a>
    </div>
  );
}

export function StockSearch({ symbol, onSelect }: { symbol: string | null; onSelect: (symbol: string) => void }) {
  const [index, setIndex] = useState<StockIndex | null>(null);
  const [indexError, setIndexError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  // Results are tagged with the request they answer, so a new symbol shows loading without resetting state.
  const [loaded, setLoaded] = useState<{ key: string; profile: Profile | null; error: string | null } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const requestKey = symbol ? `${symbol}|${attempt}` : '';
  const current = loaded && loaded.key === requestKey ? loaded : null;
  const profile = current?.profile ?? null;
  const profileError = current?.error ?? null;

  useEffect(() => {
    let active = true;
    getRayfinClient()
      .then((client) => client.functions.getStockIndex.invoke(undefined, { timeoutMs: 30_000 }))
      .then(
        (r) => active && setIndex(r),
        (err: unknown) => active && setIndexError(err instanceof Error ? err.message : 'Could not load the stock list.')
      );
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!symbol) return;
    let active = true;
    const key = `${symbol}|${attempt}`;
    getRayfinClient()
      .then((client) => client.functions.getStockProfile.invoke({ symbol }, { timeoutMs: 30_000 }))
      .then(
        (r) => active && setLoaded({ key, profile: r, error: null }),
        (err: unknown) =>
          active && setLoaded({ key, profile: null, error: err instanceof Error ? err.message : 'Could not load this stock.' })
      );
    return () => {
      active = false;
    };
  }, [symbol, attempt]);

  const matches = useMemo(() => searchStocks(index?.stocks ?? [], query), [index, query]);
  const pick = (s: string) => {
    setQuery('');
    onSelect(s);
  };
  const buys = (index?.stocks ?? []).filter((s) => s.tone === 'buy').slice(0, 16);

  return (
    <div className="flex flex-col gap-500">
      <div className="relative">
        <form
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            const first = matches[0]?.symbol ?? query.trim().toUpperCase();
            if (first) pick(first);
          }}
          className="glass flex items-center gap-300 rounded-full px-500 py-300"
        >
          <Search className="icon-size-200 shrink-0 text-muted-foreground" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={index?.ok ? `Search ${index.stocks.length} NSE & BSE stocks and ETFs, e.g. NSE, MCX, Infosys, gold` : 'Search a stock or ETF, e.g. MCX'}
            aria-label="Search a stock or ETF by name or NSE symbol"
            aria-autocomplete="list"
            aria-controls="stock-matches"
            className="min-w-0 flex-1 bg-transparent text-400 outline-none placeholder:text-muted-foreground"
          />
        </form>
        {matches.length ? (
          <ul id="stock-matches" role="listbox" className="glass absolute inset-x-0 top-full z-20 mt-200 overflow-hidden rounded-3xl p-100">
            {matches.map((m) => (
              <li key={m.symbol} role="option" aria-selected="false">
                <button
                  type="button"
                  onClick={() => pick(m.symbol)}
                  className="flex w-full items-center justify-between gap-300 rounded-2xl px-400 py-200 text-left hover:bg-hover focus-visible:bg-hover focus-visible:outline-none"
                >
                  <span className="min-w-0">
                    <span className="font-mono font-bold">{m.displaySymbol}</span>
                    {m.exchange === 'BSE' ? <span className="ml-200 rounded-full bg-muted px-200 py-[2px] text-100 font-bold">BSE</span> : null}
                    <span className="block truncate text-200 text-muted-foreground">{m.company}</span>
                  </span>
                  <span className={cn('shrink-0 rounded-full px-200 py-[2px] text-100 font-bold', TONE[m.tone] ?? TONE.neutral)}>{m.verdict}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      {indexError ? <ErrorState message={indexError} /> : null}
      {index && !index.ok ? <p className="glass rounded-3xl p-500 text-300">{index.error}</p> : null}
      {index?.ok && index.partsLoaded < index.partsTotal ? (
        <p className="rounded-2xl bg-primary/10 px-400 py-200 text-200 text-brand-foreground">
          {index.partsLoaded} of {index.partsTotal} parts of the stock list are ready; the rest are still being built, so some stocks may be missing for a few minutes.
        </p>
      ) : null}

      {!symbol ? (
        <section className="flex flex-col gap-300">
          <p className="text-300 text-muted-foreground">
            Type any stock or ETF traded on NSE or BSE to see what pattern it is forming, whether now is a good time to buy or sell, how far it can go, and how its last quarterly results read.
          </p>
          {buys.length ? (
            <>
              <p className="text-200 font-semibold uppercase tracking-wider text-muted-foreground">Rated “Buy” in the last scan</p>
              <div className="flex flex-wrap gap-200">
                {buys.map((b) => (
                  <button key={b.symbol} type="button" onClick={() => pick(b.symbol)} className="glass rounded-full px-300 py-100 font-mono text-200 font-semibold hover:bg-hover">
                    {b.displaySymbol} <span className={signTone(b.changePct)}>{signed(b.changePct)}</span>
                  </button>
                ))}
              </div>
            </>
          ) : null}
        </section>
      ) : null}

      {symbol && profileError ? <ErrorState message={profileError} onRetry={() => setAttempt((n) => n + 1)} /> : null}
      {symbol && !profileError && profile === null ? <LoadingState rows={5} /> : null}
      {profile && !profile.ok ? <p className="glass rounded-3xl p-500 text-300">{profile.error}</p> : null}
      {profile?.ok ? <ProfileView profile={profile} /> : null}
      <p className="text-200 text-muted-foreground">
        Rule-based read of free, possibly delayed data{index?.generatedAt ? `; stock list built ${shortIst(index.generatedAt)}` : ''}. It can’t predict prices and isn’t investment advice.
      </p>
    </div>
  );
}
