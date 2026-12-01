export const SHARE_TOTAL = 100;

export type SharePlanError = 'budget_exceeded' | 'budget_too_small';

export type SharePlan =
  | { ok: true; shares: Map<number, number> }
  | { ok: false; error: SharePlanError };

/**
 * Splits 100% across movable offers, keeping fixed shares untouched.
 *
 * Rule: equal integer split; the remainder is handed out as +1 to the first
 * `remainder` movable offers ordered by offerId. Every movable offer gets at
 * least 1%, otherwise the split is impossible.
 */
export function planShares(
  activeIds: readonly number[],
  fixedShares: ReadonlyMap<number, number>,
): SharePlan {
  const active = [...new Set(activeIds)];
  const activeSet = new Set(active);
  let fixedSum = 0;
  for (const [offerId, share] of fixedShares) {
    if (!activeSet.has(offerId)) continue;
    fixedSum += share;
  }
  if (fixedSum > SHARE_TOTAL) return { ok: false, error: 'budget_exceeded' };

  const movable = active.filter((offerId) => !fixedShares.has(offerId)).sort((a, b) => a - b);
  const budget = SHARE_TOTAL - fixedSum;
  if (movable.length === 0) {
    return fixedSum === SHARE_TOTAL
      ? { ok: true, shares: new Map() }
      : { ok: false, error: 'budget_too_small' };
  }

  const base = Math.floor(budget / movable.length);
  if (base < 1) return { ok: false, error: 'budget_too_small' };

  const remainder = budget - base * movable.length;
  return {
    ok: true,
    shares: new Map(movable.map((offerId, index) => [offerId, base + (index < remainder ? 1 : 0)])),
  };
}
