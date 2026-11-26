import { useId, useMemo, useState } from 'react';
import { ArrowUpRight, ChevronDown, Layers } from 'lucide-react';
import type { AppFunctionsSchema } from '@rayfin-app/functions/types';

import { ChipGroup, FilterBar, SortSelect } from '@/components/filters';
import { EmptyState } from '@/components/states';
import { cn } from '@/lib/utils';

type Sector = AppFunctionsSchema['getScreener']['output']['sectors'][number];

const pct = (value: number | null, digits = 2) =>
  value === null ? '—' : `${value > 0 ? '+' : ''}${value.toFixed(digits)}%`;
const pts = (value: number | null) => (value === null ? '—' : `${value > 0 ? '+' : ''}${value.toFixed(1)} pts`);
const tone = (value: number | null) =>
  value === null ? 'text-muted-foreground' : value >= 0 ? 'text-success' : 'text-destructive';

function outlookStyle(outlook: string) {
  if (outlook.startsWith('Strong')) return 'bg-success text-background';
  if (outlook.startsWith('Building')) return 'bg-success/15 text-success';
  if (outlook.startsWith('Under')) return 'bg-destructive/15 text-destructive';
  return 'bg-muted text-muted-foreground';
}

function SectorCard({ sector, rank }: { sector: Sector; rank: number }) {
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  const breadth = sector.measured ? Math.round(((sector.above20dma ?? 0) / sector.measured) * 100) : null;
  return (
    <article className="glass lift flex flex-col gap-300 rounded-3xl p-400">
      <div className="flex items-start justify-between gap-200">
        <div className="flex items-center gap-200">
          <span className="rounded-full bg-foreground px-200 py-100 font-mono text-100 font-bold text-background">#{rank}</span>
          <h3 className="text-400 font-bold">{sector.name}</h3>
        </div>
        <span className={cn('rounded-full px-300 py-100 text-200 font-bold', outlookStyle(sector.outlook))}>{sector.outlook}</span>
      </div>
      <div className="grid grid-cols-2 gap-200 text-200 sm:grid-cols-4">
        <div><p className="text-muted-foreground">Today</p><p className={cn('font-mono font-semibold', tone(sector.changePct))}>{pct(sector.changePct)}</p></div>
        <div><p className="text-muted-foreground">1 week</p><p className={cn('font-mono font-semibold', tone(sector.ret1w))}>{pct(sector.ret1w)}</p></div>
        <div><p className="text-muted-foreground">vs Nifty (1m)</p><p className={cn('font-mono font-semibold', tone(sector.rs1m))}>{pts(sector.rs1m)}</p></div>
        <div>
          <p className="text-muted-foreground">Breadth</p>
          <p className="font-mono font-semibold">{breadth === null ? '—' : `${breadth}% > 20-DMA`}</p>
        </div>
      </div>
      {sector.why[0] ? <p className="text-200"><span className="text-success" aria-hidden="true">▲ </span>{sector.why[0]}</p> : null}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={detailsId}
        className="inline-flex w-full items-center justify-between rounded-2xl border border-border px-400 py-200 text-200 font-semibold hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span>{open ? 'Hide details' : `Why · ${sector.why.length} signals · ${sector.risks.length} risks · leaders & news`}</span>
        <ChevronDown className={cn('icon-size-200 transition-transform', open && 'rotate-180')} aria-hidden="true" />
      </button>
      {open ? (
        <div id={detailsId} className="flex flex-col gap-300 text-200">
          <ul className="flex flex-col gap-100">
            {sector.why.map((r) => <li key={r} className="flex gap-200"><span className="text-success" aria-hidden="true">▲</span>{r}</li>)}
            {sector.risks.map((r) => <li key={r} className="flex gap-200"><span className="text-destructive" aria-hidden="true">▼</span>{r}</li>)}
            {sector.patterns.map((p) => <li key={p} className="flex gap-200"><span aria-hidden="true">📐</span>{p}</li>)}
          </ul>
          <p className="text-muted-foreground">
            {sector.upToday ?? '—'} of {sector.measured ?? '—'} measured members rose today ({sector.members ?? '—'} in the index). RSI {sector.rsi?.toFixed(0) ?? '—'}, ADX {sector.adx?.toFixed(0) ?? '—'}, 1m {pct(sector.ret1m)}, 3m {pct(sector.ret3m)}.
          </p>
          {sector.leaders.length ? (
            <p>
              <span className="font-semibold">Leading today:</span>{' '}
              {sector.leaders.map((m) => <span key={m.symbol} className="mr-200 font-mono">{m.symbol} <span className={tone(m.changePct)}>{pct(m.changePct)}</span></span>)}
              {sector.laggards.length ? <><span className="font-semibold"> Lagging:</span>{' '}
                {sector.laggards.map((m) => <span key={m.symbol} className="mr-200 font-mono">{m.symbol} <span className={tone(m.changePct)}>{pct(m.changePct)}</span></span>)}</> : null}
            </p>
          ) : null}
          {sector.headlines.length ? (
            <div className="flex flex-col gap-100">
              <p className="font-semibold">Recent headlines <span className="font-normal text-muted-foreground">(context only, not part of the score)</span></p>
              {sector.headlines.map((h) => (
                <a key={h.link || h.title} href={h.link} target="_blank" rel="noreferrer noopener" className="inline-flex items-start gap-100 hover:underline">
                  <ArrowUpRight className="mt-100 icon-size-100 shrink-0" aria-hidden="true" />
                  <span>{h.title} <span className="text-muted-foreground">· {h.source}</span></span>
                </a>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

type OutlookFilter = 'all' | 'strong' | 'building' | 'mixed' | 'weak';
type SortKey = 'score' | 'today' | 'rs';
const OUTLOOKS = [['all', 'All'], ['strong', 'Strong setup'], ['building', 'Building'], ['mixed', 'Mixed'], ['weak', 'Under pressure']] as const;
const SORTS = [['score', 'Setup score'], ['today', 'Today’s move'], ['rs', 'Beat Nifty (1m)']] as const;

function matches(outlook: string, filter: OutlookFilter) {
  if (filter === 'all') return true;
  if (filter === 'strong') return outlook.startsWith('Strong');
  if (filter === 'building') return outlook.startsWith('Building');
  if (filter === 'weak') return outlook.startsWith('Under');
  return outlook === 'Mixed';
}

export function SectorSection({ sectors }: { sectors: Sector[] }) {
  const [filter, setFilter] = useState<OutlookFilter>('all');
  const [sort, setSort] = useState<SortKey>('score');
  const ranked = useMemo(() => [...sectors].sort((a, b) => (b.score ?? 0) - (a.score ?? 0)), [sectors]);
  const rankOf = new Map(ranked.map((s, i) => [s.name, i + 1]));
  const shown = useMemo(() => {
    const key: Record<SortKey, (s: Sector) => number> = {
      score: (s) => s.score ?? -Infinity,
      today: (s) => s.changePct ?? -Infinity,
      rs: (s) => s.rs1m ?? -Infinity,
    };
    return ranked.filter((s) => matches(s.outlook, filter)).sort((a, b) => key[sort](b) - key[sort](a));
  }, [ranked, filter, sort]);
  const top = ranked.filter((s) => s.outlook.startsWith('Strong') || s.outlook.startsWith('Building')).slice(0, 3);

  if (!sectors.length) return <EmptyState title="No sector data yet" hint="It is added by the next screener scan." />;

  return (
    <section aria-labelledby="sector-title" className="flex flex-col gap-400">
      <div className="flex flex-col gap-100">
        <span className="inline-flex items-center gap-200 text-200 font-semibold uppercase tracking-widest text-brand-foreground">
          <Layers className="icon-size-200" aria-hidden="true" /> Sector outlook
        </span>
        <h2 id="sector-title" className="text-hero-700 font-bold leading-tight">Which sectors look set to keep going</h2>
        <p className="text-300 text-muted-foreground">
          {top.length
            ? <>Strongest setups right now: <span className="font-semibold text-foreground">{top.map((s) => s.name).join(', ')}</span>. </>
            : 'No sector has a strong setup right now. '}
          Each NSE sector index is scored on its own trend and momentum, how it is doing against the Nifty, and how many of its stocks are taking part.
          This is a rule-based read of the next few sessions, not a forecast.
        </p>
      </div>
      <FilterBar shown={shown.length} total={sectors.length} active={filter !== 'all' || sort !== 'score'} onReset={() => { setFilter('all'); setSort('score'); }}>
        <ChipGroup label="Outlook" options={OUTLOOKS} value={filter} onChange={setFilter} />
        <SortSelect id="sector-sort" value={sort} options={SORTS} onChange={setSort} />
      </FilterBar>
      {shown.length ? (
        <div className="grid gap-400 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((s) => <SectorCard key={s.name} sector={s} rank={rankOf.get(s.name) ?? 0} />)}
        </div>
      ) : <EmptyState title="Nothing matches" hint="Try another outlook." />}
    </section>
  );
}
