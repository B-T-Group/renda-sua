import { BadRequestException } from '@nestjs/common';
import { PaymentMethodFeeConfigService } from './payment-method-fee-config.service';

describe('PaymentMethodFeeConfigService', () => {
  let db: { query: jest.Mock };
  let service: PaymentMethodFeeConfigService;

  const sampleRow = {
    id: 'fee-cfg-1',
    country_code: 'CD',
    provider: 'pawapay',
    network: 'VODACOM_MPESA_COD',
    currency: 'CDF',
    collection_fee_bearer: 'PLATFORM',
    disbursement_fee_bearer: 'PLATFORM',
    collection_fee_rate_bps: 250,
    disbursement_fee_rate_bps: 200,
    collection_fixed_fee: '0',
    collection_min_fee: null,
    collection_max_fee: null,
    disbursement_fixed_fee: '0',
    disbursement_min_fee: null,
    disbursement_max_fee: null,
    is_active: true,
    notes: 'Vodacom M-Pesa',
    created_at: '2026-12-28T00:00:00.000Z',
    updated_at: '2026-12-28T00:00:00.000Z',
    updated_by: null,
  };

  beforeEach(() => {
    db = { query: jest.fn() };
    service = new PaymentMethodFeeConfigService(db as any);
  });

  it('resolves exact network first and falls back to DEFAULT in SQL query', async () => {
    db.query.mockResolvedValueOnce([sampleRow]);
    const res = await service.resolveFeeConfig('cd', 'PawaPay', 'vodacom_mpesa_cod', 'cdf');
    expect(res?.id).toBe('fee-cfg-1');
    expect(res?.collectionFeeRateBps).toBe(250);
    expect(db.query).toHaveBeenCalledWith(
      expect.stringContaining('network = ANY($4::text[])'),
      ['CD', 'pawapay', 'CDF', ['VODACOM_MPESA_COD', 'DEFAULT'], 'VODACOM_MPESA_COD']
    );
  });

  it('returns null when no active fee config exists (backward-compatible)', async () => {
    db.query.mockResolvedValueOnce([]);
    const res = await service.computeCollectionFee({
      countryCode: 'SN',
      provider: 'pawapay',
      currency: 'XOF',
      amount: 10000,
    });
    expect(res).toBeNull();
  });

  it('computes collection fee with CUSTOMER, MERCHANT, and PLATFORM bearers', async () => {
    db.query.mockResolvedValueOnce([
      { ...sampleRow, collection_fee_bearer: 'CUSTOMER', collection_fee_rate_bps: 300 },
    ]);
    const customer = await service.computeCollectionFee({
      countryCode: 'CD',
      provider: 'pawapay',
      network: 'ORANGE_COD',
      currency: 'CDF',
      amount: 20000,
    });
    expect(customer).toMatchObject({
      configId: 'fee-cfg-1',
      bearer: 'CUSTOMER',
      direction: 'COLLECTION',
      rateBps: 300,
      feeAmount: 600,
    });

    db.query.mockResolvedValueOnce([
      { ...sampleRow, collection_fee_bearer: 'MERCHANT', collection_fee_rate_bps: 320 },
    ]);
    const merchant = await service.computeCollectionFee({
      countryCode: 'CD',
      provider: 'pawapay',
      network: 'AIRTEL_COD',
      currency: 'USD',
      amount: 100,
    });
    expect(merchant).toMatchObject({
      bearer: 'MERCHANT',
      feeAmount: 3.2,
      netAmount: 96.8,
    });
  });

  it('computes disbursement fee and rejects invalid min > max on upsert', async () => {
    db.query.mockResolvedValueOnce([
      { ...sampleRow, disbursement_fee_bearer: 'MERCHANT', disbursement_fee_rate_bps: 216 },
    ]);
    const disb = await service.computeDisbursementFee({
      countryCode: 'CD',
      provider: 'pawapay',
      network: 'AIRTEL_COD',
      currency: 'USD',
      amount: 50,
    });
    expect(disb).toMatchObject({
      bearer: 'MERCHANT',
      direction: 'DISBURSEMENT',
      rateBps: 216,
      feeAmount: 1.08,
      netAmount: 48.92,
    });

    await expect(
      service.upsertFeeConfig({
        countryCode: 'CD',
        provider: 'pawapay',
        currency: 'USD',
        collectionMinFee: 10,
        collectionMaxFee: 5,
      })
    ).rejects.toThrow(BadRequestException);
  });

  it('caps MERCHANT collection fees at the charged amount and leaves PLATFORM uncapped', async () => {
    db.query.mockResolvedValueOnce([
      {
        ...sampleRow,
        collection_fee_bearer: 'MERCHANT',
        collection_fee_rate_bps: 250,
        collection_min_fee: '2',
        currency: 'USD',
      },
    ]);
    const merchant = await service.computeCollectionFee({
      countryCode: 'CD',
      provider: 'pawapay',
      currency: 'USD',
      amount: 0.5,
    });
    expect(merchant).toMatchObject({
      bearer: 'MERCHANT',
      feeAmount: 0.5,
      netAmount: 0,
    });

    db.query.mockResolvedValueOnce([
      {
        ...sampleRow,
        collection_fee_bearer: 'PLATFORM',
        collection_fee_rate_bps: 250,
        collection_min_fee: '2',
        currency: 'USD',
      },
    ]);
    const platform = await service.computeCollectionFee({
      countryCode: 'CD',
      provider: 'pawapay',
      currency: 'USD',
      amount: 0.5,
    });
    expect(platform).toMatchObject({
      bearer: 'PLATFORM',
      feeAmount: 2,
      netAmount: 0,
    });
  });

  it('fails open when fee lookup throws so checkout stays backward compatible', async () => {
    db.query.mockRejectedValueOnce(new Error('relation does not exist'));
    await expect(
      service.computeCollectionFee({
        countryCode: 'CM',
        provider: 'freemopay',
        currency: 'XAF',
        amount: 10000,
      })
    ).resolves.toBeNull();
  });

  it('rejects invalid bearers, out-of-range rates, and inverted disbursement caps', async () => {
    await expect(
      service.upsertFeeConfig({
        countryCode: 'CD',
        provider: 'pawapay',
        currency: 'USD',
        collectionFeeBearer: 'AGENT' as any,
      })
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.upsertFeeConfig({
        countryCode: 'CD',
        provider: 'pawapay',
        currency: 'USD',
        collectionFeeRateBps: 10001,
      })
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.upsertFeeConfig({
        countryCode: 'CD',
        provider: 'pawapay',
        currency: 'USD',
        disbursementMinFee: 8,
        disbursementMaxFee: 3,
      })
    ).rejects.toThrow(BadRequestException);

    expect(db.query).not.toHaveBeenCalled();
  });
});
