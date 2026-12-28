import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import {
  COLLECTION_FEE_BEARERS,
  CollectionFeeBearer,
  computePaymentMethodFee,
  DISBURSEMENT_FEE_BEARERS,
  DisbursementFeeBearer,
  normalizeFeeCountry,
  normalizeFeeCurrency,
  normalizeFeeNetwork,
  normalizeFeeProvider,
  PaymentMethodFeeConfig,
  ResolvedCollectionFee,
  ResolvedDisbursementFee,
} from './payment-method-fee.util';

export interface ListPaymentMethodFeeConfigsFilter {
  countryCode?: string;
  provider?: string;
  activeOnly?: boolean;
}

export interface UpsertPaymentMethodFeeConfigInput {
  countryCode: string;
  provider: string;
  network?: string;
  currency: string;
  collectionFeeBearer?: CollectionFeeBearer;
  disbursementFeeBearer?: DisbursementFeeBearer;
  collectionFeeRateBps?: number;
  disbursementFeeRateBps?: number;
  collectionFixedFee?: number;
  collectionMinFee?: number | null;
  collectionMaxFee?: number | null;
  disbursementFixedFee?: number;
  disbursementMinFee?: number | null;
  disbursementMaxFee?: number | null;
  isActive?: boolean;
  notes?: string | null;
}

export interface UpdatePaymentMethodFeeConfigInput {
  collectionFeeBearer?: CollectionFeeBearer;
  disbursementFeeBearer?: DisbursementFeeBearer;
  collectionFeeRateBps?: number;
  disbursementFeeRateBps?: number;
  collectionFixedFee?: number;
  collectionMinFee?: number | null;
  collectionMaxFee?: number | null;
  disbursementFixedFee?: number;
  disbursementMinFee?: number | null;
  disbursementMaxFee?: number | null;
  isActive?: boolean;
  notes?: string | null;
}

interface PaymentMethodFeeConfigRow {
  id: string;
  country_code: string;
  provider: string;
  network: string;
  currency: string;
  collection_fee_bearer: CollectionFeeBearer;
  disbursement_fee_bearer: DisbursementFeeBearer;
  collection_fee_rate_bps: number;
  disbursement_fee_rate_bps: number;
  collection_fixed_fee: string | number;
  collection_min_fee: string | number | null;
  collection_max_fee: string | number | null;
  disbursement_fixed_fee: string | number;
  disbursement_min_fee: string | number | null;
  disbursement_max_fee: string | number | null;
  is_active: boolean;
  notes: string | null;
  created_at: string | Date;
  updated_at: string | Date;
  updated_by: string | null;
}

@Injectable()
export class PaymentMethodFeeConfigService {
  private readonly logger = new Logger(PaymentMethodFeeConfigService.name);

  constructor(private readonly db: DatabaseService) {}

  private mapRow(row: PaymentMethodFeeConfigRow): PaymentMethodFeeConfig {
    return {
      id: row.id,
      countryCode: String(row.country_code).trim().toUpperCase(),
      provider: String(row.provider).trim().toLowerCase(),
      network: String(row.network || 'DEFAULT').trim().toUpperCase(),
      currency: String(row.currency).trim().toUpperCase(),
      collectionFeeBearer: row.collection_fee_bearer,
      disbursementFeeBearer: row.disbursement_fee_bearer,
      collectionFeeRateBps: Number(row.collection_fee_rate_bps ?? 0),
      disbursementFeeRateBps: Number(row.disbursement_fee_rate_bps ?? 0),
      collectionFixedFee: Number(row.collection_fixed_fee ?? 0),
      collectionMinFee:
        row.collection_min_fee != null ? Number(row.collection_min_fee) : null,
      collectionMaxFee:
        row.collection_max_fee != null ? Number(row.collection_max_fee) : null,
      disbursementFixedFee: Number(row.disbursement_fixed_fee ?? 0),
      disbursementMinFee:
        row.disbursement_min_fee != null ? Number(row.disbursement_min_fee) : null,
      disbursementMaxFee:
        row.disbursement_max_fee != null ? Number(row.disbursement_max_fee) : null,
      isActive: Boolean(row.is_active),
      notes: row.notes ?? null,
      createdAt:
        row.created_at instanceof Date
          ? row.created_at.toISOString()
          : String(row.created_at),
      updatedAt:
        row.updated_at instanceof Date
          ? row.updated_at.toISOString()
          : String(row.updated_at),
      updatedBy: row.updated_by ?? null,
    };
  }

  private validateFeeParams(params: {
    collectionFeeBearer: CollectionFeeBearer;
    disbursementFeeBearer: DisbursementFeeBearer;
    collectionFeeRateBps: number;
    disbursementFeeRateBps: number;
    collectionFixedFee: number;
    collectionMinFee: number | null;
    collectionMaxFee: number | null;
    disbursementFixedFee: number;
    disbursementMinFee: number | null;
    disbursementMaxFee: number | null;
  }): void {
    if (!COLLECTION_FEE_BEARERS.includes(params.collectionFeeBearer)) {
      throw new BadRequestException(
        `Invalid collectionFeeBearer: ${params.collectionFeeBearer}`
      );
    }
    if (!DISBURSEMENT_FEE_BEARERS.includes(params.disbursementFeeBearer)) {
      throw new BadRequestException(
        `Invalid disbursementFeeBearer: ${params.disbursementFeeBearer}`
      );
    }
    for (const [label, rate] of [
      ['collectionFeeRateBps', params.collectionFeeRateBps],
      ['disbursementFeeRateBps', params.disbursementFeeRateBps],
    ] as const) {
      if (!Number.isInteger(rate) || rate < 0 || rate > 10000) {
        throw new BadRequestException(
          `${label} must be an integer between 0 and 10000`
        );
      }
    }
    for (const [label, val] of [
      ['collectionFixedFee', params.collectionFixedFee],
      ['disbursementFixedFee', params.disbursementFixedFee],
    ] as const) {
      if (!Number.isFinite(val) || val < 0) {
        throw new BadRequestException(`${label} must be >= 0`);
      }
    }
    for (const [label, val] of [
      ['collectionMinFee', params.collectionMinFee],
      ['collectionMaxFee', params.collectionMaxFee],
      ['disbursementMinFee', params.disbursementMinFee],
      ['disbursementMaxFee', params.disbursementMaxFee],
    ] as const) {
      if (val != null && (!Number.isFinite(val) || val < 0)) {
        throw new BadRequestException(`${label} must be null or >= 0`);
      }
    }
    if (
      params.collectionMinFee != null &&
      params.collectionMaxFee != null &&
      params.collectionMaxFee < params.collectionMinFee
    ) {
      throw new BadRequestException(
        'collectionMaxFee must be >= collectionMinFee'
      );
    }
    if (
      params.disbursementMinFee != null &&
      params.disbursementMaxFee != null &&
      params.disbursementMaxFee < params.disbursementMinFee
    ) {
      throw new BadRequestException(
        'disbursementMaxFee must be >= disbursementMinFee'
      );
    }
  }

  /**
   * Resolves the active fee config for (countryCode, provider, network, currency).
   * Tries exact network first, falls back to 'DEFAULT', returns null if none active.
   */
  async resolveFeeConfig(
    countryCode: string | null | undefined,
    provider: string | null | undefined,
    network: string | null | undefined,
    currency: string | null | undefined
  ): Promise<PaymentMethodFeeConfig | null> {
    const code = normalizeFeeCountry(countryCode);
    const prov = normalizeFeeProvider(provider);
    const net = normalizeFeeNetwork(network);
    const curr = normalizeFeeCurrency(currency);
    if (!code || !prov || !curr) return null;

    try {
      const networks = net === 'DEFAULT' ? ['DEFAULT'] : [net, 'DEFAULT'];
      const rows = await this.db.query<PaymentMethodFeeConfigRow>(
        `SELECT *
         FROM public.payment_method_fee_configs
         WHERE country_code = $1
           AND provider = $2
           AND currency = $3
           AND network = ANY($4::text[])
           AND is_active = true
         ORDER BY CASE WHEN network = $5 THEN 0 ELSE 1 END
         LIMIT 1`,
        [code, prov, curr, networks, net]
      );
      return rows[0] ? this.mapRow(rows[0]) : null;
    } catch (error: any) {
      this.logger.warn(
        `Failed to resolve payment method fee config for ${code}/${prov}/${net}/${curr}: ${error?.message || error}`
      );
      return null;
    }
  }

  async computeCollectionFee(params: {
    countryCode: string | null | undefined;
    provider: string | null | undefined;
    network?: string | null;
    currency: string | null | undefined;
    amount: number;
  }): Promise<ResolvedCollectionFee | null> {
    const config = await this.resolveFeeConfig(
      params.countryCode,
      params.provider,
      params.network,
      params.currency
    );
    if (!config) return null;
    const computed = computePaymentMethodFee({
      amount: params.amount,
      currency: config.currency,
      rateBps: config.collectionFeeRateBps,
      fixedFee: config.collectionFixedFee,
      minFee: config.collectionMinFee,
      maxFee: config.collectionMaxFee,
      capAtAmount: config.collectionFeeBearer === 'MERCHANT',
    });
    return {
      ...computed,
      configId: config.id,
      bearer: config.collectionFeeBearer,
      direction: 'COLLECTION',
    };
  }

  async computeDisbursementFee(params: {
    countryCode: string | null | undefined;
    provider: string | null | undefined;
    network?: string | null;
    currency: string | null | undefined;
    amount: number;
  }): Promise<ResolvedDisbursementFee | null> {
    const config = await this.resolveFeeConfig(
      params.countryCode,
      params.provider,
      params.network,
      params.currency
    );
    if (!config) return null;
    const computed = computePaymentMethodFee({
      amount: params.amount,
      currency: config.currency,
      rateBps: config.disbursementFeeRateBps,
      fixedFee: config.disbursementFixedFee,
      minFee: config.disbursementMinFee,
      maxFee: config.disbursementMaxFee,
      capAtAmount: true,
    });
    return {
      ...computed,
      configId: config.id,
      bearer: config.disbursementFeeBearer,
      direction: 'DISBURSEMENT',
    };
  }

  async listFeeConfigs(
    filter: ListPaymentMethodFeeConfigsFilter = {}
  ): Promise<PaymentMethodFeeConfig[]> {
    const conditions: string[] = [];
    const values: unknown[] = [];

    if (filter.countryCode?.trim()) {
      values.push(normalizeFeeCountry(filter.countryCode));
      conditions.push(`country_code = $${values.length}`);
    }
    if (filter.provider?.trim()) {
      values.push(normalizeFeeProvider(filter.provider));
      conditions.push(`provider = $${values.length}`);
    }
    if (filter.activeOnly) {
      conditions.push(`is_active = true`);
    }

    const whereClause = conditions.length
      ? `WHERE ${conditions.join(' AND ')}`
      : '';
    const rows = await this.db.query<PaymentMethodFeeConfigRow>(
      `SELECT *
       FROM public.payment_method_fee_configs
       ${whereClause}
       ORDER BY country_code ASC, provider ASC, network ASC, currency ASC`,
      values
    );
    return rows.map((row) => this.mapRow(row));
  }

  async listFeeSummariesByCountry(): Promise<
    Map<string, PaymentMethodFeeConfig[]>
  > {
    const map = new Map<string, PaymentMethodFeeConfig[]>();
    try {
      const rows = await this.listFeeConfigs({ activeOnly: true });
      for (const row of rows) {
        const list = map.get(row.countryCode) ?? [];
        list.push(row);
        map.set(row.countryCode, list);
      }
    } catch (error: any) {
      this.logger.warn(
        `Failed to load payment method fee summaries: ${error?.message || error}`
      );
    }
    return map;
  }

  async upsertFeeConfig(
    input: UpsertPaymentMethodFeeConfigInput,
    actorUserId?: string | null
  ): Promise<PaymentMethodFeeConfig> {
    const countryCode = normalizeFeeCountry(input.countryCode);
    const provider = normalizeFeeProvider(input.provider);
    const network = normalizeFeeNetwork(input.network);
    const currency = normalizeFeeCurrency(input.currency);

    if (!countryCode || countryCode.length !== 2) {
      throw new BadRequestException(
        'countryCode must be a 2-letter ISO alpha-2 code'
      );
    }
    if (!provider) {
      throw new BadRequestException('provider is required');
    }
    if (!currency || currency.length !== 3) {
      throw new BadRequestException(
        'currency must be a 3-letter ISO-4217 currency code'
      );
    }

    const normalized = {
      collectionFeeBearer: input.collectionFeeBearer ?? 'PLATFORM',
      disbursementFeeBearer: input.disbursementFeeBearer ?? 'PLATFORM',
      collectionFeeRateBps: Math.round(Number(input.collectionFeeRateBps ?? 0)),
      disbursementFeeRateBps: Math.round(
        Number(input.disbursementFeeRateBps ?? 0)
      ),
      collectionFixedFee: Number(input.collectionFixedFee ?? 0),
      collectionMinFee:
        input.collectionMinFee != null ? Number(input.collectionMinFee) : null,
      collectionMaxFee:
        input.collectionMaxFee != null ? Number(input.collectionMaxFee) : null,
      disbursementFixedFee: Number(input.disbursementFixedFee ?? 0),
      disbursementMinFee:
        input.disbursementMinFee != null
          ? Number(input.disbursementMinFee)
          : null,
      disbursementMaxFee:
        input.disbursementMaxFee != null
          ? Number(input.disbursementMaxFee)
          : null,
    };

    this.validateFeeParams(normalized);

    const rows = await this.db.query<PaymentMethodFeeConfigRow>(
      `INSERT INTO public.payment_method_fee_configs (
         country_code, provider, network, currency,
         collection_fee_bearer, disbursement_fee_bearer,
         collection_fee_rate_bps, disbursement_fee_rate_bps,
         collection_fixed_fee, collection_min_fee, collection_max_fee,
         disbursement_fixed_fee, disbursement_min_fee, disbursement_max_fee,
         is_active, notes, updated_by, updated_at
       ) VALUES (
         $1, $2, $3, $4,
         $5, $6,
         $7, $8,
         $9, $10, $11,
         $12, $13, $14,
         $15, $16, $17, now()
       )
       ON CONFLICT (country_code, provider, network, currency)
       DO UPDATE SET
         collection_fee_bearer = EXCLUDED.collection_fee_bearer,
         disbursement_fee_bearer = EXCLUDED.disbursement_fee_bearer,
         collection_fee_rate_bps = EXCLUDED.collection_fee_rate_bps,
         disbursement_fee_rate_bps = EXCLUDED.disbursement_fee_rate_bps,
         collection_fixed_fee = EXCLUDED.collection_fixed_fee,
         collection_min_fee = EXCLUDED.collection_min_fee,
         collection_max_fee = EXCLUDED.collection_max_fee,
         disbursement_fixed_fee = EXCLUDED.disbursement_fixed_fee,
         disbursement_min_fee = EXCLUDED.disbursement_min_fee,
         disbursement_max_fee = EXCLUDED.disbursement_max_fee,
         is_active = EXCLUDED.is_active,
         notes = EXCLUDED.notes,
         updated_by = EXCLUDED.updated_by,
         updated_at = now()
       RETURNING *`,
      [
        countryCode,
        provider,
        network,
        currency,
        normalized.collectionFeeBearer,
        normalized.disbursementFeeBearer,
        normalized.collectionFeeRateBps,
        normalized.disbursementFeeRateBps,
        normalized.collectionFixedFee,
        normalized.collectionMinFee,
        normalized.collectionMaxFee,
        normalized.disbursementFixedFee,
        normalized.disbursementMinFee,
        normalized.disbursementMaxFee,
        input.isActive ?? true,
        input.notes ?? null,
        actorUserId ?? null,
      ]
    );
    return this.mapRow(rows[0]);
  }

  async updateFeeConfig(
    id: string,
    input: UpdatePaymentMethodFeeConfigInput,
    actorUserId?: string | null
  ): Promise<PaymentMethodFeeConfig> {
    const existingRows = await this.db.query<PaymentMethodFeeConfigRow>(
      `SELECT * FROM public.payment_method_fee_configs WHERE id = $1 LIMIT 1`,
      [id]
    );
    if (!existingRows[0]) {
      throw new NotFoundException(`Payment method fee config ${id} not found`);
    }
    const existing = this.mapRow(existingRows[0]);
    const merged = {
      collectionFeeBearer:
        input.collectionFeeBearer ?? existing.collectionFeeBearer,
      disbursementFeeBearer:
        input.disbursementFeeBearer ?? existing.disbursementFeeBearer,
      collectionFeeRateBps:
        input.collectionFeeRateBps !== undefined
          ? Math.round(Number(input.collectionFeeRateBps))
          : existing.collectionFeeRateBps,
      disbursementFeeRateBps:
        input.disbursementFeeRateBps !== undefined
          ? Math.round(Number(input.disbursementFeeRateBps))
          : existing.disbursementFeeRateBps,
      collectionFixedFee:
        input.collectionFixedFee !== undefined
          ? Number(input.collectionFixedFee)
          : existing.collectionFixedFee,
      collectionMinFee:
        input.collectionMinFee !== undefined
          ? input.collectionMinFee != null
            ? Number(input.collectionMinFee)
            : null
          : existing.collectionMinFee,
      collectionMaxFee:
        input.collectionMaxFee !== undefined
          ? input.collectionMaxFee != null
            ? Number(input.collectionMaxFee)
            : null
          : existing.collectionMaxFee,
      disbursementFixedFee:
        input.disbursementFixedFee !== undefined
          ? Number(input.disbursementFixedFee)
          : existing.disbursementFixedFee,
      disbursementMinFee:
        input.disbursementMinFee !== undefined
          ? input.disbursementMinFee != null
            ? Number(input.disbursementMinFee)
            : null
          : existing.disbursementMinFee,
      disbursementMaxFee:
        input.disbursementMaxFee !== undefined
          ? input.disbursementMaxFee != null
            ? Number(input.disbursementMaxFee)
            : null
          : existing.disbursementMaxFee,
    };

    this.validateFeeParams(merged);

    const rows = await this.db.query<PaymentMethodFeeConfigRow>(
      `UPDATE public.payment_method_fee_configs
       SET collection_fee_bearer = $2,
           disbursement_fee_bearer = $3,
           collection_fee_rate_bps = $4,
           disbursement_fee_rate_bps = $5,
           collection_fixed_fee = $6,
           collection_min_fee = $7,
           collection_max_fee = $8,
           disbursement_fixed_fee = $9,
           disbursement_min_fee = $10,
           disbursement_max_fee = $11,
           is_active = $12,
           notes = $13,
           updated_by = $14,
           updated_at = now()
       WHERE id = $1
       RETURNING *`,
      [
        id,
        merged.collectionFeeBearer,
        merged.disbursementFeeBearer,
        merged.collectionFeeRateBps,
        merged.disbursementFeeRateBps,
        merged.collectionFixedFee,
        merged.collectionMinFee,
        merged.collectionMaxFee,
        merged.disbursementFixedFee,
        merged.disbursementMinFee,
        merged.disbursementMaxFee,
        input.isActive !== undefined ? Boolean(input.isActive) : existing.isActive,
        input.notes !== undefined ? input.notes : existing.notes,
        actorUserId ?? null,
      ]
    );
    return this.mapRow(rows[0]);
  }

  async toggleFeeConfigActive(
    id: string,
    isActive: boolean,
    actorUserId?: string | null
  ): Promise<PaymentMethodFeeConfig> {
    const rows = await this.db.query<PaymentMethodFeeConfigRow>(
      `UPDATE public.payment_method_fee_configs
       SET is_active = $2,
           updated_by = $3,
           updated_at = now()
       WHERE id = $1
       RETURNING *`,
      [id, Boolean(isActive), actorUserId ?? null]
    );
    if (!rows[0]) {
      throw new NotFoundException(`Payment method fee config ${id} not found`);
    }
    return this.mapRow(rows[0]);
  }
}
