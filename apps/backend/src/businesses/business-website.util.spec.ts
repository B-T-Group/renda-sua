import { BadRequestException } from '@nestjs/common';
import { normalizeBusinessWebsite } from './business-website.util';

describe('normalizeBusinessWebsite', () => {
  it.each([
    ['myremih.com', 'https://myremih.com/'],
    ['  www.MyRemih.com ', 'https://www.myremih.com/'],
    ['https://www.myremih.com/cdn/shop', 'https://www.myremih.com/cdn/shop'],
    ['http://myremih.com', 'http://myremih.com/'],
    ['myremih.com:8080/shop', 'https://myremih.com:8080/shop'],
    ['HTTPS://myremih.com', 'https://myremih.com/'],
  ])('normalizes %s', (input, expected) => {
    expect(normalizeBusinessWebsite(input)).toBe(expected);
  });

  it.each([null, undefined, '', '   '])('treats %p as no website', (input) => {
    expect(normalizeBusinessWebsite(input)).toBeNull();
  });

  it.each([
    'javascript:alert(1)',
    'JAVASCRIPT:alert(1)',
    'javascript://x.com/%0aalert(1)',
    'data:text/html,hello',
    'ftp://myremih.com',
    'mailto:a@myremih.com',
    'http:myremih.com',
    '//evil.com',
    'localhost',
    'not a url',
    'https://user:pw@myremih.com',
    'myremih',
    42,
  ])('rejects %p', (input) => {
    expect(() => normalizeBusinessWebsite(input)).toThrow(BadRequestException);
  });

  it('rejects values longer than 500 characters', () => {
    expect(() => normalizeBusinessWebsite('https://myremih.com/' + 'a'.repeat(500))).toThrow(
      BadRequestException
    );
  });
});
