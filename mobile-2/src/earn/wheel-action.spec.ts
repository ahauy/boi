import { describe, it, expect } from 'vitest';
import { wheelAction } from './wheel-action';

describe('wheelAction', () => {
  it('offers the free spin first, with or without ads', () => {
    expect(wheelAction({ freeSpinAvailable: true, adSpinsRemaining: 3, adsAvailable: false })).toBe('free');
    expect(wheelAction({ freeSpinAvailable: true, adSpinsRemaining: 0, adsAvailable: true })).toBe('free');
  });

  it('offers an ad spin only when rewarded ads can be shown', () => {
    expect(wheelAction({ freeSpinAvailable: false, adSpinsRemaining: 3, adsAvailable: true })).toBe('ad');
    expect(wheelAction({ freeSpinAvailable: false, adSpinsRemaining: 3, adsAvailable: false })).toBe('none');
    expect(wheelAction({ freeSpinAvailable: false, adSpinsRemaining: 0, adsAvailable: true })).toBe('none');
  });
});
