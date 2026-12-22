import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ADS_CONFIG } from '../ads/ads-config';
import { dispatchAdEvent } from '../ads/ad-events';
import {
  maybeShowThen,
  resetInterstitialManagerForTests,
  setInterstitialLoadedForTests,
} from '../ads/interstitial';
import {
  resetInterstitialPolicyForTests,
  setInterstitialRoute,
  setInterstitialVipState,
  setPaywallDeclineCount,
  setStartupStep3Done,
} from '../ads/interstitial-policy';
import { resetInterstitialTriggersForTests } from '../ads/interstitial-triggers';
import { adsStore } from '../ads/ads-store';
import { resetExternalActivity } from '../lib/external-activity';
import { ACTION_LOCK_TIMEOUT_MS, resetTapGateForTests, runGatedTap } from './tap-gate';

vi.mock('react-native', () => ({
  Platform: { OS: 'android', select: (objs: any) => objs.android },
  AppState: { addEventListener: vi.fn(() => ({ remove: vi.fn() })), currentState: 'active' },
  Keyboard: { addListener: vi.fn(() => ({ remove: vi.fn() })) },
}));

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn(async () => null),
    setItem: vi.fn(async () => {}),
    removeItem: vi.fn(async () => {}),
  },
}));

vi.mock('../ads/ads-service', () => ({
  preloadInterstitial: vi.fn(),
  showInterstitial: vi.fn(),
}));

const closeAd = () => dispatchAdEvent('interstitial', ADS_CONFIG.units.interstitial, 'hidden');
const never = () => new Promise<void>(() => {});

/** True when a fresh tap still gets through the mutex (bypasses ads, past the debounce). */
function nextTapRuns(): boolean {
  vi.advanceTimersByTime(1_000);
  const action = vi.fn();
  runGatedTap(action, { eligibleForAd: false });
  return action.mock.calls.length === 1;
}

describe('Tap Gate: mutex is released on every path', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: 1_000_000 });
    resetExternalActivity();
    adsStore.reset();
    resetInterstitialPolicyForTests();
    resetInterstitialManagerForTests();
    resetInterstitialTriggersForTests();
    resetTapGateForTests();
    setStartupStep3Done(true);
    setInterstitialVipState({ vipKnown: true, isVip: false });
    setInterstitialRoute('/(tabs)/index');
    setInterstitialLoadedForTests(true);
  });

  afterEach(() => {
    resetTapGateForTests();
    resetInterstitialManagerForTests();
    vi.useRealTimers();
  });

  it('releases when an ads-user tap is dropped because an interstitial is already showing', () => {
    setPaywallDeclineCount(3);
    maybeShowThen('screen_change', vi.fn());
    const dropped = vi.fn();

    runGatedTap(dropped);
    closeAd();

    expect(dropped).not.toHaveBeenCalled();
    expect(nextTapRuns()).toBe(true);
  });

  it('releases when the screen unmounted before the ad closed', () => {
    setPaywallDeclineCount(3);
    const action = vi.fn();

    runGatedTap(action, { isScreenMounted: () => false });
    closeAd();

    expect(action).not.toHaveBeenCalled();
    expect(nextTapRuns()).toBe(true);
  });

  it('releases a hung async action after the safety timeout, not before', () => {
    runGatedTap(never, { eligibleForAd: false });

    vi.advanceTimersByTime(ACTION_LOCK_TIMEOUT_MS - 1);
    expect(runGatedTap(vi.fn(), { eligibleForAd: false })).toBe(false);

    vi.advanceTimersByTime(1);
    expect(nextTapRuns()).toBe(true);
  });

  it('keeps the newer lock when a timed-out action settles late', async () => {
    let settleOld: () => void = () => {};
    runGatedTap(() => new Promise<void>((resolve) => (settleOld = resolve)), { eligibleForAd: false });
    vi.advanceTimersByTime(ACTION_LOCK_TIMEOUT_MS);
    runGatedTap(never, { eligibleForAd: false });

    settleOld();
    await vi.advanceTimersByTimeAsync(0);

    expect(nextTapRuns()).toBe(false);
  });

  it('keeps the lock for an in-flight action when the ads path shows no ad', () => {
    runGatedTap(never);

    expect(nextTapRuns()).toBe(false);
  });
});
