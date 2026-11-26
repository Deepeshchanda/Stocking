/** Position sizing and risk rules for a long day trade. All money is whole cents. */

export interface PlanInput {
  entryCents: number;
  stopCents: number;
  budgetCents: number;
  maxLossCents: number;
  /** Reward-to-risk multiple for the target, e.g. 2 for 2R. */
  targetR: number;
}

export type LimitedBy = 'max-loss' | 'budget';

export type Plan =
  | { ok: false; reason: string }
  | {
      ok: true;
      shares: number;
      riskPerShareCents: number;
      targetCents: number;
      positionCents: number;
      lossAtStopCents: number;
      gainAtTargetCents: number;
      limitedBy: LimitedBy;
    };

export function buildPlan(input: PlanInput): Plan {
  const { entryCents, stopCents, budgetCents, maxLossCents, targetR } = input;
  if (![entryCents, stopCents, budgetCents, maxLossCents, targetR].every(Number.isFinite)) {
    return { ok: false, reason: 'Enter valid numbers.' };
  }
  if (entryCents <= 0 || budgetCents <= 0 || maxLossCents <= 0 || targetR <= 0) {
    return { ok: false, reason: 'Entry, budget, max loss and target must be above zero.' };
  }
  if (stopCents >= entryCents) {
    return { ok: false, reason: 'The stop must be below the entry price.' };
  }
  const riskPerShareCents = entryCents - stopCents;
  const byLoss = Math.floor(maxLossCents / riskPerShareCents);
  const byBudget = Math.floor(budgetCents / entryCents);
  const shares = Math.min(byLoss, byBudget);
  if (shares < 1) {
    return {
      ok: false,
      reason:
        byBudget < 1
          ? 'The budget cannot buy a single share.'
          : 'The stop is too far away: one share already risks more than your max loss.',
    };
  }
  return {
    ok: true,
    shares,
    riskPerShareCents,
    targetCents: Math.round(entryCents + targetR * riskPerShareCents),
    positionCents: shares * entryCents,
    lossAtStopCents: shares * riskPerShareCents,
    gainAtTargetCents: Math.round(shares * targetR * riskPerShareCents),
    limitedBy: byLoss <= byBudget ? 'max-loss' : 'budget',
  };
}

/** Rupees with Indian digit grouping, e.g. ₹1,00,000.00. */
export const formatInr = (cents: number | null | undefined): string =>
  typeof cents === 'number' && Number.isFinite(cents)
    ? (cents / 100).toLocaleString('en-IN', { style: 'currency', currency: 'INR' })
    : '—';

export const changePct = (priceCents: number, prevCloseCents: number): number =>
  prevCloseCents > 0 ? ((priceCents - prevCloseCents) / prevCloseCents) * 100 : 0;
