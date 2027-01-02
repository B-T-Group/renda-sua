jest.mock('../notifications/notifications.service', () => ({
  NotificationsService: class NotificationsService {},
}));
import Mustache from 'mustache';
import {
  MERCHANT_AGREEMENT_CM_VERSION,
  MERCHANT_AGREEMENT_VERSION,
} from '../agreements/merchant-agreement.constants';
import { BusinessVerificationService } from '../business-verification/business-verification.service';
import { PdfService } from '../pdf/pdf.service';

// Private fields are stubbed to exercise the real rendering methods.
type TestService = Record<string, unknown> & {
  generateMerchantAgreementPdf: PdfService['generateMerchantAgreementPdf'];
};

describe('merchant agreement rendering with commission pricing models', () => {
  const headings = {
    en: [
      'Commission added on top of the Merchant',
      'Commission included in the Merchant',
    ],
    fr: [
      'Commission ajoutée au prix du Marchand',
      'Commission incluse dans le prix fixé par le Marchand',
    ],
  };

  function preview(locale: 'en' | 'fr', country: string, configured = true) {
    const service: TestService = Object.create(
      BusinessVerificationService.prototype
    );
    service.requireBusinessUser = jest.fn().mockResolvedValue({
      first_name: 'Ada',
      last_name: 'Lovelace',
      email: 'ada@example.com',
      preferred_language: locale,
      business: { id: 'biz-1', name: 'Ada & <Shop>' },
    });
    service.agreementProvider = {
      getBusinessCountryCode: jest.fn().mockResolvedValue(country),
    };
    if (configured) {
      service.commissionConfigService = {
        getRatesForCountry: jest
          .fn()
          .mockResolvedValue({ itemPercent: 9, restaurantPercent: 4 }),
      };
    }
    return service as BusinessVerificationService;
  }

  it.each([
    ['en', 'CA', true, 9, 4],
    ['fr', 'CA', true, 9, 4],
    ['en', 'CM', false, 7, 5],
    ['fr', 'CM', false, 7, 5],
    ['en', 'CA', false, 12, 5],
    ['fr', 'CA', false, 12, 5],
  ] as const)(
    'renders the %s preview for %s (configured rates: %s)',
    async (locale, country, configured, item, restaurant) => {
      const result = await preview(
        locale,
        country,
        configured
      ).getMerchantAgreementForUser();
      const expectedVersion =
        country === 'CM'
          ? MERCHANT_AGREEMENT_CM_VERSION
          : MERCHANT_AGREEMENT_VERSION;
      expect(result.version).toBe(expectedVersion);
      expect(result.locale).toBe(locale);
      for (const heading of headings[locale]) {
        expect(result.html).toContain(heading);
      }
      expect(result.html).toContain('<td>' + item + ' %</td>');
      expect(result.html).toContain('<td>' + restaurant + ' %</td>');
      expect(result.html).toContain('Ada &amp; &lt;Shop&gt;');
      expect(result.html).toContain(expectedVersion);
      expect(result.html).not.toContain('{{');
      expect(result.html).not.toContain('undefined');
    }
  );

  it.each(['en', 'fr'] as const)(
    'renders the signed %s PDF with both models and the signature',
    async (locale) => {
      const convert = jest.fn().mockResolvedValue(Buffer.from('pdf'));
      const service: TestService = Object.create(PdfService.prototype);
      service.logger = { error: jest.fn(), warn: jest.fn(), log: jest.fn() };
      service.convertHtmlToPdf = convert;
      service.getDocumentTypeId = jest.fn().mockResolvedValue('doc-type');
      service.commissionConfigService = {
        getRatesForCountry: jest
          .fn()
          .mockResolvedValue({ itemPercent: 11, restaurantPercent: 6 }),
      };
      const stop = new Error('captured agreement HTML');
      convert.mockRejectedValue(stop);

      await expect(
        service.generateMerchantAgreementPdf({
          locale,
          businessName: 'Ada Shop',
          signerLegalName: 'Ada Lovelace',
          signerEmail: 'ada@example.com',
          agreementVersion: MERCHANT_AGREEMENT_VERSION,
          acceptedAt: '2026-12-26T00:00:00.000Z',
          signatureBase64: 'aaaa',
          countryCode: 'CA',
        })
      ).rejects.toThrow(stop);

      const html: string = convert.mock.calls[0][0];
      for (const heading of headings[locale]) {
        expect(html).toContain(heading);
      }
      expect(html).toContain('<td>11 %</td>');
      expect(html).toContain('<td>6 %</td>');
      expect(html).toContain(
        'src="' + Mustache.escape('data:image/png;base64,aaaa') + '"'
      );
      expect(html).toContain(MERCHANT_AGREEMENT_VERSION);
      expect(html).not.toContain('{{');
      expect(html).not.toContain('undefined');
    }
  );
});
