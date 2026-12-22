export type WheelAction = 'free' | 'ad' | 'none';

interface WheelState {
  freeSpinAvailable: boolean;
  adSpinsRemaining: number;
  adsAvailable: boolean;
}

/** What the wheel button does. Without rewarded ads the day ends after the free spin. */
export function wheelAction({ freeSpinAvailable, adSpinsRemaining, adsAvailable }: WheelState): WheelAction {
  if (freeSpinAvailable) return 'free';
  return adsAvailable && adSpinsRemaining > 0 ? 'ad' : 'none';
}
