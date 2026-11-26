import { useEffect, useMemo, useState } from 'react';
import { History } from 'lucide-react';
import type { AppFunctionsSchema } from '@rayfin-app/functions/types';

import { ErrorState, LoadingState } from '@/components/states';
import { shortIst, useLiveQuotes } from '@/lib/live-quotes';
import { pickVerdict, type VerdictTone } from '@/lib/pick-verdict';
import { getRayfinClient } from '@/lib/rayfin-client';
import { cn } from '@/lib/utils';

type History = AppFunctionsSchema['getTopPicksHistory']['output'];
type Row = History['rows'][number];

const WINDOWS = [
  { key: '3D', label: 'Last 3 days', tradingDays: 3 },
  { key: '5D', label: 'Last 5 days', tradingDays: 5 },
  { key: '10D', label: 'Last 10 days', tradingDays: 10 },
  { key: '1M', label: 'Last 1 month', calendarDays: 30 },
] as const;
type WindowKey = (typeof WINDOWS)[number]['key'];

const TONE: Record<VerdictTone, string> = {
  buy: 'bg-success/15 text-success',
  hold: 'bg-primary/15 text-brand-foreground',
  profit: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  sell: 'bg-destructive/15 text-destructive',
  wait: 'bg-muted text-muted-foreground',
};

const inr = (v: number | null) =>
  v === null ? '—' : `₹${v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const signed = (v: number | null, digits = 1) => (v === null ? '—' : `${v > 0 ? '+' : ''}${v.toFixed(digits)}%`);
const toneOf = (v: number | null) => (v === null ? '' : v > 0 ? 'text-success' : v < 0 ? 'text-destructive' : '');

/** Start of the window: N weekdays back (counting today when it is a weekday), or 30 calendar days. */
function windowStart(key: WindowKey, now = new Date()): Date {
  const w = WINDOWS.find((x) => x.key === key) ?? WINDOWS[0];
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  if ('calendarDays' in w) {
    start.setDate(start.getDate() - w.calendarDays);
    return start;
  }
  let counted = 0;
  for (;;) {
    const day = start.getDay();
    if (day !== 0 && day !== 6) counted += 1;
    if (counted >= w.tradingDays) return start;
    start.setDate(start.getDate() - 1);
  }
}

function PickRow({ row, live }: { row: Row; live: number | null }) {
  const price = live ?? row.current;
  const since = price !== null && row.priceAtSuggestion ? ((price - row.priceAtSuggestion) / row.priceAtSuggestion) * 100 : null;
  const v = pickVerdict(row, live);
  return (
    <article className="glass flex flex-col gap-300 rounded-3xl p-400">
      <div className="flex flex-wrap items-start justify-between gap-200">
        <div className="min-w-0">
          <h4 className="break-words font-mono text-400 font-bold">{row.symbol}</h4>
          <p className="break-words text-200 text-muted-foreground">{row.company}{row.sector ? ` · ${row.sector}` : ''}</p>
        </div>
        <div className="flex flex-wrap gap-100">
          {row.stillTopPick ? <span className="rounded-full bg-success/15 px-200 py-[2px] text-100 font-bold text-success">On today’s list</span> : null}
          <span className="rounded-full bg-muted px-200 py-[2px] text-100 font-semibold text-muted-foreground">{row.status}</span>
        </div>
      </div>

      <p className="text-200 text-muted-foreground">
        First suggested <strong className="text-foreground">{shortIst(row.firstSuggestedAt)}</strong> at {inr(row.priceAtSuggestion)}
        {row.daysSuggested && row.daysSuggested > 1 ? ` · listed on ${row.daysSuggested} days` : ''}
      </p>

      <div className="grid grid-cols-2 gap-200 rounded-2xl bg-muted/60 p-300 text-center sm:grid-cols-4">
        {([
          ['Price now', inr(price), live !== null ? 'live' : 'last scan', ''],
          ['Since suggestion', signed(since), 'growth', toneOf(since)],
          ['Best so far', signed(row.bestMovePct), 'from entry', toneOf(row.bestMovePct)],
          ['Left to Target 1', v.leftToT1Pct !== null ? `+${v.leftToT1Pct.toFixed(1)}%` : '—', inr(row.target1), 'text-success'],
        ] as const).map(([label, value, sub, tone]) => (
          <div key={label} className="min-w-0">
            <p className="text-100 font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
            <p className={cn('whitespace-nowrap font-mono text-300 font-bold tabular-nums', tone)}>{value}</p>
            <p className="text-100 text-muted-foreground">{sub}</p>
          </div>
        ))}
      </div>

      <p className="text-200 text-muted-foreground">
        Plan: {row.entryStyle || 'Entry'} {inr(row.entry)} · stop <span className="text-destructive">{inr(row.stop)}</span> · Target 2{' '}
        <span className="text-success">{inr(row.target2)}</span>
        {v.leftToT2Pct !== null ? ` (+${v.leftToT2Pct.toFixed(1)}% from now)` : ''}
      </p>

      <div className="flex flex-col gap-100 rounded-2xl border border-border p-300">
        <span className={cn('w-fit rounded-full px-300 py-100 text-200 font-bold', TONE[v.tone])}>{v.label}</span>
        <p className="text-200">{v.why}</p>
      </div>
    </article>
  );
}

export function TopPicksHistory() {
  const [data, setData] = useState<History | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [win, setWin] = useState<WindowKey>('5D');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    getRayfinClient()
      .then((client) => client.functions.getTopPicksHistory.invoke(undefined, { timeoutMs: 30_000 }))
      .then(
        (result) => active && setData(result),
        (err: unknown) => active && setError(err instanceof Error ? err.message : 'Could not load the top picks history.')
      );
    return () => {
      active = false;
    };
  }, [attempt]);

  const shown = useMemo(() => {
    const start = windowStart(win).getTime();
    return (data?.rows ?? []).filter((r) => new Date(r.firstSuggestedAt).getTime() >= start);
  }, [data, win]);
  const live = useLiveQuotes(shown.map((r) => r.symbol));
  const priceOf = (r: Row) => {
    const q = live.quotes.get(r.symbol);
    return q?.ok ? q.price : null;
  };
  const growth = shown
    .map((r) => {
      const p = priceOf(r) ?? r.current;
      return p !== null && r.priceAtSuggestion ? ((p - r.priceAtSuggestion) / r.priceAtSuggestion) * 100 : null;
    })
    .filter((g): g is number => g !== null);
  const avg = growth.length ? growth.reduce((a, b) => a + b, 0) / growth.length : null;
  const up = growth.filter((g) => g > 0).length;

  return (
    <section aria-labelledby="history-title" className="flex flex-col gap-400">
      <div className="flex flex-col gap-100">
        <span className="inline-flex items-center gap-200 text-200 font-semibold uppercase tracking-widest text-brand-foreground">
          <History className="icon-size-200" aria-hidden="true" /> Past top picks
        </span>
        <h3 id="history-title" className="text-500 font-bold">How earlier top picks have done</h3>
        <p className="text-300 text-muted-foreground">
          Every scan’s top picks are saved. Each stock is measured from the first time it was suggested, and the verdict says whether it is still worth buying, worth holding, or time to sell.
        </p>
      </div>

      <div role="radiogroup" aria-label="Period" className="flex flex-wrap gap-100">
        {WINDOWS.map((w) => (
          <button
            key={w.key}
            type="button"
            role="radio"
            aria-checked={win === w.key}
            onClick={() => setWin(w.key)}
            className={cn(
              'rounded-full border px-400 py-[6px] text-200 font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              win === w.key ? 'border-transparent bg-foreground text-background' : 'border-border hover:bg-hover'
            )}
          >
            {w.label}
          </button>
        ))}
      </div>

      {error ? <ErrorState message={error} onRetry={() => {
            setError(null);
            setAttempt((n) => n + 1);
          }} /> : null}
      {!error && data === null ? <LoadingState rows={3} /> : null}
      {data && !data.ok ? <p className="glass rounded-3xl p-500 text-300">{data.error}</p> : null}

      {data?.ok ? (
        shown.length ? (
          <>
            <div className="grid grid-cols-2 gap-200 sm:grid-cols-4">
              {([
                ['Stocks picked', String(shown.length), ''],
                ['Average since suggestion', signed(avg), toneOf(avg)],
                ['In profit now', `${up} of ${growth.length}`, ''],
                ['Targets hit', String(shown.filter((r) => r.status.startsWith('Target')).length), 'text-success'],
              ] as const).map(([label, value, tone]) => (
                <div key={label} className="glass rounded-2xl p-300">
                  <p className="text-100 font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
                  <p className={cn('font-mono text-400 font-bold tabular-nums', tone)}>{value}</p>
                </div>
              ))}
            </div>
            <div className="grid gap-400 xl:grid-cols-2">
              {shown.map((r) => <PickRow key={r.symbol} row={r} live={priceOf(r)} />)}
            </div>
          </>
        ) : (
          <p className="glass rounded-3xl p-500 text-300">
            No top pick was first suggested in this period. Try a longer period.
          </p>
        )
      ) : null}
      <p className="text-200 text-muted-foreground">
        Measured with the levels each stock was first suggested with. Live prices refresh every minute{data?.since ? `; history starts ${shortIst(data.since)}` : ''}. Not investment advice.
      </p>
    </section>
  );
}
