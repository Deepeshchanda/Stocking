import { useEffect, useState } from 'react';
import type { AppFunctionsSchema } from '@rayfin-app/functions/types';

import { getRayfinClient } from '@/lib/rayfin-client';

export type LiveQuote = AppFunctionsSchema['getLiveQuotes']['output'][number];
export type LiveMap = Map<string, LiveQuote>;

const LIVE_REFRESH_MS = 60_000;

const message = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong.');

/** Short IST date-time, e.g. "16 Nov, 3:03 pm". */
export function shortIst(value: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
}

/** Live prices for the given symbols, refreshed every minute while the tab is visible. */
export function useLiveQuotes(symbols: string[]): { quotes: LiveMap; updatedAt: Date | null; error: string | null } {
  const key = [...new Set(symbols)].sort().join(',');
  const [quotes, setQuotes] = useState<LiveMap>(new Map());
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!key) return;
    let active = true;
    const list = key.split(',');
    const load = () => {
      if (document.visibilityState !== 'visible') return;
      getRayfinClient()
        .then((client) => client.functions.getLiveQuotes.invoke({ symbols: list }, { timeoutMs: 45_000 }))
        .then(
          (rows) => {
            if (!active) return;
            setQuotes(new Map(rows.map((row) => [row.symbol, row])));
            setUpdatedAt(new Date());
            setError(null);
          },
          (err: unknown) => {
            if (active) setError(message(err));
          }
        );
    };
    load();
    const timer = window.setInterval(load, LIVE_REFRESH_MS);
    document.addEventListener('visibilitychange', load);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', load);
    };
  }, [key]);

  return { quotes, updatedAt, error };
}

