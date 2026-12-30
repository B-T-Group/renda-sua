import { generateKeyPairSync } from 'crypto';
import { buildAppleClientSecretJwt, revokeAppleToken } from './apple-revoke.util';

describe('apple-revoke.util', () => {
  const { privateKey } = generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  });

  it('builds a valid ES256 client_secret JWT with Apple claims', () => {
    const jwt = buildAppleClientSecretJwt({
      teamId: 'A289B23AXW',
      keyId: 'KEY1234567',
      clientId: 'com.rendasua.web',
      privateKey,
      nowSeconds: 1700000000,
    });
    const parts = jwt.split('.');
    expect(parts).toHaveLength(3);
    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    expect(header).toEqual({ alg: 'ES256', kid: 'KEY1234567', typ: 'JWT' });
    expect(payload).toEqual({
      iss: 'A289B23AXW',
      iat: 1700000000,
      exp: 1700000300,
      aud: 'https://appleid.apple.com',
      sub: 'com.rendasua.web',
    });
  });

  it('POSTs form-urlencoded revoke request to appleid.apple.com', async () => {
    const fetchSpy = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue({ ok: true, status: 200 } as any);

    const res = await revokeAppleToken({
      token: 'apple-refresh-123',
      teamId: 'A289B23AXW',
      keyId: 'KEY1234567',
      clientId: 'com.rendasua.web',
      privateKey,
    });

    expect(res).toEqual({ ok: true, status: 200 });
    expect(fetchSpy).toHaveBeenCalledWith(
      'https://appleid.apple.com/auth/revoke',
      expect.objectContaining({
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      })
    );
    fetchSpy.mockRestore();
  });
});
