import { afterEach, beforeEach, describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

// Bản phát hành đầu không có quảng cáo: cấu hình build và server phải khớp nhau.
const require = createRequire(import.meta.url);
const root = path.resolve(__dirname, '../..');
const appConfig = require(path.join(root, 'app.config.js'));

describe('release without ads', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env.EAS_BUILD = 'true';
    process.env.EAS_BUILD_PROFILE = 'production';
    delete process.env.APPLOVIN_SDK_KEY;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('builds for production without an AppLovin key when ads are off', () => {
    process.env.EXPO_PUBLIC_ADS_ENABLED = 'false';
    expect(() => appConfig()).not.toThrow();
  });

  it('still requires the key when ads are on', () => {
    process.env.EXPO_PUBLIC_ADS_ENABLED = 'true';
    expect(() => appConfig()).toThrow('APPLOVIN_SDK_KEY');
  });

  // Đúng với cả hai trạng thái của cờ, để bật lại quảng cáo không phải sửa test.
  it('keeps the server reward flag in step with the production build, unit ids kept', () => {
    const eas = JSON.parse(readFileSync(path.join(root, 'eas.json'), 'utf8'));
    const render = readFileSync(path.join(root, '../render.yaml'), 'utf8');
    const production = eas.build.production.env;
    expect(eas.build.preview.env.EXPO_PUBLIC_ADS_ENABLED).toBe(production.EXPO_PUBLIC_ADS_ENABLED);
    expect(render.match(/key: REWARDED_ADS_ENABLED\s+value: (\w+)/)?.[1]).toBe(production.EXPO_PUBLIC_ADS_ENABLED);
    expect(production.EXPO_PUBLIC_MAX_ANDROID_REWARDED_ID).toBeTruthy();
  });
});

describe('VIP copy for a build without ads', () => {
  it('never advertises ad removal', async () => {
    const { SCREEN_STRINGS } = await import('../i18n/screen-strings');
    for (const key of ['gems.vipBodyNoAds', 'profile.vipActiveBodyNoAds', 'profile.vipOfferBodyNoAds']) {
      const row = SCREEN_STRINGS[key];
      expect(row).toHaveLength(9);
      for (const text of row) expect(text).not.toMatch(/banner|interstitial|quảng cáo|iklan|विज्ञापन|广告|реклам|広告|anúncio|anuncio/i);
    }
  });
});
