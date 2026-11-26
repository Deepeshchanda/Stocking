import type { AppFunctionsSchema } from '@rayfin-app/functions/types';

import type { LiveMap } from '@/lib/live-quotes';

type Report = AppFunctionsSchema['getScreener']['output'];
export type Idea = Report['ideas'][number];
export type Sector = Report['sectors'][number];

const MAX_PICKS = 3;

const inr = (value: number | null) =>
  value === null ? '—' : `₹${value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export interface TopPick {
  idea: Idea;
  sector: Sector | null;
  score: number;
  reasons: string[];
  status: { label: string; tone: string };
}

/** The strongest sector a stock belongs to (a stock can sit in several NSE sector indices). */
function sectorOf(symbol: string, sectors: Sector[]): Sector | null {
  const homes = sectors.filter((s) => s.memberSymbols.includes(symbol));
  return homes.sort((a, b) => (b.score ?? 0) - (a.score ?? 0))[0] ?? null;
}

function liveStatus(idea: Idea, price: number | null): TopPick['status'] | 'skip' {
  if (price === null) return { label: '⏳ Live price loading', tone: 'bg-muted text-muted-foreground' };
  if (idea.target1 !== null && price >= idea.target1) return 'skip';
  if (idea.stop !== null && price <= idea.stop) return 'skip';
  if (idea.entry !== null && idea.entryStyle.startsWith('Buy above')) {
    return price >= idea.entry
      ? { label: `✅ Triggered at ${inr(idea.entry)}`, tone: 'bg-success/15 text-success' }
      : { label: `⏳ Wait for ${inr(idea.entry)}`, tone: 'bg-primary/15 text-brand-foreground' };
  }
  return { label: `✅ In buy zone near ${inr(idea.entry)}`, tone: 'bg-success/15 text-success' };
}

/**
 * Picks at most three fresh long ideas that clear every reliability gate, then ranks them.
 * Every input is a field the screener computed from real prices; nothing is estimated here.
 */
export function selectTopPicks(ideas: Idea[], sectors: Sector[], live: LiveMap): { picks: TopPick[]; considered: number; skippedGap: string[] } {
  const skippedGap: string[] = [];
  const candidates = ideas.filter(
    (i) =>
      i.side === 'LONG' &&
      i.bias === 'Strong Bullish' &&
      !i.againstMarket &&
      (i.rewardRisk ?? 0) >= 1.8 &&
      (i.riskPct ?? 99) <= 6 &&
      (i.rsi ?? 0) >= 45 &&
      (i.rsi ?? 100) <= 70
  );
  const picks: TopPick[] = [];
  for (const idea of candidates) {
    const sector = sectorOf(idea.symbol, sectors);
    if (sector?.outlook.startsWith('Under')) continue;
    const quote = live.get(idea.symbol);
    const status = liveStatus(idea, quote?.ok ? quote.price : null);
    if (status === 'skip') {
      skippedGap.push(idea.symbol);
      continue;
    }
    let score = idea.netScore ?? 0;
    const reasons: string[] = [];
    if (sector && (sector.outlook.startsWith('Strong') || sector.outlook.startsWith('Building'))) {
      score += sector.outlook.startsWith('Strong') ? 3 : 2;
      reasons.push(`Sector ${sector.outlook.toLowerCase()}: ${sector.name}, ${sector.above20dma ?? '—'}/${sector.measured ?? '—'} stocks above their 20-DMA`);
    }
    if ((idea.volRatio ?? 0) >= 1.5) {
      score += 2;
      reasons.push(`${idea.setup} on ${idea.volRatio?.toFixed(1)}× average volume`);
    } else if ((idea.volRatio ?? 0) >= 1) {
      score += 1;
    }
    if (idea.setup.startsWith('Breakout') || idea.setup.startsWith('Pullback')) score += 1;
    if ((idea.roomTo52wHighPct ?? 0) >= 5) score += 1;
    if (idea.inFno) score += 1;
    for (const why of idea.why) {
      if (reasons.length >= 3) break;
      if (!reasons.includes(why)) reasons.push(why);
    }
    picks.push({ idea, sector, score, reasons: reasons.slice(0, 3), status });
  }
  picks.sort((a, b) => b.score - a.score);
  return { picks: picks.slice(0, MAX_PICKS), considered: candidates.length, skippedGap };
}
