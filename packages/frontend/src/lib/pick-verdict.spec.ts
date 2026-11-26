import { describe, expect, it } from 'vitest';

import { pickVerdict, type PickFacts } from './pick-verdict';

const pick: PickFacts = {
  status: 'Open', entry: 100, stop: 95, target1: 110, target2: 115, entryStyle: 'Buy near',
  biasNow: 'Strong Bullish', stillTopPick: true, current: 100,
};

describe('pickVerdict', () => {
  it('says still worth buying when plenty is left to target 1', () => {
    const v = pickVerdict(pick, 100.5);
    expect(v.label).toBe('Still worth buying');
    expect(v.leftToT1Pct).toBeCloseTo(9.45, 1);
  });

  it('says hold when little is left compared with the risk', () => {
    expect(pickVerdict(pick, 108).label).toBe("Hold, don't add");
  });

  it('books part profit at target 1 and full profit at target 2', () => {
    expect(pickVerdict(pick, 111).tone).toBe('profit');
    expect(pickVerdict(pick, 116).label).toBe('Book profit');
  });

  it('exits at the stop and when the trend turns bearish', () => {
    expect(pickVerdict(pick, 94).label).toBe('Exit: stop hit');
    expect(pickVerdict({ ...pick, biasNow: 'Bearish' }, 101).tone).toBe('sell');
  });

  it('keeps an untriggered breakout as a buy above the entry only while still bullish', () => {
    const waiting = { ...pick, status: 'Not triggered', entryStyle: 'Buy above' };
    expect(pickVerdict(waiting, 99).label).toContain('Still a buy above');
    expect(pickVerdict({ ...waiting, biasNow: 'Neutral', stillTopPick: false }, 99).label).toBe('Setup faded: skip');
  });

  it('falls back to the last scan close without a live price', () => {
    expect(pickVerdict(pick, null).label).toBe('Still worth buying');
  });
});
