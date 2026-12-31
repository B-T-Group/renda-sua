import { PhoneAutoVerificationService } from './phone-auto-verification.service';
import { sameInternationalPhone } from './phone-match.util';

describe('sameInternationalPhone', () => {
  it('matches the same number written with +, 00, or no plus', () => {
    expect(sameInternationalPhone('+237690001234', '237690001234')).toBe(true);
    expect(sameInternationalPhone('+237 690 00 12 34', '00237690001234')).toBe(true);
  });

  it('does not match different numbers or invalid input', () => {
    expect(sameInternationalPhone('+237690001234', '+237690001235')).toBe(false);
    expect(sameInternationalPhone('+237690001234', '690001234')).toBe(false);
    expect(sameInternationalPhone(null, '+237690001234')).toBe(false);
  });
});

describe('PhoneAutoVerificationService', () => {
  function build() {
    const hasura = {
      executeQuery: jest.fn(),
      executeMutation: jest.fn().mockResolvedValue({ update_users: { affected_rows: 1 } }),
    };
    return { service: new PhoneAutoVerificationService(hasura as any), hasura };
  }

  const payment = {
    id: 'tx-1',
    status: 'success',
    provider: 'mypvit',
    transaction_type: 'PAYMENT',
    account_id: 'acc-1',
    customer_phone: '237690001234',
  };

  it('marks the account owner phone verified when the payer number matches', async () => {
    const { service, hasura } = build();
    hasura.executeQuery.mockResolvedValue({
      accounts_by_pk: {
        user_id: 'u-1',
        user: {
          id: 'u-1',
          phone_number: '+237690001234',
          phone_number_verified: false,
          account_status: 'active',
        },
      },
    });
    await expect(service.markVerifiedFromMobileMoneyPayment(payment)).resolves.toBe(true);
    expect(hasura.executeMutation).toHaveBeenCalledWith(
      expect.stringContaining('phone_number_verified: true'),
      { id: 'u-1', phone: '+237690001234' }
    );
  });

  it('marks a phone verified when the stored verified flag is still null', async () => {
    const { service, hasura } = build();
    hasura.executeQuery.mockResolvedValue({
      accounts_by_pk: {
        user_id: 'u-1',
        user: {
          id: 'u-1',
          phone_number: '+237690001234',
          phone_number_verified: null,
          account_status: 'active',
        },
      },
    });
    await expect(service.markVerifiedFromMobileMoneyPayment(payment)).resolves.toBe(true);
    expect(hasura.executeMutation).toHaveBeenCalledWith(
      expect.stringContaining('phone_number_verified: { _is_null: true }'),
      { id: 'u-1', phone: '+237690001234' }
    );
  });

  it('marks a null verified flag after an SMS OTP to the same phone', async () => {
    const { service, hasura } = build();
    hasura.executeQuery.mockResolvedValue({
      users_by_pk: {
        id: 'u-1',
        phone_number: '+237690001234',
        phone_number_verified: null,
      },
    });
    await expect(service.markVerifiedFromSmsOtp('u-1', '+237690001234')).resolves.toBe(true);
    expect(hasura.executeMutation).toHaveBeenCalled();
  });

  it('does not verify when the payer number differs, the payment is a payout, or it is Stripe', async () => {
    const { service, hasura } = build();
    hasura.executeQuery.mockResolvedValue({
      accounts_by_pk: {
        user_id: 'u-1',
        user: {
          id: 'u-1',
          phone_number: '+237690009999',
          phone_number_verified: false,
          account_status: 'active',
        },
      },
    });
    await expect(service.markVerifiedFromMobileMoneyPayment(payment)).resolves.toBe(false);
    await expect(
      service.markVerifiedFromMobileMoneyPayment({ ...payment, transaction_type: 'GIVE_CHANGE' })
    ).resolves.toBe(false);
    await expect(
      service.markVerifiedFromMobileMoneyPayment({ ...payment, provider: 'stripe' })
    ).resolves.toBe(false);
    await expect(
      service.markVerifiedFromMobileMoneyPayment({ ...payment, status: 'failed' })
    ).resolves.toBe(false);
    expect(hasura.executeMutation).not.toHaveBeenCalled();
  });

  it('marks the phone verified after an SMS OTP to that same phone', async () => {
    const { service, hasura } = build();
    hasura.executeQuery.mockResolvedValue({
      users_by_pk: {
        id: 'u-1',
        phone_number: '+237690001234',
        phone_number_verified: false,
      },
    });
    await expect(service.markVerifiedFromSmsOtp('u-1', '+237690001234')).resolves.toBe(true);
  });

  it('does not mark a different phone after an SMS OTP', async () => {
    const { service, hasura } = build();
    hasura.executeQuery.mockResolvedValue({
      users_by_pk: {
        id: 'u-1',
        phone_number: '+237690001234',
        phone_number_verified: false,
      },
    });
    await expect(service.markVerifiedFromSmsOtp('u-1', '+237611111111')).resolves.toBe(false);
    expect(hasura.executeMutation).not.toHaveBeenCalled();
  });
});
