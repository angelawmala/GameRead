/**
 * Redeemability engine (F-07), the single source of truth for the reward formula.
 * Mirrors the server `end_session` RPC (NFR-05).
 *
 *   T = A + B           when V >= R   (else 0)
 *   B = min(B_max, floor(k * max(0, V - R)))
 *   earned = min(T, dailyCapRemaining)
 *
 * where V = verified reading minutes, R = required minutes, k = ratio,
 * A = base minutes, B_max = bonus cap.
 */
export const DEFAULT_RATIO = 0.3;
export const DEFAULT_DAILY_CAP_MINUTES = 120;
export const DEFAULT_REQUIRED_MINUTES = 20;
export const DEFAULT_BASE_MINUTES = 0;
export const DEFAULT_BONUS_CAP_MINUTES = 30;

export interface RewardInputs {
  verifiedMinutes: number;
  requiredMinutes: number;
  ratio: number;
  baseMinutes: number;
  bonusCapMinutes: number;
  dailyCapRemaining: number;
}

/** Total play minutes earned from one reading session. Zero until the quota is met. */
export function earnedMinutes(i: RewardInputs): number {
  const v = Math.max(0, i.verifiedMinutes);
  const r = Math.max(0, i.requiredMinutes);
  if (v < r) return 0;

  const b = Math.min(
    Math.max(0, i.bonusCapMinutes),
    Math.floor(Math.max(0, i.ratio) * Math.max(0, v - r)),
  );
  const total = Math.max(0, i.baseMinutes) + b;
  return Math.min(total, Math.max(0, i.dailyCapRemaining));
}
