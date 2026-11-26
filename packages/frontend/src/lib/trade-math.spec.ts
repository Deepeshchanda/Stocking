import { describe, expect, it } from 'vitest';
import { buildPlan, changePct } from './trade-math';

const base = { entryCents: 10000, stopCents: 9800, budgetCents: 500000, maxLossCents: 5000, targetR: 2 };

describe('buildPlan', () => {
  it('sizes by max loss and sets a 2R target', () => {
    const plan = buildPlan(base);
    expect(plan).toMatchObject({ ok: true, shares: 25, targetCents: 10400, lossAtStopCents: 5000, limitedBy: 'max-loss' });
  });
  it('is limited by budget when cheaper', () => {
    expect(buildPlan({ ...base, budgetCents: 30000 })).toMatchObject({ ok: true, shares: 3, limitedBy: 'budget' });
  });
  it('refuses a stop at or above entry', () => {
    expect(buildPlan({ ...base, stopCents: 10000 })).toMatchObject({ ok: false });
  });
  it('refuses a stop too far for the max loss', () => {
    expect(buildPlan({ ...base, stopCents: 4000 })).toMatchObject({ ok: false });
  });
});

describe('changePct', () => {
  it('computes percent change', () => expect(changePct(110, 100)).toBeCloseTo(10));
});
