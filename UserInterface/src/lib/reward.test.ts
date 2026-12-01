import { describe, expect, it } from 'vitest';
import { earnedMinutes, type RewardInputs } from './reward';

const base: RewardInputs = {
  verifiedMinutes: 0, requiredMinutes: 30, ratio: 0.25,
  baseMinutes: 0, bonusCapMinutes: 15, dailyCapRemaining: 120,
};

describe('earnedMinutes', () => {
  it('matches the spec example (R=30, V=90, k=0.25, B_max=15 -> B=15)', () => {
    expect(earnedMinutes({ ...base, verifiedMinutes: 90 })).toBe(15);
  });
  it('earns nothing until the required quota is met', () => {
    expect(earnedMinutes({ ...base, verifiedMinutes: 29 })).toBe(0);
    expect(earnedMinutes({ ...base, verifiedMinutes: 30 })).toBe(0); // V==R -> B=0, A=0
  });
  it('adds the flat base once the quota is met', () => {
    expect(earnedMinutes({ ...base, verifiedMinutes: 30, baseMinutes: 5 })).toBe(5);
    expect(earnedMinutes({ ...base, verifiedMinutes: 29, baseMinutes: 5 })).toBe(0);
  });
  it('earns the ratio only on minutes beyond the quota, floored', () => {
    expect(earnedMinutes({ ...base, verifiedMinutes: 50, ratio: 0.3 })).toBe(6); // floor(0.3*20)
  });
  it('caps the variable bonus at B_max', () => {
    expect(earnedMinutes({ ...base, verifiedMinutes: 1000, ratio: 1, bonusCapMinutes: 15 })).toBe(15);
  });
  it('never exceeds the remaining daily cap', () => {
    expect(earnedMinutes({ ...base, verifiedMinutes: 90, baseMinutes: 10, dailyCapRemaining: 8 })).toBe(8);
  });
  it('ignores negative inputs', () => {
    expect(earnedMinutes({ ...base, verifiedMinutes: -5 })).toBe(0);
    expect(earnedMinutes({ ...base, verifiedMinutes: 90, ratio: -1, baseMinutes: 0 })).toBe(0);
  });
});
