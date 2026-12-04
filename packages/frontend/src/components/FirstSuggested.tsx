import { CalendarClock } from 'lucide-react';

import { shortIst } from '@/lib/live-quotes';
import { cn } from '@/lib/utils';

const inr = (v: number) => `₹${v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

interface Props {
  /** When StockKing first suggested this idea (ISO time). */
  firstSuggested: string | null;
  /** Scan close at that first suggestion. */
  firstPrice: number | null;
  /** Price now: the live quote when available, otherwise this scan's close. */
  priceNow: number | null;
  /** Time of the current scan, used to count the days since the first suggestion. */
  runAt: string | null;
  /** SHORT ideas gain when the price falls. */
  side: string;
  className?: string;
}

/** "First suggested 23 Nov, 10:02 am at ₹4,410.00 · +6.2% since · 10 days ago". */
export function FirstSuggested({ firstSuggested, firstPrice, priceNow, runAt, side, className }: Props) {
  if (!firstSuggested) return null;
  const first = new Date(firstSuggested).getTime();
  const scan = runAt ? new Date(runAt).getTime() : NaN;
  const days = Number.isNaN(first) || Number.isNaN(scan) ? null : Math.max(0, Math.floor((scan - first) / 86_400_000));
  const isToday = days === 0 && shortIst(firstSuggested).split(',')[0] === shortIst(runAt).split(',')[0];
  const move = firstPrice && priceNow !== null ? ((priceNow - firstPrice) / firstPrice) * 100 : null;
  const favourable = move === null ? null : side === 'SHORT' ? move < 0 : move > 0;

  return (
    <p className={cn('flex flex-wrap items-center gap-x-200 gap-y-100 rounded-2xl bg-secondary/70 px-300 py-200 text-200 text-secondary-foreground', className)}>
      <CalendarClock className="icon-size-100 shrink-0 text-brand-foreground" aria-hidden="true" />
      <span>
        {isToday ? 'New today · first suggested ' : 'First suggested '}
        <strong className="font-semibold">{shortIst(firstSuggested)}</strong>
        {firstPrice ? (
          <>
            {' '}at <strong className="font-mono font-semibold">{inr(firstPrice)}</strong>
          </>
        ) : null}
      </span>
      {move !== null && !isToday ? (
        <span className={cn('font-mono font-bold', favourable ? 'text-success' : 'text-destructive')}>
          {move > 0 ? '+' : ''}
          {move.toFixed(1)}% since
        </span>
      ) : null}
      {days !== null && days > 0 ? (
        <span className="text-muted-foreground">
          {days} day{days === 1 ? '' : 's'} ago
        </span>
      ) : null}
    </p>
  );
}
