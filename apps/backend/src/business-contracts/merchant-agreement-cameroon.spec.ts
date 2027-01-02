jest.mock('../notifications/notifications.service', () => ({
  NotificationsService: class NotificationsService {},
}));
import * as fs from 'fs';
import * as path from 'path';
import {
  MERCHANT_AGREEMENT_CM_TEMPLATE,
  MERCHANT_AGREEMENT_CM_VERSION,
  MERCHANT_AGREEMENT_TEMPLATE,
  MERCHANT_AGREEMENT_VERSION,
  merchantAgreementForCountry,
} from '../agreements/merchant-agreement.constants';
import { MerchantAgreementProviderService } from './merchant-agreement-provider.service';
import { BusinessVerificationService } from '../business-verification/business-verification.service';
import { PdfService } from '../pdf/pdf.service';
import { HasuraSystemService } from '../hasura/hasura-system.service';

const locales = ['en', 'fr'] as const;

const expected = {
  en: [
    'This Agreement is governed by Cameroonian law and the applicable OHADA uniform acts.',
    'competent courts of Yaoundé, Cameroon',
    'written notice given at least thirty (30) days before the new rate takes effect',
    '<h2>Annex — Rendasua commitments</h2>',
    "sent directly to the Merchant's Mobile Money account when the item is handed to the client or the courier",
    'no payout fees beyond the commission, which also covers MTN and Orange collection and disbursement costs',
    "Rendasua will never sell or resell the Merchant's customer data.",
    'no guarantee of results or sales',
    'only to customers who discovered the Merchant through Rendasua',
    "existing customers and customers who walk into the Merchant's premises are expressly excluded",
  ],
  fr: [
    'Le présent Contrat est régi par le droit camerounais et les actes uniformes de l’OHADA applicables.',
    'juridictions compétentes de Yaoundé, Cameroun',
    'préavis écrit d’au moins trente (30) jours avant l’entrée en vigueur du nouveau taux',
    '<h2>Annexe — Engagements de Rendasua</h2>',
    'versé directement sur le compte Mobile Money du Marchand lorsque l’article est remis au client ou au livreur',
    'Aucun frais de reversement n’est à la charge du Marchand au-delà de la commission, laquelle couvre également les frais d’encaissement et de décaissement de MTN et d’Orange.',
    'Rendasua ne vendra ni ne revendra jamais les données des clients du Marchand.',
    'Rendasua finance chaque mois des campagnes publicitaires générales',
    'aucune garantie de résultats ou de ventes',
    'uniquement aux clients qui ont découvert le Marchand par l’intermédiaire de Rendasua',
    'Les clients existants du Marchand et les clients qui se présentent directement dans son établissement en sont expressément exclus.',
  ],
};

function setup(
  country: string | null,
  locale: 'en' | 'fr' = 'en',
  acceptedVersion: string | null = null,
  source: 'location' | 'address' = 'location'
) {
  const countryQuery = jest.fn().mockResolvedValue({
    businesses_by_pk: {
      business_locations:
        source === 'location' && country ? [{ address: { country } }] : [],
      business_addresses:
        source === 'address' && country ? [{ address: { country } }] : [],
    },
  });
  const provider = new MerchantAgreementProviderService({
    executeQuery: countryQuery,
  } as unknown as HasuraSystemService);
  const user = {
    id: 'user-1',
    first_name: 'Ada',
    last_name: 'Lovelace',
    email: 'ada@example.com',
    preferred_language: locale,
    business: {
      id: 'biz-1',
      name: 'Ada Shop',
      merchant_agreement_version: acceptedVersion,
    },
  };
  const mutations = jest.fn().mockImplementation(async (query: string) =>
    query.includes('InsertAcceptance')
      ? {
          insert_business_merchant_agreement_acceptances_one: {
            id: 'acc-1',
            accepted_at: '2027-01-02T00:00:00.000Z',
          },
        }
      : { update_businesses_by_pk: { id: 'biz-1' } }
  );
  const pdf = jest.fn().mockResolvedValue({ id: 'pdf-1' });
  const email = jest.fn().mockResolvedValue(undefined);
  const service = Object.assign(
    Object.create(BusinessVerificationService.prototype),
    {
      logger: { error: jest.fn(), warn: jest.fn(), log: jest.fn() },
      hasuraUserService: { getUser: jest.fn().mockResolvedValue(user) },
      hasuraSystemService: {
        executeMutation: mutations,
        executeQuery: jest.fn(),
      },
      agreementProvider: provider,
      businessContractsService: {
        isBoldSignEnabledForBusiness: jest.fn().mockResolvedValue(false),
      },
      merchantLifecycleService: {
        recompute: jest.fn().mockResolvedValue(null),
      },
      pdfService: { generateMerchantAgreementPdf: pdf },
      notificationsService: { sendMerchantAgreementCopyEmail: email },
      linkAcceptancePdfUploadId: jest.fn().mockResolvedValue(true),
    }
  ) as BusinessVerificationService;
  return { service, user, mutations, pdf, email, countryQuery, provider };
}

async function pdfHtml(
  locale: 'en' | 'fr',
  agreementVersion: string,
  countryCode: string | null
): Promise<string> {
  const stop = new Error('captured');
  const convert = jest.fn().mockRejectedValue(stop);
  const service = Object.assign(Object.create(PdfService.prototype), {
    logger: { error: jest.fn(), warn: jest.fn(), log: jest.fn() },
    convertHtmlToPdf: convert,
  }) as PdfService;
  await expect(
    service.generateMerchantAgreementPdf({
      locale,
      businessName: 'Ada Shop',
      signerLegalName: 'Ada Lovelace',
      signerEmail: 'ada@example.com',
      agreementVersion,
      acceptedAt: '2027-01-02T00:00:00.000Z',
      countryCode,
    })
  ).rejects.toThrow(stop);
  return convert.mock.calls[0][0];
}

function checkCm(html: string, locale: 'en' | 'fr') {
  for (const text of expected[locale]) {
    expect(html).toContain(text);
  }
  expect(html).not.toContain('district judiciaire de Joliette');
  expect(html).not.toContain('judicial district of Joliette');
}

describe('country-specific merchant partnership agreement', () => {
  it.each(['CM', 'cm', ' CM ', 'CMR', 'Cameroon', 'Cameroun'])(
    'selects the Cameroon agreement for %s',
    (country) => {
      expect(merchantAgreementForCountry(country)).toEqual({
        version: MERCHANT_AGREEMENT_CM_VERSION,
        template: MERCHANT_AGREEMENT_CM_TEMPLATE,
      });
    }
  );

  it.each([
    'GA',
    'CA',
    'TG',
    'CD',
    'US',
    'BJ',
    'CI',
    'CG',
    'PH',
    '',
    null,
    undefined,
  ])('selects v2 for %s', (country) => {
    expect(merchantAgreementForCountry(country)).toEqual({
      version: MERCHANT_AGREEMENT_VERSION,
      template: MERCHANT_AGREEMENT_TEMPLATE,
    });
  });

  it('uses a distinct Cameroon version', () => {
    expect(MERCHANT_AGREEMENT_CM_VERSION).toBe('2027-01-1-cm');
    expect(MERCHANT_AGREEMENT_CM_VERSION).not.toBe(MERCHANT_AGREEMENT_VERSION);
  });

  describe.each(locales)('%s', (locale) => {
    it.each(['location', 'address'] as const)(
      'renders the Cameroon terms from the business %s country',
      async (source) => {
        const result = await setup(
          'CM',
          locale,
          null,
          source
        ).service.getMerchantAgreementForUser();
        expect(result.version).toBe(MERCHANT_AGREEMENT_CM_VERSION);
        expect(result.html).toContain(MERCHANT_AGREEMENT_CM_VERSION);
        expect(result.html).not.toContain('{{businessName}}');
        checkCm(result.html, locale);
      }
    );

    it.each(['GA', 'CA', 'TG', 'CD', 'US', null])(
      'renders unchanged v2 for %s',
      async (country) => {
        const result = await setup(
          country,
          locale
        ).service.getMerchantAgreementForUser();
        expect(result.version).toBe(MERCHANT_AGREEMENT_VERSION);
        expect(result.html).toContain('Joliette');
        expect(result.html).not.toContain('Yaoundé');
        expect(result.html).not.toContain(MERCHANT_AGREEMENT_CM_VERSION);
      }
    );

    it('renders the signed PDF according to the recorded version', async () => {
      checkCm(
        await pdfHtml(locale, MERCHANT_AGREEMENT_CM_VERSION, 'CM'),
        locale
      );
      const historical = await pdfHtml(
        locale,
        MERCHANT_AGREEMENT_VERSION,
        'CM'
      );
      expect(historical).toContain('Joliette');
      expect(historical).not.toContain('Yaoundé');
    });
  });

  it('uses proper French typography in the new Cameroon annex', () => {
    const html = fs.readFileSync(
      path.join(
        __dirname,
        '..',
        'agreements',
        MERCHANT_AGREEMENT_CM_TEMPLATE + '.fr.html'
      ),
      'utf8'
    );
    const start = html.indexOf('<h2>Annexe — Engagements de Rendasua</h2>');
    const annex = html.slice(start, html.indexOf('<h2>16.'));
    expect(start).toBeGreaterThan(-1);
    expect(annex).not.toContain("'");
    expect(annex).not.toMatch(/ [:;?!]/);
  });

  it.each([
    ['CM', MERCHANT_AGREEMENT_CM_VERSION, MERCHANT_AGREEMENT_VERSION],
    ['GA', MERCHANT_AGREEMENT_VERSION, MERCHANT_AGREEMENT_CM_VERSION],
    ['CA', MERCHANT_AGREEMENT_VERSION, MERCHANT_AGREEMENT_CM_VERSION],
  ])(
    'records only the applicable agreement for %s',
    async (country, version, wrongVersion) => {
      const t = setup(country, 'fr');
      await expect(
        t.service.acceptAgreement(
          { legalName: 'Ada Lovelace', agreementVersion: wrongVersion },
          undefined,
          undefined
        )
      ).rejects.toThrow('Agreement version is outdated');
      expect(t.mutations).not.toHaveBeenCalled();

      await t.service.acceptAgreement(
        { legalName: 'Ada Lovelace', agreementVersion: version },
        '127.0.0.1',
        'jest'
      );
      expect(t.mutations.mock.calls[0][1].row).toEqual(
        expect.objectContaining({
          agreement_version: version,
          country_code: country,
        })
      );
      expect(t.mutations.mock.calls[1][1]).toEqual(
        expect.objectContaining({ v: version })
      );
      expect(t.pdf).toHaveBeenCalledWith(
        expect.objectContaining({
          agreementVersion: version,
          countryCode: country,
        })
      );
      expect(t.email).toHaveBeenCalledWith(
        expect.objectContaining({ agreementVersion: version })
      );
    }
  );

  it('lets an existing Cameroon merchant accept the Cameroon version', async () => {
    const t = setup('CM', 'fr', MERCHANT_AGREEMENT_VERSION);
    const preview = await t.service.getMerchantAgreementForUser();
    expect(preview.acceptedVersion).toBe(MERCHANT_AGREEMENT_VERSION);
    expect(preview.version).toBe(MERCHANT_AGREEMENT_CM_VERSION);

    await t.service.acceptAgreement(
      {
        legalName: 'Ada Lovelace',
        agreementVersion: MERCHANT_AGREEMENT_CM_VERSION,
      },
      undefined,
      undefined
    );
    expect(t.mutations.mock.calls[0][1].row.agreement_version).toBe(
      MERCHANT_AGREEMENT_CM_VERSION
    );

    const duplicate = setup('CM', 'fr', MERCHANT_AGREEMENT_CM_VERSION);
    await expect(
      duplicate.service.acceptAgreement(
        {
          legalName: 'Ada Lovelace',
          agreementVersion: MERCHANT_AGREEMENT_CM_VERSION,
        },
        undefined,
        undefined
      )
    ).rejects.toThrow('already accepted');
    expect(duplicate.mutations).not.toHaveBeenCalled();
  });

  it('does not fall back to v2 when the country lookup fails', async () => {
    const t = setup('CM');
    t.countryQuery.mockRejectedValue(new Error('country lookup failed'));
    await expect(t.service.getMerchantAgreementForUser()).rejects.toThrow(
      'country lookup failed'
    );
    await expect(
      t.service.acceptAgreement(
        {
          legalName: 'Ada Lovelace',
          agreementVersion: MERCHANT_AGREEMENT_VERSION,
        },
        undefined,
        undefined
      )
    ).rejects.toThrow('country lookup failed');
    expect(t.mutations).not.toHaveBeenCalled();
    await expect(
      t.provider.getBusinessCountryCode('biz-1')
    ).resolves.toBeNull();
  });
});
