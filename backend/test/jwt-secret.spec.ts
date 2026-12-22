import 'reflect-metadata';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { Test } from '@nestjs/testing';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { AuthModule } from '../src/auth/auth.module';

/** CR-002: production không được chạy bằng secret mặc định nằm trong repo. */
describe('JWT_ACCESS_SECRET', () => {
  let mongo: MongoMemoryServer;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
  }, 30000);

  afterAll(async () => {
    await mongo.stop();
  });

  const boot = async (nodeEnv: string, secret: string) => {
    vi.stubEnv('NODE_ENV', nodeEnv);
    vi.stubEnv('JWT_ACCESS_SECRET', secret);
    try {
      const moduleRef = await Test.createTestingModule({
        imports: [
          ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
          MongooseModule.forRoot(mongo.getUri(), { autoIndex: false }),
          AuthModule,
        ],
      }).compile();
      await moduleRef.close();
    } finally {
      vi.unstubAllEnvs();
    }
  };

  it.each(['', '   '])('refuses to start in production when it is %j', async (secret) => {
    await expect(boot('production', secret)).rejects.toThrow('JWT_ACCESS_SECRET');
  });

  it('starts in production with a secret, and in development without one', async () => {
    await expect(boot('production', 'a-real-secret-of-at-least-32-characters')).resolves.toBeUndefined();
    await expect(boot('development', '')).resolves.toBeUndefined();
  });
});
