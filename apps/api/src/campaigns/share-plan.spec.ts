import { describe, expect, it } from 'vitest';
import { planShares } from './share-plan.js';

function sortedEntries(shares: Map<number, number>): [number, number][] {
  return [...shares.entries()].sort((a, b) => a[0] - b[0]);
}

describe('planShares', () => {
  it('splits 100 equally with the remainder to the first offers by offerId', () => {
    const plan = planShares([18004, 18002, 18003], new Map());
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(sortedEntries(plan.shares)).toEqual([
      [18002, 34],
      [18003, 33],
      [18004, 33],
    ]);
  });

  it('keeps a fixed share and splits what is left around it', () => {
    const plan = planShares([18002, 18003, 18004, 18005], new Map([[18003, 33]]));
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(sortedEntries(plan.shares)).toEqual([
      [18002, 23],
      [18004, 22],
      [18005, 22],
    ]);
  });

  it('spreads a remainder larger than one as +1 to the first N offers', () => {
    // budget 9 over 5 movable offers: 2/2/2/2/1, not 5/1/1/1/1
    const plan = planShares([10, 5, 4, 3, 2, 1], new Map([[10, 91]]));
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(sortedEntries(plan.shares)).toEqual([
      [1, 2],
      [2, 2],
      [3, 2],
      [4, 2],
      [5, 1],
    ]);
  });

  it('returns an empty plan when every offer is fixed and shares sum to 100', () => {
    const plan = planShares([1, 2], new Map([[1, 60], [2, 40]]));
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.shares.size).toBe(0);
  });

  it('rejects fixed shares above 100', () => {
    expect(planShares([1, 2], new Map([[1, 60], [2, 60]]))).toEqual({
      ok: false,
      error: 'budget_exceeded',
    });
  });

  it('rejects when the budget cannot give every movable offer at least 1%', () => {
    expect(planShares([9, 1, 2, 3], new Map([[9, 99]]))).toEqual({
      ok: false,
      error: 'budget_too_small',
    });
  });

  it('rejects when no movable offer is left and fixed shares do not sum to 100', () => {
    expect(planShares([1, 2], new Map([[1, 34], [2, 33]]))).toEqual({
      ok: false,
      error: 'budget_too_small',
    });
  });

  it('deduplicates active ids and ignores fixed keys outside the active set', () => {
    const plan = planShares([3, 3, 1], new Map([[999, 50]]));
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(sortedEntries(plan.shares)).toEqual([
      [1, 50],
      [3, 50],
    ]);
  });
});
