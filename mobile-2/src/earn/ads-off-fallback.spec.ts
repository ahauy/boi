import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// Repo không render component trong test, nên soát mã nguồn như delete-account.spec.ts.
const source = (file: string) => readFileSync(path.resolve(__dirname, file), 'utf8');

describe('earn UI without ads', () => {
  it('gives every user a way to the wallet when the sheet has no ad to offer', () => {
    const sheet = source('not-enough-sheet.tsx');
    expect(sheet).toMatch(/\{!rewardedAvailable\(\) \? \(\s*<Button\s+label=\{t\('scan\.openWallet'\)\}/);
    const handler = sheet.match(/function handleOpenWallet\(\) \{[\s\S]*?\n {2}\}/)?.[0];
    expect(handler).toContain('onClose()');
    expect(handler).toContain("router.push('/(tabs)/currency')");
  });

  it('does not blame a failed free spin on missing ads', () => {
    const freeSpin = source('lucky-wheel.tsx').match(/function handleFreeSpin\(\) \{[\s\S]*?\n {2}\}/)?.[0];
    expect(freeSpin).toContain("t('scan.unexpected')");
    expect(freeSpin).not.toContain('earn.reward.noAd');
  });
});
