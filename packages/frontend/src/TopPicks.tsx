import { useState, type CSSProperties } from 'react';
import { ArrowUpRight, RotateCcw, RotateCw, Trophy } from 'lucide-react';

import type { LiveMap } from '@/lib/live-quotes';
import { selectTopPicks, type Idea, type Sector, type TopPick as Pick } from '@/lib/top-picks';
import { cn } from '@/lib/utils';
import { FirstSuggested } from '@/components/FirstSuggested';

const inr = (value: number | null) =>
  value === null ? '—' : `₹${value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const move = (from: number | null, to: number | null) =>
  from === null || to === null || from === 0 ? null : ((to - from) / from) * 100;
const pct = (value: number | null) => (value === null ? '' : `${value > 0 ? '+' : ''}${value.toFixed(1)}%`);

const MEDALS = ['🥇', '🥈', '🥉'];
const GLOWS = ['var(--color-accent)', 'var(--color-primary)', 'var(--color-success)'];
const num = (value: number | null, digits = 1, suffix = '') => (value === null ? '—' : `${value.toFixed(digits)}${suffix}`);

/** Top pick as a flip card: the trade on the front, the reasoning on the back. */
function PickCard({ pick, rank, priceNow, runAt }: { pick: Pick; rank: number; priceNow: number | null; runAt: string | null }) {
  const { idea } = pick;
  const [flipped, setFlipped] = useState(false);
  const medal = MEDALS[rank] ?? '⭐';
  const stats: Array<[string, string]> = [
    ['Net score', idea.netScore === null ? '—' : `${idea.netScore > 0 ? '+' : ''}${idea.netScore}`],
    ['RSI (14)', num(idea.rsi)],
    ['ADX', num(idea.adx)],
    ['1-month', pct(idea.ret1m) || '—'],
    ['Volume', num(idea.volRatio, 1, '×')],
    ['To 52w high', idea.roomTo52wHighPct === null ? '—' : `${idea.roomTo52wHighPct.toFixed(1)}%`],
  ];
  const extraWhy = idea.why.filter((w) => !pick.reasons.includes(w));

  return (
    <article
      className={cn('flip-card min-w-0', flipped && 'col-span-full')}
      data-flipped={flipped ? 'true' : 'false'}
      aria-label={`Top pick ${rank + 1}: ${idea.symbol}`}
    >
      <div className="flip-inner">
        {/* Front: the trade */}
        <button
          type="button"
          onClick={() => setFlipped(true)}
          inert={flipped}
          aria-hidden={flipped}
          aria-label={`${idea.symbol}: show why it is top pick ${rank + 1}`}
          style={{ '--glow': GLOWS[rank] ?? 'var(--color-primary)' } as CSSProperties}
          className="flip-face flip-front flip-glow group flex flex-col gap-400 rounded-3xl border border-border bg-card p-500 text-left shadow-sm transition-shadow hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <div className="flex items-start justify-between gap-200">
            <div className="flex min-w-0 items-start gap-300">
              <span className="text-hero-800 leading-none" aria-hidden="true">{medal}</span>
              <div className="min-w-0">
                <p className="text-100 font-bold uppercase tracking-widest text-muted-foreground">Top pick #{rank + 1}</p>
                <h3 className="break-words font-mono text-600 font-bold leading-tight">{idea.symbol}</h3>
                <p className="break-words text-200 text-muted-foreground">{idea.company}{pick.sector ? ` · ${pick.sector.name}` : ''}</p>
              </div>
            </div>
            <span className="shrink-0 rounded-full bg-secondary px-300 py-100 text-200 font-bold text-secondary-foreground">{idea.setup}</span>
          </div>
          <span className={cn('w-fit rounded-full px-300 py-100 text-200 font-bold', pick.status.tone)}>{pick.status.label}</span>
          <FirstSuggested firstSuggested={idea.firstSuggested} firstPrice={idea.firstPrice} priceNow={priceNow} runAt={runAt} side={idea.side} />
          <div className="grid grid-cols-1 gap-200 rounded-2xl bg-muted/60 p-300 text-center min-[420px]:grid-cols-3">
            {([
              [idea.entryStyle || 'Entry', idea.entry, null, ''],
              ['Stop', idea.stop, move(idea.entry, idea.stop), 'text-destructive'],
              ['Target', idea.target1, move(idea.entry, idea.target1), 'text-success'],
            ] as const).map(([label, value, change, tone]) => (
              <div key={label} className="min-w-0">
                <p className="text-100 font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
                <p className={cn('whitespace-nowrap font-mono text-300 font-bold tabular-nums', tone)}>{inr(value)}</p>
                {change !== null ? <p className={cn('whitespace-nowrap font-mono text-200 tabular-nums', tone)}>{pct(change)}</p> : null}
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-x-400 gap-y-100 text-200 text-muted-foreground">
            <span>Reward : risk <b className="font-mono text-foreground">{num(idea.rewardRisk, 1, '×')}</b></span>
            <span>Risk <b className="font-mono text-foreground">{num(idea.riskPct, 1, '%')}</b></span>
            <span>{idea.holdingPeriod}</span>
          </div>
          <span className="inline-flex items-center gap-200 text-300 font-semibold text-brand-foreground">
            Tap to see why
            <RotateCw className="icon-size-200 transition-transform group-hover:rotate-90 motion-reduce:transition-none" aria-hidden="true" />
          </span>
        </button>

        {/* Back: the reasoning */}
        <div
          inert={!flipped}
          aria-hidden={!flipped}
          style={{ '--glow': GLOWS[rank] ?? 'var(--color-primary)' } as CSSProperties}
          className="flip-face flip-back flip-glow flex min-w-0 flex-col gap-500 rounded-3xl border border-primary/30 bg-card p-500 shadow-lg md:p-700"
        >
          <header className="flex flex-wrap items-start justify-between gap-300">
            <div className="flex min-w-0 items-start gap-300">
              <span className="text-hero-800 leading-none" aria-hidden="true">{medal}</span>
              <div className="min-w-0">
                <p className="text-100 font-bold uppercase tracking-widest text-brand-foreground">Why it’s top pick #{rank + 1}</p>
                <h3 className="font-mono text-600 font-bold leading-tight">{idea.symbol}</h3>
                <p className="text-200 text-muted-foreground">{idea.company}{pick.sector ? ` · ${pick.sector.name}` : ''} · {idea.setup}</p>
              </div>
            </div>
            <div className="flex items-center gap-200">
              <span className="hidden rounded-full bg-muted px-300 py-100 font-mono text-200 font-bold sm:inline">
                {inr(idea.entry)} → {inr(idea.target1)}
              </span>
              <button
                type="button"
                onClick={() => setFlipped(false)}
                aria-label={`Flip ${idea.symbol} back to the trade`}
                className="inline-flex shrink-0 items-center gap-100 rounded-full border border-border bg-card px-300 py-200 text-200 font-semibold hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <RotateCcw className="icon-size-100" aria-hidden="true" /> Back to trade
              </button>
            </div>
          </header>

          <div className="grid gap-500 md:grid-cols-[1.4fr_1fr] xl:grid-cols-[1.4fr_1fr_1fr]">
            <section className="flex flex-col gap-200" aria-label="Reasons">
              <p className="text-200 font-bold uppercase tracking-wider text-success">Why it was picked</p>
              <ul className="flex flex-col gap-200 text-300">
                {pick.reasons.map((r) => (
                  <li key={r} className="flex gap-200 font-semibold"><span className="text-success" aria-hidden="true">▲</span>{r}</li>
                ))}
                {extraWhy.slice(0, 5).map((r) => (
                  <li key={r} className="flex gap-200 text-muted-foreground"><span className="text-success/70" aria-hidden="true">▴</span>{r}</li>
                ))}
              </ul>
            </section>

            <section className="flex flex-col gap-200" aria-label="Key numbers">
              <p className="text-200 font-bold uppercase tracking-wider text-brand-foreground">Key numbers</p>
              <dl className="grid grid-cols-2 gap-200 rounded-2xl bg-muted/60 p-300 min-[420px]:grid-cols-3 md:grid-cols-2">
                {stats.map(([label, value]) => (
                  <div key={label} className="min-w-0">
                    <dt className="text-100 font-semibold uppercase tracking-wider text-muted-foreground">{label}</dt>
                    <dd className="font-mono text-300 font-bold tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>
            </section>

            <section className="flex flex-col gap-200 md:col-span-2 xl:col-span-1" aria-label="Risks">
              <p className="text-200 font-bold uppercase tracking-wider text-destructive">Watch out</p>
              {idea.risks.length ? (
                <ul className="flex flex-col gap-100 text-300">
                  {idea.risks.slice(0, 4).map((r) => (
                    <li key={r} className="flex gap-200"><span className="text-destructive" aria-hidden="true">▼</span>{r}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-300 text-muted-foreground">No specific risk flagged. Still use the stop at {inr(idea.stop)}.</p>
              )}
              <a
                href={`https://www.google.com/finance/quote/${encodeURIComponent(idea.symbol)}:NSE`}
                target="_blank"
                rel="noreferrer noopener"
                className="mt-200 inline-flex w-fit items-center gap-100 text-200 font-semibold text-brand-foreground hover:underline"
              >
                Check the chart on Google Finance <ArrowUpRight className="icon-size-100" aria-hidden="true" />
              </a>
            </section>
          </div>
        </div>
      </div>
    </article>
  );
}

export function TopPicksSection({ ideas, sectors, live, runAt }: { ideas: Idea[]; sectors: Sector[]; live: LiveMap; runAt: string | null }) {
  const { picks, considered, skippedGap } = selectTopPicks(ideas, sectors, live);
  return (
    <section aria-labelledby="top-title" className="flex flex-col gap-400">
      <div className="flex flex-col gap-100">
        <span className="inline-flex items-center gap-200 text-200 font-semibold uppercase tracking-widest text-brand-foreground">
          <Trophy className="icon-size-200" aria-hidden="true" /> Top picks
        </span>
        <h2 id="top-title" className="text-hero-700 font-bold leading-tight">
          {picks.length ? `Today’s ${picks.length} most reliable setup${picks.length > 1 ? 's' : ''}` : 'No high-conviction setup today'}
        </h2>
        <p className="text-300 text-muted-foreground">
          Only fresh, strong-bullish longs that move with the market, sit in a sector that is not under pressure, risk at most 6% and offer at least 1.8× reward.
          {` ${considered} idea${considered === 1 ? '' : 's'} passed the first filters today.`}
          {skippedGap.length ? ` Skipped because the live price is already past the target or stop: ${skippedGap.join(', ')}.` : ''}
        </p>
      </div>
      {picks.length ? (
        <div className="grid items-start gap-400 md:grid-cols-2 xl:grid-cols-3">
          {picks.map((p, i) => {
            const quote = live.get(p.idea.symbol);
            const priceNow = quote?.ok && quote.price !== null ? quote.price : p.idea.close;
            return <PickCard key={p.idea.symbol} pick={p} rank={i} priceNow={priceNow} runAt={runAt} />;
          })}
        </div>
      ) : (
        <p className="glass rounded-3xl p-500 text-300">
          No stock clears every check right now. That is a valid answer: sitting out is better than forcing a weak trade. See ✨ Ideas for the full list.
        </p>
      )}
      <p className="text-200 text-muted-foreground">
        A rule-based shortlist from today’s data, not a prediction. Use the stop on every trade. Not investment advice.
      </p>
    </section>
  );
}
