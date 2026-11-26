import { ArrowUpRight, Trophy } from 'lucide-react';

import type { LiveMap } from '@/lib/live-quotes';
import { selectTopPicks, type Idea, type Sector, type TopPick as Pick } from '@/lib/top-picks';
import { cn } from '@/lib/utils';

const inr = (value: number | null) =>
  value === null ? '—' : `₹${value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const move = (from: number | null, to: number | null) =>
  from === null || to === null || from === 0 ? null : ((to - from) / from) * 100;
const pct = (value: number | null) => (value === null ? '' : `${value > 0 ? '+' : ''}${value.toFixed(1)}%`);

function PickCard({ pick, rank }: { pick: Pick; rank: number }) {
  const { idea } = pick;
  return (
    <article className="glass lift flex flex-col gap-300 rounded-3xl p-500">
      <div className="flex flex-col gap-200">
        <div className="flex items-start gap-200">
          <span className="text-hero-700 leading-none" aria-hidden="true">{['🥇', '🥈', '🥉'][rank] ?? '⭐'}</span>
          <div className="min-w-0">
            <h3 className="break-words font-mono text-500 font-bold">{idea.symbol}</h3>
            <p className="break-words text-200 text-muted-foreground">{idea.company}{pick.sector ? ` · ${pick.sector.name}` : ''}</p>
          </div>
        </div>
        <span className={cn('w-fit rounded-full px-300 py-100 text-200 font-bold', pick.status.tone)}>{pick.status.label}</span>
      </div>
      <ul className="flex flex-col gap-100 text-300">
        {pick.reasons.map((r) => (
          <li key={r} className="flex gap-200"><span className="text-success" aria-hidden="true">▲</span>{r}</li>
        ))}
      </ul>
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
      <a
        href={`https://www.google.com/finance/quote/${encodeURIComponent(idea.symbol)}:NSE`}
        target="_blank"
        rel="noreferrer noopener"
        className="inline-flex w-fit items-center gap-100 text-200 font-semibold text-brand-foreground hover:underline"
      >
        Check the chart on Google Finance <ArrowUpRight className="icon-size-100" aria-hidden="true" />
      </a>
    </article>
  );
}

export function TopPicksSection({ ideas, sectors, live }: { ideas: Idea[]; sectors: Sector[]; live: LiveMap }) {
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
        <div className="grid gap-400 2xl:grid-cols-3">
          {picks.map((p, i) => <PickCard key={p.idea.symbol} pick={p} rank={i} />)}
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
