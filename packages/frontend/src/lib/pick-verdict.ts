/** Facts about a stored top pick that the verdict needs (all from the notebook, plus a live price). */
export interface PickFacts {
  status: string;
  entry: number | null;
  stop: number | null;
  target1: number | null;
  target2: number | null;
  entryStyle: string;
  biasNow: string;
  stillTopPick: boolean;
  /** Close at the last scan, used when no live price is available. */
  current: number | null;
}

export type VerdictTone = 'buy' | 'hold' | 'profit' | 'sell' | 'wait';

export interface PickVerdict {
  label: string;
  tone: VerdictTone;
  why: string;
  /** % from the price to Target 1 / Target 2 (null once passed or unknown). */
  leftToT1Pct: number | null;
  leftToT2Pct: number | null;
}

const inr = (v: number) => `₹${v.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const pctTo = (from: number, to: number | null) => (to === null || from <= 0 ? null : ((to - from) / from) * 100);

/**
 * Is a past top pick still worth buying, worth holding, or time to sell?
 * Uses the levels it was first suggested with and the latest price; nothing is estimated.
 */
export function pickVerdict(p: PickFacts, livePrice: number | null): PickVerdict {
  const price = livePrice ?? p.current;
  const leftToT1Pct = price === null ? null : pctTo(price, p.target1);
  const leftToT2Pct = price === null ? null : pctTo(price, p.target2);
  const base = { leftToT1Pct: leftToT1Pct !== null && leftToT1Pct > 0 ? leftToT1Pct : null, leftToT2Pct: leftToT2Pct !== null && leftToT2Pct > 0 ? leftToT2Pct : null };

  if (price === null || p.entry === null || p.stop === null || p.target1 === null) {
    return { ...base, label: 'No price yet', tone: 'wait', why: 'Waiting for a price to judge this pick.' };
  }
  if (p.status === 'Stop hit' || price <= p.stop) {
    return { ...base, label: 'Exit: stop hit', tone: 'sell', why: `It fell to the stop (${inr(p.stop)}). The setup has failed; don't average down.` };
  }
  if (p.status === 'Target 2 hit' || (p.target2 !== null && price >= p.target2)) {
    return { ...base, label: 'Book profit', tone: 'profit', why: `Both targets reached (Target 2 ${inr(p.target2 ?? p.target1)}). Take the profit; any further rise is a bonus, not the plan.` };
  }
  if (p.status === 'Target 1 hit' || price >= p.target1) {
    const t2 = p.target2 !== null ? ` Target 2 is ${inr(p.target2)} (${base.leftToT2Pct !== null ? `+${base.leftToT2Pct.toFixed(1)}%` : 'close'} from here).` : '';
    return { ...base, label: 'Book part profit, trail the rest', tone: 'profit', why: `Target 1 (${inr(p.target1)}) reached. Sell part, move the stop up to your entry (${inr(p.entry)}).${t2}` };
  }
  if (p.biasNow.includes('Bearish')) {
    return { ...base, label: 'Sell: trend turned weak', tone: 'sell', why: `Today's scan rates it ${p.biasNow.toLowerCase()}. Exit rather than wait for the stop at ${inr(p.stop)}.` };
  }
  if (p.status === 'Not triggered' && p.entryStyle.startsWith('Buy above') && price < p.entry) {
    return p.stillTopPick || p.biasNow.includes('Bullish')
      ? { ...base, label: `Still a buy above ${inr(p.entry)}`, tone: 'buy', why: `It hasn't crossed the entry yet. Buy only if it trades above ${inr(p.entry)}; stop ${inr(p.stop)}.` }
      : { ...base, label: 'Setup faded: skip', tone: 'wait', why: 'It never crossed the entry and is no longer rated bullish.' };
  }
  const upside = (p.target1 - price) / price;
  const risk = (price - p.stop) / price;
  const rr = risk > 0 ? upside / risk : 0;
  const story = `${(upside * 100).toFixed(1)}% left to Target 1 vs ${(risk * 100).toFixed(1)}% down to the stop`;
  if (rr >= 1.5 && upside >= 0.03) {
    return { ...base, label: 'Still worth buying', tone: 'buy', why: `${story} (${rr.toFixed(1)}× reward for the risk).` };
  }
  return { ...base, label: "Hold, don't add", tone: 'hold', why: `${story}. Fine to hold; too little left to buy fresh.` };
}
