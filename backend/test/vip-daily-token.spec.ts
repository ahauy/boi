import 'reflect-metadata';
import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import * as crypto from 'crypto';
import { BillingVerifyResponseDto, MeResponseDto } from '@palmsight/shared';
import { createTestApp, closeTestApp, createGuest, TestAppInstance } from './test-helper';
import { BillingService } from '../src/billing/billing.service';
import { UsersService } from '../src/users/users.service';
import { PlayPurchaseVerifier } from '../src/billing/play-purchase.verifier';

/** CR-004: một gói Google Play chỉ cấp quà VIP hằng ngày một lần mỗi ngày, dù nằm ở tài khoản nào. */
describe('VIP daily gift per Play subscription', () => {
  let testApp: TestAppInstance;
  let billing: BillingService;
  let users: UsersService;
  let verifier: PlayPurchaseVerifier;
  const DAY_ONE = new Date('2026-11-04T02:00:00.000Z');
  const DAY_TWO = new Date('2026-11-05T02:00:00.000Z');

  const setClock = (now: Date) => {
    billing.setClock(() => now);
    users.setClock(() => now);
  };

  beforeAll(async () => {
    testApp = await createTestApp();
    billing = testApp.app.get(BillingService);
    users = testApp.app.get(UsersService);
    verifier = testApp.app.get(PlayPurchaseVerifier);
  }, 30000);

  afterAll(async () => {
    await closeTestApp(testApp);
  });

  afterEach(() => verifier.resetVerifier());

  const newAccount = () => createGuest(testApp);

  const newToken = () => `token-${crypto.randomUUID()}`;

  const verify = async (
    token: string,
    purchaseToken: string,
    productId = 'weeklyid',
  ) => {
    const res = await fetch(`${testApp.baseUrl}/api/v1/billing/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ productId, purchaseToken }),
    });
    expect(res.status).toBe(200);
    return (await res.json()) as BillingVerifyResponseDto;
  };

  const me = async (token: string) => {
    const res = await fetch(`${testApp.baseUrl}/api/v1/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return (await res.json()) as MeResponseDto;
  };

  it('grants once per day across accounts, and restoring still gives VIP', async () => {
    setClock(DAY_ONE);
    const first = await newAccount();
    const second = await newAccount();
    const purchaseToken = newToken();

    expect((await verify(first.accessToken, purchaseToken)).vipDailyGranted).toBe(50);

    const restored = await verify(second.accessToken, purchaseToken);
    expect(restored.vip.active).toBe(true);
    expect(restored.grantedNow).toBe(false);
    expect((await me(second.accessToken)).grantedNow).toBe(false);

    setClock(DAY_TWO);
    expect((await me(second.accessToken)).vipDailyGranted).toBe(50);
    expect((await verify(first.accessToken, purchaseToken)).grantedNow).toBe(false);
  });

  it('counts a gift claimed through GET /me against the token', async () => {
    setClock(DAY_ONE);
    const first = await newAccount();
    const second = await newAccount();
    const purchaseToken = newToken();
    await verify(first.accessToken, purchaseToken);

    setClock(DAY_TWO);
    expect((await me(first.accessToken)).vipDailyGranted).toBe(50);
    expect((await verify(second.accessToken, purchaseToken)).grantedNow).toBe(false);
  });

  it('keeps the claim when the plan is upgraded and then transferred', async () => {
    setClock(DAY_ONE);
    const first = await newAccount();
    const second = await newAccount();
    await verify(first.accessToken, newToken());

    const yearlyToken = newToken();
    await verify(first.accessToken, yearlyToken, 'yearlyid');

    expect((await verify(second.accessToken, yearlyToken, 'yearlyid')).grantedNow).toBe(false);
  });

  it('follows linkedPurchaseToken when the new token is verified on another account', async () => {
    setClock(DAY_ONE);
    const first = await newAccount();
    const second = await newAccount();
    const oldToken = newToken();
    await verify(first.accessToken, oldToken);

    const replacement = newToken();
    verifier.setVerifier(async (input) => ({
      productId: 'yearlyid',
      purchaseToken: input.purchaseToken,
      orderId: 'GPA.linked',
      expiresAt: new Date(DAY_ONE.getTime() + 365 * 24 * 60 * 60 * 1000),
      willRenew: true,
      isTrial: false,
      priceAmountMicros: 99_000_000,
      priceCurrencyCode: 'USD',
      acknowledged: true,
      linkedPurchaseToken: oldToken,
    }));
    const upgraded = await verify(second.accessToken, replacement, 'yearlyid');

    expect(upgraded.vip.active).toBe(true);
    expect(upgraded.grantedNow).toBe(false);
    expect((await me(first.accessToken)).vip?.active).toBe(false);
  });

  it('retires the linked token on the same account after a downgrade, even if the old one lasts longer', async () => {
    setClock(DAY_ONE);
    const first = await newAccount();
    const second = await newAccount();
    const yearlyToken = newToken();
    await verify(first.accessToken, yearlyToken, 'yearlyid');

    const weeklyToken = newToken();
    verifier.setVerifier(async (input) => ({
      productId: 'weeklyid',
      purchaseToken: input.purchaseToken,
      orderId: 'GPA.downgrade',
      expiresAt: new Date(DAY_ONE.getTime() + 7 * 24 * 60 * 60 * 1000),
      willRenew: true,
      isTrial: false,
      priceAmountMicros: 6_990_000,
      priceCurrencyCode: 'USD',
      acknowledged: true,
      linkedPurchaseToken: yearlyToken,
    }));
    await verify(first.accessToken, weeklyToken);
    await verify(second.accessToken, weeklyToken);

    setClock(DAY_TWO);
    const stale = await me(first.accessToken);
    expect(stale.vip?.active).toBe(false);
    expect(stale.grantedNow).toBe(false);
  });
});
