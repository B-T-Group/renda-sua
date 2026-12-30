import { HttpException, HttpStatus } from '@nestjs/common';
import { PhoneGateService } from './phone-gate.service';

describe('PhoneGateService', () => {
  const makeService = (userRow: any) => {
    const hasura = {
      executeQuery: jest.fn().mockResolvedValue({ users_by_pk: userRow }),
    } as any;
    return { service: new PhoneGateService(hasura), hasura };
  };

  it('allows users with a verified phone number', async () => {
    const { service } = makeService({
      id: 'u1',
      phone_number: '+237690000001',
      phone_number_verified: true,
    });
    await expect(service.assertVerifiedPhone('u1', 'order')).resolves.toBeUndefined();
  });

  it('throws 403 PHONE_VERIFICATION_REQUIRED when phone_number is missing', async () => {
    const { service } = makeService({
      id: 'u1',
      phone_number: null,
      phone_number_verified: false,
    });
    try {
      await service.assertVerifiedPhone('u1', 'listing');
      fail('Expected HttpException');
    } catch (err) {
      expect(err).toBeInstanceOf(HttpException);
      expect((err as HttpException).getStatus()).toBe(HttpStatus.FORBIDDEN);
      expect((err as HttpException).getResponse()).toMatchObject({
        code: 'PHONE_VERIFICATION_REQUIRED',
        trigger: 'listing',
      });
    }
  });

  it('throws 403 PHONE_VERIFICATION_REQUIRED when phone_number exists but is unverified', async () => {
    const { service } = makeService({
      id: 'u2',
      phone_number: '+237690000002',
      phone_number_verified: false,
    });
    try {
      await service.assertVerifiedPhone('u2', 'delivery');
      fail('Expected HttpException');
    } catch (err) {
      expect(err).toBeInstanceOf(HttpException);
      expect((err as HttpException).getStatus()).toBe(HttpStatus.FORBIDDEN);
      expect((err as HttpException).getResponse()).toMatchObject({
        code: 'PHONE_VERIFICATION_REQUIRED',
        trigger: 'delivery',
      });
    }
  });
});
