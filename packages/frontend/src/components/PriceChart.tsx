import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import type { AppFunctionsSchema } from '@rayfin-app/functions/types';

import { getRayfinClient } from '@/lib/rayfin-client';
import { cn } from '@/lib/utils';

type History = AppFunctionsSchema['getPriceHistory']['output'];

export interface ChartOption {
  /** Yahoo ticker, e.g. TATAGOLD.NS or GC=F. */
  ticker: string;
  label: string;
}

const RANGES = ['1D', '1W', '1M', '6M', '1Y', 'YTD', '5Y'] as const;
type Range = (typeof RANGES)[number];

const W = 800;
const H = 260;
const PAD_TOP = 14;
const PAD_BOTTOM = 10;

const money = (value: number | null, currency: string | null) => {
  if (value === null) return '—';
  const symbol = currency === 'INR' ? '₹' : currency === 'USD' ? '$' : '';
  return `${symbol}${value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

function formatTime(iso: string, range: Range) {
  const d = new Date(iso);
  if (range === '1D') return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
  if (range === '1W') return d.toLocaleString('en-IN', { weekday: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
  if (range === '5Y') return d.toLocaleDateString('en-IN', { month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
}

/** Price chart with range buttons (1D…5Y) and a selectable instrument. */
export function PriceChart({ options, title }: { options: ChartOption[]; title: string }) {
  const [ticker, setTicker] = useState(options[0]?.ticker ?? '');
  const [range, setRange] = useState<Range>('1Y');
  const [data, setData] = useState<History | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const cache = useRef(new Map<string, History>());
  const key = `${ticker}|${range}`;
  const loading = !error && (data === null || `${data.ticker}|${data.range}` !== key);

  useEffect(() => {
    let active = true;
    const cached = cache.current.get(key);
    if (cached) {
      queueMicrotask(() => {
        if (active) {
          setData(cached);
          setError(null);
        }
      });
      return () => {
        active = false;
      };
    }
    getRayfinClient()
      .then((client) => client.functions.getPriceHistory.invoke({ ticker, range }, { timeoutMs: 30_000 }))
      .then(
        (result) => {
          if (!active) return;
          if (result.ok) cache.current.set(key, result);
          setData(result);
          setError(null);
        },
        (err: unknown) => {
          if (active) setError(err instanceof Error ? err.message : 'Could not load the chart.');
        }
      );
    return () => {
      active = false;
    };
  }, [key, ticker, range]);

  const geometry = useMemo(() => {
    if (!data?.ok || data.points.length < 2) return null;
    const values = data.points.map((p) => p.close);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || 1;
    const x = (i: number) => (i / (values.length - 1)) * W;
    const y = (v: number) => PAD_TOP + (1 - (v - min) / span) * (H - PAD_TOP - PAD_BOTTOM);
    const line = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
    return { line, area: `${line} L${W},${H} L0,${H} Z`, x, y, values };
  }, [data]);

  const up = (data?.changePct ?? 0) >= 0;
  const point = hover !== null && data?.ok ? data.points[hover] : null;
  const shownPrice = point ? point.close : data?.ok ? data.points[data.points.length - 1].close : null;

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    if (!geometry) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    setHover(Math.round(ratio * (geometry.values.length - 1)));
  };

  const selected = options.find((o) => o.ticker === ticker);
  const gradientId = `chart-fill-${up ? 'up' : 'down'}`;
  // Span of the returned history (first to last point), so render stays pure.
  const short = data?.ok && data.points.length > 1 && range === '5Y' &&
    Date.parse(data.points[data.points.length - 1].t) - Date.parse(data.points[0].t) < 4.5 * 365 * 86_400_000;

  return (
    <section aria-labelledby="chart-title" className="glass flex flex-col gap-300 rounded-3xl p-400">
      <div className="flex flex-wrap items-center justify-between gap-300">
        <h3 id="chart-title" className="text-400 font-bold">{title}</h3>
        <div role="radiogroup" aria-label="Chart range" className="flex flex-wrap gap-100 rounded-full bg-muted p-100">
          {RANGES.map((r) => (
            <button
              key={r}
              type="button"
              role="radio"
              aria-checked={range === r}
              onClick={() => { setRange(r); setHover(null); }}
              className={cn(
                'rounded-full px-300 py-100 font-mono text-200 font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                range === r ? 'bg-foreground text-background' : 'hover:bg-hover'
              )}
            >
              {r}
            </button>
          ))}
        </div>
      </div>
      <div role="radiogroup" aria-label="What to chart" className="flex flex-wrap gap-100">
        {options.map((o) => (
          <button
            key={o.ticker}
            type="button"
            role="radio"
            aria-checked={ticker === o.ticker}
            onClick={() => { setTicker(o.ticker); setHover(null); }}
            className={cn(
              'rounded-full border px-300 py-100 text-200 font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              ticker === o.ticker ? 'border-transparent bg-primary text-primary-foreground' : 'border-border hover:border-primary/50'
            )}
          >
            {o.label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-baseline gap-300" aria-live="polite">
        <span className="font-mono text-hero-700 font-bold tabular-nums leading-none">{money(shownPrice, data?.currency ?? null)}</span>
        {data?.ok && !loading ? (
          <span className={cn('rounded-full px-300 py-100 font-mono text-300 font-bold', up ? 'bg-success/15 text-success' : 'bg-destructive/15 text-destructive')}>
            {up ? '▲' : '▼'} {data.changePct === null ? '—' : `${data.changePct > 0 ? '+' : ''}${data.changePct.toFixed(2)}%`} {range === 'YTD' ? 'this year' : `in ${range}`}
          </span>
        ) : null}
        <span className="text-200 text-muted-foreground">
          {point ? formatTime(point.t, range) : selected?.label}
          {data?.ok && !loading ? ` · High ${money(data.high, data.currency)} · Low ${money(data.low, data.currency)}` : ''}
        </span>
      </div>

      <div className="relative h-[260px] w-full">
        {error ? (
          <p className="flex h-full items-center justify-center text-300 text-destructive">Chart unavailable: {error}</p>
        ) : loading || !data ? (
          <div className="h-full w-full animate-pulse rounded-2xl bg-muted motion-reduce:animate-none" aria-label="Loading chart" />
        ) : !data.ok || !geometry ? (
          <p className="flex h-full items-center justify-center text-300 text-muted-foreground">{data.error ?? 'No data for this range.'}</p>
        ) : (
          <svg
            viewBox={`0 0 ${W} ${H}`}
            preserveAspectRatio="none"
            className="h-full w-full touch-none overflow-visible"
            onPointerMove={onMove}
            onPointerLeave={() => setHover(null)}
            role="img"
            aria-label={`${selected?.label ?? ticker} price over ${range}, ${data.changePct ?? 0}% change`}
          >
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" className={up ? 'text-success' : 'text-destructive'} stopColor="currentColor" stopOpacity="0.28" />
                <stop offset="100%" className={up ? 'text-success' : 'text-destructive'} stopColor="currentColor" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path d={geometry.area} fill={`url(#${gradientId})`} />
            <path d={geometry.line} fill="none" strokeWidth="2.2" vectorEffect="non-scaling-stroke" className={up ? 'stroke-success' : 'stroke-destructive'} />
            {hover !== null ? (
              <>
                <line x1={geometry.x(hover)} x2={geometry.x(hover)} y1="0" y2={H} className="stroke-muted-foreground" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
                <circle cx={geometry.x(hover)} cy={geometry.y(geometry.values[hover])} r="5" className={up ? 'fill-success' : 'fill-destructive'} vectorEffect="non-scaling-stroke" />
              </>
            ) : null}
          </svg>
        )}
      </div>
      {data?.ok && !loading ? (
        <div className="flex justify-between text-200 text-muted-foreground">
          <span>{formatTime(data.points[0].t, range)}</span>
          <span>{formatTime(data.points[data.points.length - 1].t, range)}</span>
        </div>
      ) : null}
      {short ? <p className="text-200 text-muted-foreground">This fund has less than 5 years of history; the chart starts on its first available date.</p> : null}
    </section>
  );
}
