import { maskContactInfo } from './contact-masking.util';

describe('maskContactInfo', () => {
  it('leaves normal EN/FR messages and prices untouched', () => {
    const res = maskContactInfo(
      'Bonjour, est-ce que le sac à 28 500 XAF ou 150,000 FCFA est disponible à 10:42 ?'
    );
    expect(res.wasMasked).toBe(false);
    expect(res.maskedKinds).toEqual([]);
    expect(res.text).toBe(
      'Bonjour, est-ce que le sac à 28 500 XAF ou 150,000 FCFA est disponible à 10:42 ?'
    );
  });

  it('masks Cameroon, Gabon, DRC and North American phone numbers', () => {
    expect(maskContactInfo('Call me at +237 699 27 75 97').text).toBe(
      'Call me at [number hidden]'
    );
    expect(maskContactInfo('Écrivez-moi au 651-10-22-00 svp').text).toBe(
      'Écrivez-moi au [number hidden] svp'
    );
    expect(maskContactInfo('Mon numéro 699277597').text).toBe(
      'Mon numéro [number hidden]'
    );
    expect(maskContactInfo('Text +1 (514) 555-1234').text).toBe(
      'Text [number hidden]'
    );
  });

  it('masks WhatsApp links, bare URLs, and social handles', () => {
    const wa = maskContactInfo('Message me on wa.me/237699277597');
    expect(wa.wasMasked).toBe(true);
    expect(wa.text).toBe('Message me on [link hidden]');

    const url = maskContactInfo('Check https://myshop.com/bag or www.example.cm');
    expect(url.wasMasked).toBe(true);
    expect(url.text).toBe('Check [link hidden] or [link hidden]');

    const handle = maskContactInfo('Contactez-moi sur whatsapp @atelier_nkeng');
    expect(handle.wasMasked).toBe(true);
    expect(handle.text).toBe('Contactez-moi sur [contact hidden]');
  });

  it('masks email addresses', () => {
    const res = maskContactInfo('Send to seller@example.com');
    expect(res.wasMasked).toBe(true);
    expect(res.maskedKinds).toContain('email');
    expect(res.text).toBe('Send to [email hidden]');
  });

  it('does not mask ISO dates or large currency amounts', () => {
    const res = maskContactInfo('Livraison le 2027-01-05 pour 1 500 000 XAF');
    expect(res.wasMasked).toBe(false);
  });
});
