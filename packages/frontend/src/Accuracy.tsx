import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Target } from 'lucide-react';
import type { AppFunctionsSchema } from '@rayfin-app/functions/types';

import { ChipGroup, FilterBar, SearchBox, SortSelect } from '@/components/filters';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { getRayfinClient } from '@/lib/rayfin-client';
import { cn } from '@/lib/utils';
import { shortIst, useLiveQuotes } from '@/lib/live-quotes';

type AccuracyReport = AppFunctionsSchema['getAccuracy']['output'];
type Outcome = AccuracyReport['rows'][number];
type Summary = AccuracyReport['summary'];

const inr = (value: number | null) =>
  value === null ? '—' : `₹${value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pct = (value: number | null, digits = 1) =>
  value === null ? '—' : `${value > 0 ? '+' : ''}${value.toFixed(digits)}%`;
const tone = (value: number | null) =>
  value === null ? 'text-muted-foreground' : value >= 0 ? 'text-success' : 'text-destructive';
const message = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong.');

const STATUS_STYLE: Record<string, { label: string; className: string }> = {
  'Target 2 hit': { label: '🎯 Target 2 hit', className: 'bg-success text-background' },
  'Target 1 hit': { label: '✅ Target 1 hit', className: 'bg-success/15 text-success' },
  'Stop hit': { label: '🛑 Stop hit', className: 'bg-destructive/15 text-destructive' },
  Open: { label: '⏳ Open', className: 'bg-primary/15 text-brand-foreground' },
  'Not triggered': { label: '⏸ Waiting to enter', className: 'bg-muted text-muted-foreground' },
};

const SIDE_LABEL: Record<string, string> = { LONG: 'Buy idea', MOMENTUM: 'Momentum buy', SHORT: 'Sell idea' };

/** Open ideas are re-measured against the live price; closed ones keep their graded result. */
function withLive(row: Outcome, price: number | null): Outcome {
  if (price !== null && row.status === 'Not triggered') {
    return {
      ...row,
      current: price,
      changeSinceSuggestionPct: row.priceAtSuggestion ? ((price - row.priceAtSuggestion) / row.priceAtSuggestion) * 100 : row.changeSinceSuggestionPct,
    };
  }
  if (price === null || row.entry === null || !(row.status === 'Open' || row.status === 'Target 1 hit')) return row;
  const sign = row.side === 'SHORT' ? -1 : 1;
  const entry = row.entry;
  return {
    ...row,
    current: price,
    gainFromEntryPct: (sign * (price - entry) / entry) * 100,
    changeSinceSuggestionPct: row.priceAtSuggestion ? ((price - row.priceAtSuggestion) / row.priceAtSuggestion) * 100 : row.changeSinceSuggestionPct,
    progressToT1Pct: row.target1 !== null && row.target1 !== entry ? ((price - entry) / (row.target1 - entry)) * 100 : row.progressToT1Pct,
  };
}

function Tile({ label, value, sub, className }: { label: string; value: ReactNode; sub?: ReactNode; className?: string }) {
  return (
    <div className={cn('glass flex flex-col gap-100 rounded-3xl p-400', className)}>
      <span className="text-100 font-semibold uppercase tracking-wider text-muted-foreground">{label}</span>
      <span className="font-mono text-hero-700 font-bold tabular-nums leading-tight">{value}</span>
      {sub ? <span className="text-200 text-muted-foreground">{sub}</span> : null}
    </div>
  );
}

/** One plain-English sentence on what happened to this idea. */
function storyOf(row: Outcome): string {
  const buy = row.side !== 'SHORT';
  const verb = buy ? 'buy' : 'sell';
  switch (row.status) {
    case 'Not triggered':
      return `Not entered yet. The plan was to ${verb} only if the price went ${buy ? 'above' : 'below'} ${inr(row.entry)}, and it hasn’t, so no money would be in this trade.`;
    case 'Open':
      return `Entered at ${inr(row.entry)}. Still running: waiting for the target ${inr(row.target1)} or the stop-loss ${inr(row.stop)}, whichever comes first.`;
    case 'Target 1 hit':
      return `✅ Worked. The price reached the target ${inr(row.target1)}${row.closedOn ? ` on ${row.closedOn}` : ''}. Still tracked for Target 2 (${inr(row.target2)}).`;
    case 'Target 2 hit':
      return `🎯 Worked very well. The price reached both targets, up to ${inr(row.target2)}${row.closedOn ? ` on ${row.closedOn}` : ''}.`;
    case 'Stop hit':
      return `❌ Didn’t work. The price hit the stop-loss ${inr(row.stop)}${row.closedOn ? ` on ${row.closedOn}` : ''}, so the trade was closed with a small, planned loss.`;
    default:
      return 'No price data to grade this idea yet.';
  }
}

/** A stop → entry → target bar with a marker for the current price. */
function PriceLadder({ row }: { row: Outcome }) {
  const { stop, entry, target1: target, current } = row;
  if (stop === null || target === null || stop === target) return null;
  const at = (price: number) => Math.max(0, Math.min(100, ((price - stop) / (target - stop)) * 100));
  const nowPos = current === null ? null : at(current);
  const entryPos = entry === null ? null : at(entry);
  const nowPct = current !== null && entry ? ((current - entry) / entry) * 100 * (row.side === 'SHORT' ? -1 : 1) : null;
  return (
    <div className="flex flex-col gap-200">
      <div className="relative h-300 w-full rounded-full bg-gradient-to-r from-destructive/40 via-muted to-success/50" aria-hidden="true">
        {entryPos !== null ? <span className="absolute top-1/2 h-400 w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground/60" style={{ left: `${entryPos}%` }} /> : null}
        {nowPos !== null ? (
          <span
            className="absolute top-1/2 h-400 w-400 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background bg-primary shadow"
            style={{ left: `${nowPos}%` }}
          />
        ) : null}
      </div>
      <div className="grid grid-cols-3 gap-200 text-200">
        <div>
          <p className="text-muted-foreground">Stop-loss (exit)</p>
          <p className="font-mono font-semibold tabular-nums text-destructive">{inr(stop)}</p>
        </div>
        <div className="text-center">
          <p className="text-muted-foreground">Now <span aria-hidden="true" className="text-primary">●</span></p>
          <p className="font-mono font-semibold tabular-nums">{inr(current)}</p>
          {nowPct !== null && row.status !== 'Not triggered' ? (
            <p className={cn('font-mono font-semibold tabular-nums', tone(nowPct))}>{pct(nowPct)} vs entry</p>
          ) : null}
        </div>
        <div className="text-right">
          <p className="text-muted-foreground">Target</p>
          <p className="font-mono font-semibold tabular-nums text-success">{inr(target)}</p>
          <p className="font-mono tabular-nums text-success">{pct(row.target1Pct)}</p>
        </div>
      </div>
      <span className="sr-only">
        Stop {inr(stop)}, entry {inr(entry)}, now {inr(current)}, target {inr(target)}.
      </span>
    </div>
  );
}

function OutcomeCard({ row }: { row: Outcome }) {
  const style = STATUS_STYLE[row.status] ?? { label: row.status, className: 'bg-muted text-muted-foreground' };
  const live = row.status === 'Open' || row.status === 'Target 1 hit' || row.status === 'Not triggered';
  const entered = row.status !== 'Not triggered' && row.status !== 'No price data';
  return (
    <article className="glass lift flex flex-col gap-300 rounded-3xl p-400">
      <div className="flex flex-col gap-200">
        <div className="min-w-0">
          <h3 className="break-words font-mono text-400 font-bold">{row.symbol}</h3>
          <p className="break-words text-200 text-muted-foreground">{row.company}</p>
        </div>
        <div className="flex flex-wrap gap-100">
          <span className={cn('rounded-full px-300 py-100 text-200 font-bold', style.className)}>{style.label}</span>
          <span className="rounded-full bg-secondary px-300 py-100 text-200 font-semibold text-secondary-foreground">{SIDE_LABEL[row.side] ?? row.side}</span>
          {row.stillSuggested ? <span className="rounded-full bg-accent px-300 py-100 text-200 font-semibold text-accent-foreground">On today’s list too</span> : null}
        </div>
      </div>

      <p className="text-300">{storyOf(row)}</p>

      <div className="grid grid-cols-1 gap-200 rounded-2xl bg-muted/60 p-300 text-200 min-[420px]:grid-cols-2">
        <div>
          <p className="text-muted-foreground">We suggested it</p>
          <p className="font-semibold">{shortIst(row.suggestedAt)}{row.days !== null ? ` (${row.days === 0 ? 'today' : `${row.days} day${row.days === 1 ? '' : 's'} ago`})` : ''}</p>
          <p className="text-muted-foreground">Price then <span className="font-mono font-semibold text-foreground">{inr(row.priceAtSuggestion)}</span></p>
        </div>
        <div className="min-[420px]:text-right">
          <p className="text-muted-foreground">Price {live ? 'now (live)' : 'when closed'}</p>
          <p className="font-mono text-400 font-bold tabular-nums">{inr(row.current)}</p>
          <p className={cn('font-mono font-semibold tabular-nums', tone(row.changeSinceSuggestionPct))}>{pct(row.changeSinceSuggestionPct, 2)} since we suggested it</p>
        </div>
      </div>

      <PriceLadder row={row} />

      {entered && (row.bestMovePct !== null || row.worstMovePct !== null) ? (
        <p className="text-200 text-muted-foreground">
          Since entry, the best it got was <span className={cn('font-mono font-semibold', tone(row.bestMovePct))}>{pct(row.bestMovePct)}</span> and the worst was{' '}
          <span className={cn('font-mono font-semibold', tone(row.worstMovePct))}>{pct(row.worstMovePct)}</span>.
        </p>
      ) : null}
    </article>
  );
}

function SideTable({ rows }: { rows: Summary[] }) {
  if (!rows.length) return null;
  return (
    <div className="glass overflow-x-auto rounded-3xl p-400">
      <table className="w-full text-left text-300">
        <thead className="text-200 uppercase tracking-wide text-muted-foreground">
          <tr className="border-b border-border">
            <th className="py-200 pr-300 font-semibold">List</th>
            <th className="py-200 pr-300 text-right font-semibold">Picks</th>
            <th className="py-200 pr-300 text-right font-semibold">Targets hit</th>
            <th className="py-200 pr-300 text-right font-semibold">Stops hit</th>
            <th className="py-200 pr-300 text-right font-semibold">Open</th>
            <th className="py-200 pr-300 text-right font-semibold">Hit rate</th>
            <th className="py-200 text-right font-semibold">Avg result</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => (
            <tr key={s.side} className="border-b border-border last:border-0">
              <td className="py-200 pr-300 font-semibold">{SIDE_LABEL[s.side] ?? s.side}</td>
              <td className="py-200 pr-300 text-right font-mono">{s.tracked}</td>
              <td className="py-200 pr-300 text-right font-mono text-success">{s.wins}</td>
              <td className="py-200 pr-300 text-right font-mono text-destructive">{s.stops}</td>
              <td className="py-200 pr-300 text-right font-mono">{s.open}</td>
              <td className="py-200 pr-300 text-right font-mono font-semibold">{s.hitRatePct === null ? '—' : `${s.hitRatePct.toFixed(0)}%`}</td>
              <td className={cn('py-200 text-right font-mono font-semibold', tone(s.avgResultPct))}>{pct(s.avgResultPct)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type SideFilter = 'all' | 'LONG' | 'MOMENTUM' | 'SHORT';
type StatusFilter = 'all' | 'open' | 'win' | 'stop' | 'idle';
type SortKey = 'newest' | 'best' | 'worst' | 'closest';
const SIDES = [['all', 'All'], ['LONG', 'Fresh longs'], ['MOMENTUM', 'Momentum'], ['SHORT', 'Shorts']] as const;
const STATUSES = [['all', 'All'], ['open', '⏳ Open'], ['win', '✅ Target hit'], ['stop', '🛑 Stop hit'], ['idle', '⏸ Waiting to enter']] as const;
const SORTS = [['newest', 'Newest first'], ['best', 'Best gain'], ['worst', 'Worst gain'], ['closest', 'Closest to target']] as const;

function statusMatches(status: string, filter: StatusFilter) {
  if (filter === 'all') return true;
  if (filter === 'open') return status === 'Open';
  if (filter === 'win') return status === 'Target 1 hit' || status === 'Target 2 hit';
  if (filter === 'stop') return status === 'Stop hit';
  return status === 'Not triggered';
}

export function Accuracy() {
  const [report, setReport] = useState<AccuracyReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [query, setQuery] = useState('');
  const [side, setSide] = useState<SideFilter>('all');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [sort, setSort] = useState<SortKey>('newest');

  useEffect(() => {
    let active = true;
    getRayfinClient()
      .then((client) => client.functions.getAccuracy.invoke(undefined, { timeoutMs: 30_000 }))
      .then(
        (result) => {
          if (!active) return;
          setReport(result);
          setError(null);
        },
        (err: unknown) => {
          if (active) setError(message(err));
        }
      );
    return () => {
      active = false;
    };
  }, [reload]);

  const liveSymbols = useMemo(
    () => (report?.rows ?? []).filter((r) => r.status === 'Open' || r.status === 'Target 1 hit' || r.status === 'Not triggered').map((r) => r.symbol),
    [report]
  );
  const live = useLiveQuotes(liveSymbols);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (report?.rows ?? [])
      .map((r) => withLive(r, live.quotes.get(r.symbol)?.price ?? null))
      .filter(
        (r) =>
          (!q || r.symbol.toLowerCase().includes(q) || r.company.toLowerCase().includes(q)) &&
          (side === 'all' || r.side === side) &&
          statusMatches(r.status, status)
      );
    const by: Record<SortKey, (a: Outcome, b: Outcome) => number> = {
      newest: (a, b) => (b.suggestedAt ?? '').localeCompare(a.suggestedAt ?? ''),
      best: (a, b) => (b.changeSinceSuggestionPct ?? -Infinity) - (a.changeSinceSuggestionPct ?? -Infinity),
      worst: (a, b) => (a.changeSinceSuggestionPct ?? Infinity) - (b.changeSinceSuggestionPct ?? Infinity),
      closest: (a, b) => (b.progressToT1Pct ?? -Infinity) - (a.progressToT1Pct ?? -Infinity),
    };
    return list.sort(by[sort]);
  }, [report, live.quotes, query, side, status, sort]);

  if (error) return <ErrorState message={`Could not load the track record: ${error}`} onRetry={() => setReload((n) => n + 1)} />;
  if (!report) return <LoadingState rows={6} />;
  if (!report.ok) return <EmptyState title="No track record yet" hint={report.error ?? 'It is created by the next screener scan.'} />;

  const s = report.summary;
  const active = query !== '' || side !== 'all' || status !== 'all' || sort !== 'newest';

  return (
    <section aria-labelledby="accuracy-title" className="flex flex-col gap-600">
      <div className="flex flex-col gap-100">
        <span className="inline-flex items-center gap-200 text-200 font-semibold uppercase tracking-widest text-brand-foreground">
          <Target className="icon-size-200" aria-hidden="true" /> Track record
        </span>
        <h2 id="accuracy-title" className="text-hero-700 font-bold leading-tight">How the picks did</h2>
        <p className="text-300 text-muted-foreground">
          Every idea since <span className="font-semibold text-foreground">{shortIst(report.since)}</span> is graded against the entry, stop and
          targets it was <span className="font-semibold text-foreground">first</span> suggested with, using real daily highs and lows. Open ideas use live prices.
          {s.closed < 10 ? ' Few ideas have closed yet, so treat the hit rate as an early read.' : ''}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-300 md:grid-cols-3 xl:grid-cols-6">
        <Tile label="Hit rate" value={s.hitRatePct === null ? '—' : `${s.hitRatePct.toFixed(0)}%`} sub={`${s.wins} of ${s.closed} closed`} className="col-span-2 md:col-span-1" />
        <Tile label="Targets hit" value={<span className="text-success">{s.wins}</span>} sub={`${s.target2} reached Target 2`} />
        <Tile label="Stops hit" value={<span className="text-destructive">{s.stops}</span>} sub={s.avgLossPct === null ? 'no losses yet' : `avg ${pct(s.avgLossPct)}`} />
        <Tile label="Open" value={s.open} sub="still running" />
        <Tile label="Waiting to enter" value={s.notTriggered} sub="entry price not reached" />
        <Tile label="Avg result" value={<span className={tone(s.avgResultPct)}>{pct(s.avgResultPct)}</span>} sub={`${s.tracked} ideas tracked`} />
      </div>

      <SideTable rows={report.bySide} />

      <FilterBar shown={rows.length} total={report.rows.length} active={active} onReset={() => { setQuery(''); setSide('all'); setStatus('all'); setSort('newest'); }}>
        <SearchBox id="acc-search" label="Search picks" value={query} onChange={setQuery} placeholder="Search symbol or company" />
        <ChipGroup label="List" options={SIDES} value={side} onChange={setSide} />
        <ChipGroup label="Status" options={STATUSES} value={status} onChange={setStatus} />
        <SortSelect id="acc-sort" value={sort} options={SORTS} onChange={setSort} />
      </FilterBar>

      {rows.length === 0 ? (
        <EmptyState title="Nothing matches" hint="Loosen a filter." />
      ) : (
        <div className="grid gap-400 lg:grid-cols-2">
          {rows.map((r) => <OutcomeCard key={`${r.side}-${r.symbol}`} row={r} />)}
        </div>
      )}
      <p className="text-200 text-muted-foreground">
        Rules: "Buy above / Sell below" ideas count only once price trades through the entry. If the stop and a target are touched on the same day it counts as a stop.
        After Target 1 an idea keeps running for Target 2. Hit rate = targets hit ÷ (targets + stops). Past results don’t guarantee future ones.
      </p>
    </section>
  );
}
