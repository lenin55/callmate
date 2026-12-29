import { PLANS, PLAN_BY_ID, TOPUP_PACKS } from '@callmate/shared';

describe('Upgrade plans & unit economics catalog', () => {
  it('defines the 4 tiers with generous per-second call quotas and booster packs', () => {
    expect(PLANS.map(p => p.id)).toEqual(['starter', 'individual', 'pro', 'business']);

    expect(PLAN_BY_ID.starter).toMatchObject({
      monthlyInr: 0,
      aiMinutesPerMonth: 15,
      totalCallsEstimate: '~30 calls / mo',
    });

    // Individual ₹199 plan gives 100 AI mins (~150-200 real calls/month)
    expect(PLAN_BY_ID.individual).toMatchObject({
      monthlyInr: 199,
      annualInr: 1999,
      aiMinutesPerMonth: 100,
      totalCallsEstimate: '~150–200 calls / mo',
    });

    // Pro Gold ₹499 plan is recommended and golden
    expect(PLAN_BY_ID.pro).toMatchObject({
      monthlyInr: 499,
      annualInr: 4999,
      aiMinutesPerMonth: 300,
      recommended: true,
      golden: true,
    });

    expect(PLAN_BY_ID.business).toMatchObject({
      monthlyInr: 1499,
      aiMinutesPerMonth: 1000,
      golden: true,
    });

    expect(TOPUP_PACKS.map(t => [t.id, t.minutes, t.priceInr])).toEqual([
      ['pack_50', 50, 179],
      ['pack_150', 150, 449],
    ]);
  });
});
