import * as http from 'http';
import { AddressInfo } from 'net';
import { INestApplication, Module } from '@nestjs/common';
import { APP_GUARD, NestFactory, Reflector } from '@nestjs/core';
import { ThrottlerModule, getStorageToken } from '@nestjs/throttler';
import { AuthGuard } from '../../auth/auth.guard';
import { AddressesService } from '../../addresses/addresses.service';
import { GoogleDistanceController } from '../../google/google-distance.controller';
import { GoogleDistanceService } from '../../google/google-distance.service';
import { UserThrottlerGuard } from './user-throttler.guard';

const verifyToken = jest.fn(async (token: string) => {
  if (token === 'user-a' || token === 'user-b') return { sub: token };
  throw new Error('invalid token');
});

class TestAuthModule {}
Module({
  providers: [
    {
      provide: AuthGuard,
      useFactory: () => {
        const guard = Object.create(AuthGuard.prototype) as AuthGuard;
        Object.assign(guard, {
          reflector: new Reflector(),
          logger: { debug: jest.fn(), warn: jest.fn(), error: jest.fn() },
          verifyToken,
          refreshRequestContextCls: jest.fn(),
        });
        return guard;
      },
    },
    { provide: APP_GUARD, useExisting: AuthGuard },
  ],
  exports: [AuthGuard],
})(TestAuthModule);

const places = jest.fn(async () => []);
class TestAppModule {}
Module({
  imports: [
    ThrottlerModule.forRoot([{ name: 'short', ttl: 60000, limit: 100 }]),
    TestAuthModule,
  ],
  controllers: [GoogleDistanceController],
  providers: [
    { provide: APP_GUARD, useClass: UserThrottlerGuard },
    {
      provide: GoogleDistanceService,
      useValue: {
        placesAutocomplete: places,
        placeDetails: async () => ({}),
        reverseGeocode: async () => ({}),
      },
    },
    { provide: AddressesService, useValue: {} },
  ],
})(TestAppModule);

describe('Address lookup rate limits over HTTP', () => {
  let app: INestApplication;
  let port: number;
  let storage: { onApplicationShutdown: () => void };

  beforeEach(async () => {
    places.mockClear();
    verifyToken.mockClear();
    app = await NestFactory.create(TestAppModule, { logger: false });
    app.setGlobalPrefix('api');
    (app as any).set('trust proxy', 1);
    await app.listen(0, '127.0.0.1');
    port = (app.getHttpServer().address() as AddressInfo).port;
    storage = app.get(getStorageToken(), { strict: false });
  });

  afterEach(async () => {
    if (storage) {
      const timers = (storage as any).timeoutIds as Map<
        string,
        NodeJS.Timeout[]
      >;
      for (const list of timers.values()) list.forEach(clearTimeout);
    }
    await app.close();
  });

  function call(
    path = '/google/places-autocomplete?input=Montreal&country=CA',
    ip = '192.0.2.10',
    token?: string
  ): Promise<{ status: number; headers: http.IncomingHttpHeaders }> {
    return new Promise((resolve, reject) => {
      const req = http.get(
        {
          host: '127.0.0.1',
          port,
          path: '/api' + path,
          headers: {
            'x-forwarded-for': ip,
            ...(token ? { authorization: 'Bearer ' + token } : {}),
          },
        },
        (res) => {
          res.resume();
          res.on('end', () =>
            resolve({ status: res.statusCode || 0, headers: res.headers })
          );
        }
      );
      req.on('error', reject);
    });
  }

  async function repeat(
    n: number,
    fn: (i: number) => Promise<{ status: number }>
  ) {
    for (let i = 0; i < n; i++) {
      expect((await fn(i)).status).toBe(200);
    }
  }

  it('blocks the 31st anonymous autocomplete request despite spoofed forwarding headers', async () => {
    await repeat(30, (i) =>
      call(undefined, '198.51.100.' + (i + 1) + ', 192.0.2.10')
    );
    const blocked = await call(undefined, '198.51.100.200, 192.0.2.10');
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    expect(Number(blocked.headers['retry-after'])).toBeLessThanOrEqual(60);
    expect(places).toHaveBeenCalledTimes(30);

    const otherClient = await call(undefined, '192.0.2.11');
    expect(otherClient.status).toBe(200);
  });

  it('keeps invalid tokens in the anonymous IP bucket', async () => {
    await repeat(30, (i) => call(undefined, '192.0.2.10', 'invalid-' + i));
    expect((await call(undefined, '192.0.2.10', 'invalid-last')).status).toBe(
      429
    );
    expect((await call()).status).toBe(429);
  });

  it('gives each verified user a separate higher limit', async () => {
    await repeat(30, () => call());
    await repeat(60, () => call(undefined, '192.0.2.10', 'user-a'));
    const blocked = await call(undefined, '192.0.2.99', 'user-a');
    expect(blocked.status).toBe(429);
    expect(blocked.headers['retry-after']).toBeDefined();
    expect((await call(undefined, '192.0.2.10', 'user-b')).status).toBe(200);
    expect(verifyToken).toHaveBeenCalledTimes(62);
  });

  it('limits place details and reverse geocoding', async () => {
    await repeat(20, () => call('/google/place-details?place_id=abc'));
    const details = await call('/google/place-details?place_id=abc');
    expect(details.status).toBe(429);
    expect(details.headers['retry-after']).toBeDefined();

    await repeat(30, () => call('/google/geocode?lat=45.5&lng=-73.5'));
    const reverse = await call('/google/geocode?lat=45.5&lng=-73.5');
    expect(reverse.status).toBe(429);
    expect(reverse.headers['retry-after']).toBeDefined();
  });
});
