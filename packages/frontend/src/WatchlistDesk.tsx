import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Plus, RefreshCw, Trash2 } from 'lucide-react';
import type { QuoteSnapshotRecord, WatchItemRecord } from '@rayfin-app/shared';

import { ConfirmDelete, EmptyState, ErrorState, LoadingState } from '@/components/states';
import { ChipGroup, FilterBar, SearchBox, SortSelect } from '@/components/filters';
import { useCrud } from '@/components/useCrud';
import { getRayfinClient } from '@/lib/rayfin-client';
import { buildPlan, changePct, formatInr } from '@/lib/trade-math';
import { cn } from '@/lib/utils';

const MAX_WATCH = 20;
const SYMBOL_PATTERN = /^[A-Z0-9.&\-^]{1,24}$/;

/** What the board shows for one ticker: live from this session, or the last saved refresh. */
interface Row {
  symbol: string;
  ok: boolean;
  error: string | null;
  priceCents: number | null;
  prevCloseCents: number | null;
  high20Cents: number | null;
  breakout: boolean;
  closesCents: number[];
  asOf: string | null;
  source: 'live' | 'saved';
}

type SnapshotFields = Omit<QuoteSnapshotRecord, 'id' | 'owner_id'>;

async function ownerId(): Promise<string> {
  const client = await getRayfinClient();
  const session = client.auth.getSession();
  if (!session.isAuthenticated || !session.user) throw new Error('You are not signed in.');
  return session.user.id;
}

async function fetchSnapshots(): Promise<QuoteSnapshotRecord[]> {
  const client = await getRayfinClient();
  // One row per ticker and the watchlist is capped at MAX_WATCH, so one page is enough.
  return client.data.QuoteSnapshot.select([
    'id', 'symbol', 'priceCents', 'prevCloseCents', 'high20Cents', 'breakout', 'asOf', 'owner_id',
  ])
    .first(100)
    .execute();
}

const message = (error: unknown) =>
  error instanceof Error ? error.message : 'Something went wrong.';

function formatTime(value: unknown): string {
  const date = value instanceof Date ? value : new Date(String(value ?? ''));
  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

function Sparkline({ values, up }: { values: number[]; up: boolean }) {
  if (values.length < 2) return <span className="text-200 text-muted-foreground">—</span>;
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  const points = values
    .map((v, i) => `${(i / (values.length - 1)) * 100},${28 - ((v - min) / span) * 26}`)
    .join(' ');
  return (
    <svg viewBox="0 0 100 30" className="h-700 w-[96px]" aria-hidden="true" preserveAspectRatio="none">
      <polyline
        points={points}
        fill="none"
        strokeWidth="2"
        vectorEffect="non-scaling-stroke"
        className={up ? 'stroke-success' : 'stroke-destructive'}
      />
    </svg>
  );
}

export function WatchlistDesk() {

  // ---- Watchlist (saved records) ----------------------------------------
  const watch = useCrud<WatchItemRecord>({
    list: async () =>
      (await getRayfinClient()).data.WatchItem.select(['id', 'symbol', 'createdAt', 'owner_id'])
        .orderBy({ createdAt: 'asc' })
        .first(MAX_WATCH)
        .execute(),
    create: async (input) =>
      (await getRayfinClient()).data.WatchItem.create({ ...input, owner_id: await ownerId() }),
    update: async (id, patch) => (await getRayfinClient()).data.WatchItem.update({ id }, patch),
    remove: async (id) => {
      await (await getRayfinClient()).data.WatchItem.delete({ id });
    },
  });

  // ---- Saved refresh results --------------------------------------------
  const [saved, setSaved] = useState<Record<string, QuoteSnapshotRecord>>({});
  const [savedStatus, setSavedStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [savedError, setSavedError] = useState<string | null>(null);

  const [savedReload, setSavedReload] = useState(0);
  const loadSaved = () => {
    setSavedStatus('loading');
    setSavedReload((n) => n + 1);
  };

  useEffect(() => {
    let active = true;
    fetchSnapshots().then(
      (rows) => {
        if (!active) return;
        setSaved(Object.fromEntries(rows.map((row) => [row.symbol, row])));
        setSavedStatus('ready');
      },
      (error: unknown) => {
        if (!active) return;
        setSavedError(message(error));
        setSavedStatus('error');
      }
    );
    return () => {
      active = false;
    };
  }, [savedReload]);

  // ---- Refresh: run the backend function, then save results ---------------
  const [live, setLive] = useState<Record<string, Row>>({});
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [lastRefresh, setLastRefresh] = useState<Date | null>(null);

  const symbols = useMemo(
    () => watch.items.filter((item) => !item.id.startsWith('pending-')).map((item) => item.symbol),
    [watch.items]
  );

  const refresh = useCallback(async () => {
    if (symbols.length === 0) return;
    setRefreshing(true);
    setRefreshError(null);
    try {
      const client = await getRayfinClient();
      const results = await client.functions.refreshMarket.invoke({ symbols }, { timeoutMs: 60_000 });
      setLive(Object.fromEntries(results.map((r) => [r.symbol, { ...r, source: 'live' as const }])));
      setLastRefresh(new Date());

      // Save one snapshot per ticker (update the existing row, or create it).
      const owner = await ownerId();
      const next = { ...saved };
      for (const r of results) {
        if (!r.ok || r.priceCents === null || r.prevCloseCents === null || r.high20Cents === null) continue;
        const fields: SnapshotFields = {
          symbol: r.symbol,
          priceCents: r.priceCents,
          prevCloseCents: r.prevCloseCents,
          high20Cents: r.high20Cents,
          breakout: r.breakout,
          asOf: new Date(r.asOf ?? Date.now()),
        };
        const existing = next[r.symbol];
        next[r.symbol] = existing
          ? await client.data.QuoteSnapshot.update({ id: existing.id }, fields)
          : await client.data.QuoteSnapshot.create({ ...fields, owner_id: owner });
      }
      setSaved(next);
    } catch (error) {
      setRefreshError(message(error));
    } finally {
      setRefreshing(false);
    }
  }, [symbols, saved]);

  const rows: Row[] = symbols.map((symbol) => {
    const fresh = live[symbol];
    if (fresh) return fresh;
    const snap = saved[symbol];
    if (snap) {
      return {
        symbol,
        ok: true,
        error: null,
        priceCents: snap.priceCents,
        prevCloseCents: snap.prevCloseCents,
        high20Cents: snap.high20Cents,
        breakout: snap.breakout,
        closesCents: [],
        asOf: String(snap.asOf),
        source: 'saved',
      };
    }
    return {
      symbol, ok: false, error: null, priceCents: null, prevCloseCents: null, high20Cents: null,
      breakout: false, closesCents: [], asOf: null, source: 'saved',
    };
  });

  // ---- Market board filters -----------------------------------------------
  const [boardQuery, setBoardQuery] = useState('');
  const [signal, setSignal] = useState<'all' | 'breakout' | 'below' | 'gainers' | 'losers'>('all');
  const [boardSort, setBoardSort] = useState<'added' | 'change' | 'symbol'>('added');
  const boardRows = rows
    .filter((row) => {
      const pct = row.priceCents !== null && row.prevCloseCents !== null ? changePct(row.priceCents, row.prevCloseCents) : null;
      return (
        (!boardQuery || row.symbol.toLowerCase().includes(boardQuery.trim().toLowerCase())) &&
        (signal === 'all' ||
          (signal === 'breakout' && row.breakout) ||
          (signal === 'below' && row.priceCents !== null && !row.breakout) ||
          (signal === 'gainers' && pct !== null && pct > 0) ||
          (signal === 'losers' && pct !== null && pct < 0))
      );
    })
    .sort((a, b) => {
      if (boardSort === 'symbol') return a.symbol.localeCompare(b.symbol);
      if (boardSort === 'change') {
        const pa = a.priceCents !== null && a.prevCloseCents !== null ? changePct(a.priceCents, a.prevCloseCents) : -Infinity;
        const pb = b.priceCents !== null && b.prevCloseCents !== null ? changePct(b.priceCents, b.prevCloseCents) : -Infinity;
        return pb - pa;
      }
      return 0;
    });
  const boardFiltered = boardQuery !== '' || signal !== 'all' || boardSort !== 'added';

  // ---- Add / remove tickers -----------------------------------------------
  const [newSymbol, setNewSymbol] = useState('');
  const [confirming, setConfirming] = useState<string | null>(null);
  const cleaned = newSymbol.trim().toUpperCase();
  const addError =
    cleaned && !SYMBOL_PATTERN.test(cleaned)
      ? 'Use letters, numbers, dot, dash, & or ^ (max 24). NSE stocks end in .NS, e.g. RELIANCE.NS'
      : symbols.includes(cleaned)
        ? 'Already on your watchlist.'
        : null;
  const full = watch.items.length >= MAX_WATCH;

  const onAdd = (event: FormEvent) => {
    event.preventDefault();
    if (!cleaned || addError || full) return;
    void watch.create({ symbol: cleaned, createdAt: new Date(), owner_id: '' });
    setNewSymbol('');
  };

  // ---- F&O lot sizes (NSE public lot file, via the backend) ------------------
  const [lots, setLots] = useState<Map<string, { lot: number | null; contractMonth: string | null }>>(new Map());
  const [lotError, setLotError] = useState<string | null>(null);
  const lotKey = symbols.join(',');
  useEffect(() => {
    if (!lotKey) return;
    let active = true;
    getRayfinClient()
      .then((client) => client.functions.getLotSizes.invoke({ symbols: lotKey.split(',') }, { timeoutMs: 30_000 }))
      .then(
        (rows) => {
          if (!active) return;
          setLots(new Map(rows.map((r) => [r.symbol, { lot: r.lot, contractMonth: r.contractMonth }])));
          setLotError(null);
        },
        (error: unknown) => {
          if (active) setLotError(message(error));
        }
      );
    return () => {
      active = false;
    };
  }, [lotKey]);
  const lotFor = (symbol: string) => lots.get(symbol.toUpperCase());

  // ---- Planner -------------------------------------------------------------
  const [selected, setSelected] = useState<string | null>(null);
  const [budget, setBudget] = useState('100000');
  const [maxLoss, setMaxLoss] = useState('1000');
  const [stopPct, setStopPct] = useState('1.5');
  const [targetR, setTargetR] = useState('2');
  const [entryOverride, setEntryOverride] = useState('');

  const selectedRow = rows.find((row) => row.symbol === selected && row.priceCents !== null) ?? null;
  const entryCents = entryOverride
    ? Math.round(Number(entryOverride) * 100)
    : (selectedRow?.priceCents ?? NaN);
  const stopCents = Math.floor(entryCents * (1 - Number(stopPct) / 100));
  const plan = selectedRow
    ? buildPlan({
        entryCents,
        stopCents,
        budgetCents: Math.round(Number(budget) * 100),
        maxLossCents: Math.round(Number(maxLoss) * 100),
        targetR: Number(targetR),
      })
    : null;

  const inputClass =
    'w-full rounded-md border border-input bg-background px-300 py-200 text-300 text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring';

  return (
    <div className="flex flex-col gap-600">
        <div className="flex flex-wrap items-center justify-between gap-400">
          <p className="text-300 text-muted-foreground">
            Your own tickers: 20-day breakout scan and position sizing on live daily prices.
          </p>
          <div className="flex items-center gap-300">
            <span className="text-200 text-muted-foreground" aria-live="polite">
              {lastRefresh ? `Refreshed ${formatTime(lastRefresh)}` : 'Not refreshed this session'}
            </span>
            <button
              type="button"
              onClick={() => void refresh()}
              disabled={refreshing || symbols.length === 0}
              className="inline-flex items-center gap-200 rounded-md bg-primary px-400 py-200 text-300 font-semibold text-primary-foreground disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <RefreshCw className={cn('icon-size-200', refreshing && 'animate-spin')} aria-hidden="true" />
              {refreshing ? 'Refreshing…' : 'Refresh prices'}
            </button>
          </div>
        </div>

        {refreshError ? <ErrorState message={`Refresh failed: ${refreshError}`} onRetry={() => void refresh()} /> : null}

        <div className="grid gap-600 lg:grid-cols-[280px_1fr]">
          {/* Watchlist */}
          <section aria-labelledby="watch-title" className="glass flex flex-col gap-300 rounded-3xl p-500">
            <h2 id="watch-title" className="text-400 font-semibold">Watchlist</h2>
            <form onSubmit={onAdd} className="flex gap-200">
              <label htmlFor="new-symbol" className="sr-only">Ticker symbol</label>
              <input
                id="new-symbol"
                value={newSymbol}
                onChange={(e) => setNewSymbol(e.target.value)}
                placeholder="Add ticker, e.g. TSLA"
                maxLength={24}
                className={inputClass}
                aria-invalid={Boolean(addError)}
              />
              <button
                type="submit"
                disabled={!cleaned || Boolean(addError) || full || watch.pending}
                aria-label="Add ticker"
                className="rounded-md border border-border px-300 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Plus className="icon-size-200" />
              </button>
            </form>
            {addError ? <p className="text-200 text-destructive">{addError}</p> : null}
            {full ? <p className="text-200 text-muted-foreground">Watchlist is full ({MAX_WATCH} tickers).</p> : null}
            {watch.error ? <ErrorState message={watch.error} onRetry={watch.clearError} /> : null}

            {watch.status === 'loading' ? (
              <LoadingState rows={4} />
            ) : watch.status === 'error' ? (
              <ErrorState message={watch.error ?? 'Could not load your watchlist.'} onRetry={watch.refresh} />
            ) : watch.items.length === 0 ? (
              <EmptyState title="No tickers yet" hint="Add a ticker above, then press Refresh." />
            ) : (
              <ul className="flex flex-col gap-100">
                {watch.items.map((item) =>
                  confirming === item.id ? (
                    <li key={item.id}>
                      <ConfirmDelete
                        label={item.symbol}
                        pending={watch.pending}
                        onCancel={() => setConfirming(null)}
                        onConfirm={() => {
                          void watch.remove(item.id);
                          setConfirming(null);
                        }}
                      />
                    </li>
                  ) : (
                    <li key={item.id} className="flex items-center justify-between rounded-md px-200 py-100 hover:bg-hover">
                      <button
                        type="button"
                        onClick={() => setSelected(item.symbol)}
                        className={cn(
                          'font-mono text-300 font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          selected === item.symbol && 'text-brand-foreground'
                        )}
                      >
                        {item.symbol}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirming(item.id)}
                        aria-label={`Remove ${item.symbol}`}
                        className="rounded-md p-100 text-muted-foreground hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <Trash2 className="icon-size-200" />
                      </button>
                    </li>
                  )
                )}
              </ul>
            )}
          </section>

          <div className="flex flex-col gap-600">
            {/* Market board */}
            <section aria-labelledby="board-title" className="glass rounded-3xl p-500">
              <div className="mb-300 flex flex-wrap items-baseline justify-between gap-200">
                <h2 id="board-title" className="text-400 font-semibold">Market board</h2>
                <p className="text-200 text-muted-foreground">Click a row to plan a trade.</p>
              </div>
              {savedStatus === 'error' ? (
                <ErrorState message={`Could not load saved prices: ${savedError ?? ''}`} onRetry={loadSaved} />
              ) : watch.status === 'loading' || savedStatus === 'loading' ? (
                <LoadingState rows={3} />
              ) : rows.length === 0 ? (
                <EmptyState title="Nothing to show" hint="Add tickers to your watchlist first." />
              ) : (
                <div className="flex flex-col gap-300">
                <FilterBar
                  shown={boardRows.length}
                  total={rows.length}
                  active={boardFiltered}
                  onReset={() => { setBoardQuery(''); setSignal('all'); setBoardSort('added'); }}
                >
                  <SearchBox id="board-search" label="Search tickers" value={boardQuery} onChange={setBoardQuery} placeholder="Search ticker" />
                  <ChipGroup
                    label="Show"
                    options={[['all', 'All'], ['breakout', 'Breakouts'], ['below', 'Below high'], ['gainers', 'Up today'], ['losers', 'Down today']] as const}
                    value={signal}
                    onChange={setSignal}
                  />
                  <SortSelect
                    id="board-sort"
                    value={boardSort}
                    options={[['added', 'Date added'], ['change', 'Biggest gain'], ['symbol', 'A → Z']] as const}
                    onChange={setBoardSort}
                  />
                </FilterBar>
                {boardRows.length === 0 ? <EmptyState title="Nothing matches" hint="Loosen a filter." /> : null}
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-300">
                    <thead className="text-200 uppercase tracking-wide text-muted-foreground">
                      <tr className="border-b border-border">
                        <th className="py-200 pr-300 font-semibold">Ticker</th>
                        <th className="py-200 pr-300 text-right font-semibold">Last</th>
                        <th className="py-200 pr-300 text-right font-semibold">Change</th>
                        <th className="py-200 pr-300 text-right font-semibold">20-day high</th>
                        <th className="py-200 pr-300 text-right font-semibold">F&amp;O lot</th>
                        <th className="py-200 pr-300 font-semibold">Signal</th>
                        <th className="py-200 pr-300 font-semibold">30 days</th>
                        <th className="py-200 font-semibold">As of</th>
                      </tr>
                    </thead>
                    <tbody>
                      {boardRows.map((row) => {
                        const pct =
                          row.priceCents !== null && row.prevCloseCents !== null
                            ? changePct(row.priceCents, row.prevCloseCents)
                            : null;
                        return (
                          <tr
                            key={row.symbol}
                            onClick={() => setSelected(row.symbol)}
                            className={cn(
                              'cursor-pointer border-b border-border last:border-0 hover:bg-hover',
                              selected === row.symbol && 'bg-accent'
                            )}
                          >
                            <td className="py-200 pr-300 font-mono font-semibold">{row.symbol}</td>
                            {row.error ? (
                              <td colSpan={7} className="py-200 text-destructive">{row.error}</td>
                            ) : row.priceCents === null ? (
                              <td colSpan={7} className="py-200 text-muted-foreground">No data yet. Press Refresh.</td>
                            ) : (
                              <>
                                <td className="py-200 pr-300 text-right font-mono tabular-nums">{formatInr(row.priceCents)}</td>
                                <td className={cn('py-200 pr-300 text-right font-mono tabular-nums', (pct ?? 0) >= 0 ? 'text-success' : 'text-destructive')}>
                                  {pct === null ? '—' : `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`}
                                </td>
                                <td className="py-200 pr-300 text-right font-mono tabular-nums">{formatInr(row.high20Cents)}</td>
                                <td className="py-200 pr-300 text-right font-mono tabular-nums">
                                  {lots.size === 0 ? '…' : lotFor(row.symbol)?.lot?.toLocaleString('en-IN') ?? <span className="text-muted-foreground">Not F&amp;O</span>}
                                </td>
                                <td className="py-200 pr-300">
                                  <span
                                    className={cn(
                                      'rounded-full px-200 py-100 text-200 font-semibold',
                                      row.breakout ? 'bg-success/15 text-success' : 'bg-muted text-muted-foreground'
                                    )}
                                  >
                                    {row.breakout ? 'Breakout' : 'Below high'}
                                  </span>
                                </td>
                                <td className="py-200 pr-300">
                                  <Sparkline values={row.closesCents} up={(pct ?? 0) >= 0} />
                                </td>
                                <td className="py-200 text-200 text-muted-foreground">
                                  {formatTime(row.asOf)}
                                  {row.source === 'saved' ? ' · saved' : ''}
                                </td>
                              </>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                </div>
              )}
            </section>

            {/* Planner */}
            <section aria-labelledby="plan-title" className="glass rounded-3xl p-500">
              <div className="mb-300 flex flex-wrap items-baseline justify-between gap-200">
                <h2 id="plan-title" className="text-400 font-semibold">
                  Trade plan{selectedRow ? ` · ${selectedRow.symbol}` : ''}
                </h2>
                <p className="text-200 text-muted-foreground">Plan only. No orders are placed.</p>
              </div>
              {!selectedRow ? (
                <EmptyState title="Pick a ticker" hint="Select a ticker with a price on the board to size a long trade." />
              ) : (
                <div className="grid gap-600 md:grid-cols-2">
                  <div className="grid grid-cols-2 gap-300">
                    {[
                      { id: 'entry', label: 'Entry (₹)', value: entryOverride, set: setEntryOverride, placeholder: (selectedRow.priceCents! / 100).toFixed(2) },
                      { id: 'stop', label: 'Stop below entry (%)', value: stopPct, set: setStopPct },
                      { id: 'budget', label: 'Budget (₹)', value: budget, set: setBudget },
                      { id: 'maxloss', label: 'Max loss per trade (₹)', value: maxLoss, set: setMaxLoss },
                      { id: 'target', label: 'Target (R multiple)', value: targetR, set: setTargetR },
                    ].map((field) => (
                      <div key={field.id} className="flex flex-col gap-100">
                        <label htmlFor={field.id} className="text-200 text-muted-foreground">{field.label}</label>
                        <input
                          id={field.id}
                          inputMode="decimal"
                          value={field.value}
                          placeholder={field.placeholder}
                          onChange={(e) => field.set(e.target.value)}
                          className={inputClass}
                        />
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-col gap-300">
                    {plan && plan.ok ? (
                      <>
                        <div className="flex items-center gap-200">
                          <span className="rounded-full bg-success/15 px-300 py-100 text-200 font-semibold text-success">PASS</span>
                          <span className="text-200 text-muted-foreground">
                            Sized by {plan.limitedBy === 'max-loss' ? 'your max loss' : 'your budget'}
                          </span>
                        </div>
                        <dl className="grid grid-cols-2 gap-x-400 gap-y-200 text-300">
                          {[
                            ['Shares', plan.shares.toLocaleString()],
                            ['Position', formatInr(plan.positionCents)],
                            ['Entry', formatInr(entryCents)],
                            ['Stop', formatInr(stopCents)],
                            ['Target', formatInr(plan.targetCents)],
                            ['Loss at stop', formatInr(plan.lossAtStopCents)],
                            ['Gain at target', formatInr(plan.gainAtTargetCents)],
                          ].map(([term, value]) => (
                            <div key={term} className="flex flex-col">
                              <dt className="text-200 text-muted-foreground">{term}</dt>
                              <dd className="font-mono font-semibold tabular-nums">{value}</dd>
                            </div>
                          ))}
                        </dl>
                        <div className="grid gap-200 rounded-2xl bg-muted/60 p-300 text-300">
                          <p className="text-200 font-bold uppercase tracking-wider text-muted-foreground">If you put in ₹1</p>
                          <p>
                            At target ₹1 becomes{' '}
                            <span className="font-mono font-bold text-success">₹{(plan.targetCents / entryCents).toFixed(3)}</span>{' '}
                            <span className="text-success">({(((plan.targetCents - entryCents) / entryCents) * 100).toFixed(2)}%)</span>
                            ; at stop{' '}
                            <span className="font-mono font-bold text-destructive">₹{(stopCents / entryCents).toFixed(3)}</span>{' '}
                            <span className="text-destructive">(−{(((entryCents - stopCents) / entryCents) * 100).toFixed(2)}%)</span>
                          </p>
                          <p className="text-200 text-muted-foreground">
                            Per share: <span className="font-semibold text-success">+{formatInr(plan.targetCents - entryCents)}</span> at target,{' '}
                            <span className="font-semibold text-destructive">−{formatInr(entryCents - stopCents)}</span> at stop.
                          </p>
                        </div>
                        {(() => {
                          const info = lotFor(selectedRow.symbol);
                          if (lots.size === 0 && !lotError) return <p className="text-200 text-muted-foreground">Loading F&amp;O lot size…</p>;
                          if (lotError) return <p className="text-200 text-muted-foreground">Lot size unavailable: {lotError}</p>;
                          if (!info?.lot) return <p className="text-200 text-muted-foreground">{selectedRow.symbol} is not in NSE’s F&amp;O segment, so there is no lot size.</p>;
                          const lot = info.lot;
                          return (
                            <div className="grid gap-200 rounded-2xl border border-border p-300 text-300">
                              <p className="text-200 font-bold uppercase tracking-wider text-muted-foreground">
                                1 F&amp;O lot · {lot.toLocaleString('en-IN')} shares{info.contractMonth ? ` (${info.contractMonth})` : ''}
                              </p>
                              <dl className="grid grid-cols-3 gap-200">
                                <div><dt className="text-200 text-muted-foreground">Value of 1 lot</dt><dd className="font-mono font-semibold">{formatInr(entryCents * lot)}</dd></div>
                                <div><dt className="text-200 text-muted-foreground">Profit at target</dt><dd className="font-mono font-semibold text-success">+{formatInr((plan.targetCents - entryCents) * lot)}</dd></div>
                                <div><dt className="text-200 text-muted-foreground">Loss at stop</dt><dd className="font-mono font-semibold text-destructive">−{formatInr((entryCents - stopCents) * lot)}</dd></div>
                              </dl>
                              <p className="text-200 text-muted-foreground">Futures exposure for one lot on the same levels. Margin needed is lower than the lot value; check with your broker.</p>
                            </div>
                          );
                        })()}
                      </>
                    ) : (
                      <div className="flex flex-col gap-200">
                        <span className="w-fit rounded-full bg-destructive/15 px-300 py-100 text-200 font-semibold text-destructive">BLOCK</span>
                        <p className="text-300">{plan && !plan.ok ? plan.reason : 'Enter the plan values.'}</p>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </section>
          </div>
        </div>

        <p className="text-200 text-muted-foreground">
          Prices: free Yahoo Finance daily data (may be delayed), fetched by the app's backend function.
          Your watchlist and latest prices are saved to this app's Fabric backend.
        </p>
    </div>
  );
}
