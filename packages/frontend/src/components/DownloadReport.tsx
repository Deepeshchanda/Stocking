import { useState } from 'react';
import { Check, FileDown, LoaderCircle } from 'lucide-react';

import type { LiveMap } from '@/lib/live-quotes';
import { getRayfinClient } from '@/lib/rayfin-client';
import { cn } from '@/lib/utils';

type State = { kind: 'idle' } | { kind: 'busy' } | { kind: 'done'; name: string } | { kind: 'error'; message: string };

const message = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong.');

/** Downloads every page of the report except the watchlist as one PDF file. */
export function DownloadReport() {
  const [state, setState] = useState<State>({ kind: 'idle' });

  const run = async () => {
    setState({ kind: 'busy' });
    try {
      const client = await getRayfinClient();
      const [report, accuracy, pdf] = await Promise.all([
        client.functions.getScreener.invoke(undefined, { timeoutMs: 30_000 }),
        client.functions.getAccuracy.invoke(undefined, { timeoutMs: 30_000 }).catch(() => null),
        import('@/lib/report-pdf'),
      ]);
      if (!report.ok) throw new Error(report.error ?? 'The report is not available yet. Load fresh data first.');
      const symbols = [...new Set([...report.ideas.map((i) => i.symbol), ...report.fno.map((f) => f.symbol)])];
      // Live prices are a bonus: if they fail, the PDF uses the scan's closing prices.
      const quotes = symbols.length
        ? await client.functions.getLiveQuotes.invoke({ symbols }, { timeoutMs: 45_000 }).catch(() => [])
        : [];
      const live: LiveMap = new Map(quotes.map((q) => [q.symbol, q]));
      const name = pdf.downloadReportPdf(report, accuracy, live);
      setState({ kind: 'done', name });
      window.setTimeout(() => setState({ kind: 'idle' }), 5000);
    } catch (error) {
      setState({ kind: 'error', message: message(error) });
    }
  };

  const busy = state.kind === 'busy';
  return (
    <div className="flex flex-col items-end gap-100">
      <button
        type="button"
        onClick={() => void run()}
        disabled={busy}
        className={cn(
          'glass inline-flex items-center gap-200 rounded-full px-400 py-200 text-300 font-semibold transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-wait',
          state.kind === 'done' && 'text-success'
        )}
      >
        {busy ? (
          <LoaderCircle className="icon-size-200 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        ) : state.kind === 'done' ? (
          <Check className="icon-size-200" aria-hidden="true" />
        ) : (
          <FileDown className="icon-size-200" aria-hidden="true" />
        )}
        {busy ? 'Building PDF…' : state.kind === 'done' ? 'PDF downloaded' : 'Download PDF'}
      </button>
      <span className="sr-only" aria-live="polite">
        {state.kind === 'done' ? `Downloaded ${state.name}` : state.kind === 'error' ? state.message : ''}
      </span>
      {state.kind === 'error' ? (
        <p role="alert" className="max-w-[320px] text-right text-200 text-destructive">
          Could not build the PDF: {state.message}
        </p>
      ) : null}
    </div>
  );
}
