import 'reflect-metadata';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import * as crypto from 'crypto';
import { createTestApp, closeTestApp, TestAppInstance } from './test-helper';

/** CR-001: chỉ header hạ tầng (`CLIENT_IP_HEADER=cf-connecting-ip` trong test) được coi là IP client. */
describe('a client cannot choose its own IP', () => {
  let testApp: TestAppInstance;

  beforeAll(async () => {
    testApp = await createTestApp();
  }, 30000);

  afterAll(async () => {
    await closeTestApp(testApp);
  });

  const createSession = (headers: Record<string, string>) =>
    fetch(`${testApp.baseUrl}/api/v1/auth/device`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ deviceId: crypto.randomUUID() }),
    });

  it('rotating x-forwarded-for does not get past the anonymous signup cap', async () => {
    const statuses: number[] = [];
    for (let i = 1; i <= 4; i++) {
      statuses.push((await createSession({ 'x-forwarded-for': `203.0.113.${i}` })).status);
    }
    expect(statuses).toEqual([200, 200, 200, 429]);
  });

  it('an internal or garbage trusted header stays in the socket bucket', async () => {
    expect((await createSession({ 'cf-connecting-ip': '10.1.2.3' })).status).toBe(429);
    expect((await createSession({ 'cf-connecting-ip': 'not-an-ip' })).status).toBe(429);
  });

  it('rotating x-forwarded-for does not get past the refresh rate limit', async () => {
    const statuses: number[] = [];
    for (let i = 1; i <= 11; i++) {
      const res = await fetch(`${testApp.baseUrl}/api/v1/auth/refresh`, {
        method: 'POST',
        headers: { 'x-forwarded-for': `198.51.100.${i}`, 'x-refresh-token': 'bogus' },
      });
      statuses.push(res.status);
    }
    expect(statuses.at(-1)).toBe(429);
  });
});
