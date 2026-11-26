import { useEffect, useState } from 'react';
import { BookOpen, Sparkles } from 'lucide-react';

import { shuffledGlossary } from '@/lib/glossary';
import { cn } from '@/lib/utils';

/** What the screener is working through, shown one line at a time while a scan runs. */
const TICKER = [
  'Pulling the latest prices for 218 NSE stocks',
  'Calculating 20, 50 and 200-day moving averages',
  'Checking 23 candlestick patterns',
  'Looking for 20-day and 52-week breakouts',
  'Reading RSI, MACD and Stochastic momentum',
  'Confirming moves with volume',
  'Looking for reversals near 52-week lows',
  'Removing stocks that have already run up',
  'Setting entry, stop and target levels',
  'Matching F&O lot sizes and strikes',
  'Collecting market headlines',
  'Comparing with the previous scan for new picks',
];

const elapsedLabel = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/** Flat, split-shaded wheel. */
function Wheel({ cx, animated }: { cx: number; animated: boolean }) {
  return (
    <g className={animated ? 'scene-wheel' : undefined}>
      <circle cx={cx} cy="94" r="14" className="d-tire" />
      <path d={`M${cx} 80 a14 14 0 0 0 0 28 Z`} className="d-tire-dark" />
      <circle cx={cx} cy="94" r="7" className="d-rim" />
      <circle cx={cx} cy="94" r="3" className="d-hub" />
    </g>
  );
}

/**
 * Flat dump truck facing left (cab on the left, tipper at the rear/right),
 * drawn in local coordinates 0–180 × 20–108.
 */
function FlatTruck({ animated }: { animated: boolean }) {
  return (
    <g>
      {/* Tipper body pivots on its rear-bottom corner */}
      <g className={animated ? 'scene-bed' : undefined}>
        <polyline points="80,38 72,24 86,16" className="fill-none stroke-[#4d4d4d]" strokeWidth="6" strokeLinejoin="round" strokeLinecap="round" />
        <rect x="70" y="38" width="108" height="40" rx="3" className="d-bed" />
        {[80, 102, 124, 146].map((x) => (
          <rect key={x} x={x} y="45" width="14" height="26" rx="1.5" className="d-slat" />
        ))}
      </g>
      {/* Chassis */}
      <rect x="38" y="78" width="140" height="12" rx="2" className="d-chassis" />
      {/* Cab */}
      <path d="M12 28 H40 a4 4 0 0 1 4 4 V92 H0 V40 a12 12 0 0 1 12 -12 Z" className="d-cab" />
      <rect x="5" y="36" width="25" height="22" rx="2" className="d-window" />
      <rect x="27" y="66" width="11" height="2.5" rx="1.2" className="d-handle" />
      <path d="M2 94 a20 20 0 0 1 40 0" className="fill-none stroke-[#ff6b5e]" strokeWidth="6" />
      <Wheel cx={22} animated={animated} />
      <Wheel cx={120} animated={animated} />
      <Wheel cx={150} animated={animated} />
    </g>
  );
}

/**
 * Trucks take turns from each side: one reverses in from the left, tips into the
 * bin and drives off; then a mirrored truck does the same from the right.
 */
function DumpScene() {
  return (
    <svg viewBox="30 4 478 110" className="h-auto w-full max-w-[340px]" aria-hidden="true">
      <line x1="30" y1="109" x2="508" y2="109" className="stroke-border" strokeWidth="2" />
      <rect x="241" y="74" width="56" height="33" rx="2" className="d-load scene-fill" />
      <path d="M238 66 V104 a4 4 0 0 0 4 4 H296 a4 4 0 0 0 4 -4 V66" className="d-bin" />
      <g>
        <path d="M231 76 Q 244 80 252 102" className="d-stream scene-stream" />
        <g className="scene-truck">
          <FlatTruck animated />
        </g>
      </g>
      {/* Mirror image around the bin's centre line (x = 269), half a cycle later */}
      <g transform="translate(538 0) scale(-1 1)" className="scene-late">
        <path d="M231 76 Q 244 80 252 102" className="d-stream scene-stream" />
        <g className="scene-truck">
          <FlatTruck animated />
        </g>
      </g>
    </svg>
  );
}

/** One notebook's progress inside a refresh. */
export interface ScanJob {
  notebook: string;
  label: string;
  status: string | null;
}

const JOB_STATE: Record<string, { mark: string; className: string }> = {
  Completed: { mark: '✓', className: 'border-success/40 bg-success/10 text-success' },
  InProgress: { mark: '●', className: 'border-primary/40 bg-primary/10 text-brand-foreground' },
  Failed: { mark: '✕', className: 'border-destructive/40 bg-destructive/10 text-destructive' },
};

export interface ScanStripProps {
  runAt: string;
  details: string;
  phase: 'idle' | 'starting' | 'running' | 'loading';
  /** Fabric job status while running: NotStarted, InProgress, … */
  jobStatus: string | null;
  /** Per-notebook progress (all notebooks run in parallel). */
  jobs: ScanJob[];
  startedAt: number | null;
  justFinished: boolean;
  onRun(): void;
}

export function ScanStrip({ runAt, details, phase, jobStatus, jobs, startedAt, justFinished, onRun }: ScanStripProps) {
  const busy = phase !== 'idle';
  const [now, setNow] = useState(() => Date.now());
  const [tick, setTick] = useState(0);
  const [terms, setTerms] = useState(shuffledGlossary);
  const [termIndex, setTermIndex] = useState(0);

  useEffect(() => {
    if (!busy) return;
    const clockTimer = window.setInterval(() => setNow(Date.now()), 1000);
    const tickerTimer = window.setInterval(() => setTick((t) => t + 1), 3600);
    const termTimer = window.setInterval(() => setTermIndex((i) => i + 1), 6000);
    return () => {
      window.clearInterval(clockTimer);
      window.clearInterval(tickerTimer);
      window.clearInterval(termTimer);
      // Fresh random order for the next scan.
      setTerms(shuffledGlossary());
      setTermIndex(0);
    };
  }, [busy]);

  const elapsed = startedAt ? Math.max(0, (now - startedAt) / 1000) : 0;
  const warming = phase === 'starting' || jobStatus === 'NotStarted' || jobStatus === null;
  const sub = warming ? 'Fabric is starting a Spark session for the notebook' : TICKER[tick % TICKER.length];
  const term = terms[termIndex % terms.length];

  return (
    <div className={cn('w-full min-w-0 rounded-[calc(var(--radius-3xl)+2px)] p-[2px]', busy ? 'scan-ring' : 'bg-transparent')}>
      <div className="glass flex min-w-0 flex-wrap items-center justify-between gap-400 overflow-hidden rounded-3xl p-400">
        {busy ? (
          <div className="flex w-full min-w-0 flex-col items-center gap-200 text-center" role="status" aria-live="polite">
            <DumpScene />
            <div key={termIndex} className="term-card flex w-full max-w-[560px] flex-col gap-100 rounded-2xl border border-border bg-card/80 px-400 py-300 text-left">
              <span className="inline-flex items-center gap-100 text-100 font-bold uppercase tracking-widest text-brand-foreground">
                <BookOpen className="icon-size-100" aria-hidden="true" /> Did you know?
              </span>
              <p className="text-300 font-bold">{term.term}</p>
              <p className="text-300 text-muted-foreground">{term.meaning}</p>
            </div>
            <p key={warming ? 'warm' : tick} className="ticker-line max-w-full truncate text-200 text-muted-foreground">{sub}</p>
            {jobs.length ? (
              <div className="flex flex-wrap justify-center gap-100" aria-label={`${jobs.filter((j) => j.status === 'Completed').length} of ${jobs.length} notebooks done`}>
                {jobs.map((j) => {
                  const state = JOB_STATE[j.status ?? ''] ?? { mark: '○', className: 'border-border text-muted-foreground' };
                  return (
                    <span key={j.notebook} className={cn('inline-flex items-center gap-100 rounded-full border px-300 py-100 text-200 font-semibold', state.className)}>
                      <span aria-hidden="true">{state.mark}</span> {j.label}
                    </span>
                  );
                })}
              </div>
            ) : null}
            <div className="h-100 w-full max-w-[460px] overflow-hidden rounded-full bg-muted" aria-hidden="true">
              <div className="progress-sweep h-full rounded-full" />
            </div>
            <p className="font-mono text-200 tabular-nums text-muted-foreground">{elapsedLabel(elapsed)} elapsed · current data stays on screen until the new scan is ready</p>
          </div>
        ) : (
          <>
            <div className="min-w-0 text-300">
              <p className="text-200 font-semibold uppercase tracking-widest text-muted-foreground">Data as of</p>
              <p className="font-mono font-semibold">{runAt}</p>
              <p className="text-200 text-muted-foreground">{details}</p>
              {justFinished ? (
                <p className="pop-in mt-100 inline-flex items-center gap-100 rounded-full bg-success/15 px-300 py-100 text-200 font-bold text-success" role="status">
                  <Sparkles className="icon-size-100" aria-hidden="true" /> Fresh data loaded
                </p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={onRun}
              aria-label="Load fresh data: run a new market scan"
              title="Load fresh data"
              className="truck-button group flex shrink-0 items-center gap-300 rounded-full border border-border bg-card/80 py-200 pl-400 pr-500 transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="truck-wiggle inline-flex">
                <svg viewBox="-4 12 186 98" className="h-[40px] w-[76px]" aria-hidden="true">
                  <FlatTruck animated={false} />
                </svg>
              </span>
              <span className="text-300 font-bold">Load fresh data</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
}
