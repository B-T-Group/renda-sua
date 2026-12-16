import { HttpException, HttpStatus } from '@nestjs/common';
import { requireIntId } from './int-id.util';

describe('requireIntId', () => {
  it('returns a trimmed integer id', () => {
    expect(requireIntId(' 42 ', 'id')).toBe(42);
    expect(requireIntId('0')).toBe(0);
  });

  it('throws HTTP 400 for slug-like and non-integer values', () => {
    const invalid = ['', '   ', undefined, 'not-an-id', '12abc', '-1', '1.5'];
    for (const value of invalid) {
      try {
        requireIntId(value, 'id');
        fail(`expected throw for ${String(value)}`);
      } catch (error: any) {
        expect(error).toBeInstanceOf(HttpException);
        expect(error.getStatus()).toBe(HttpStatus.BAD_REQUEST);
        expect(error.message).toBe('id must be an integer');
      }
    }
  });

  it('throws HTTP 400 for values above Hasura Int', () => {
    try {
      requireIntId('2147483648', 'id');
      fail('expected throw');
    } catch (error: any) {
      expect(error).toBeInstanceOf(HttpException);
      expect(error.getStatus()).toBe(HttpStatus.BAD_REQUEST);
    }
  });
});
