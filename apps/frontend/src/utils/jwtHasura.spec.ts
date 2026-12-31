import {
  businessHasuraRoleHeaders,
  decodeAuth0SubFromToken,
  decodeHasuraAllowedRoles,
  decodeHasuraUserIdFromAccessToken,
  delegateHasuraRoleHeaders,
  tokenAllowsHasuraRole,
} from './jwtHasura';

function token(payload: object): string {
  const segment = btoa(JSON.stringify(payload))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
  return `hdr.${segment}.sig`;
}

describe('jwtHasura', () => {
  it('reads the Auth0 sub and ignores a non-string sub', () => {
    expect(decodeAuth0SubFromToken(token({ sub: 'auth0|abc' }))).toBe('auth0|abc');
    expect(decodeAuth0SubFromToken(token({ sub: 12 }))).toBeUndefined();
  });

  it('reads the Hasura user id from namespaced claims', () => {
    expect(
      decodeHasuraUserIdFromAccessToken(
        token({
          'https://hasura.io/jwt/claims': { 'x-hasura-user-id': 'uuid-1' },
        })
      )
    ).toBe('uuid-1');
    expect(decodeHasuraUserIdFromAccessToken(token({ sub: 'auth0|abc' }))).toBeUndefined();
  });

  it('reads allowed Hasura roles from an array or a JSON string', () => {
    const withArray = token({
      'https://hasura.io/jwt/claims': {
        'x-hasura-allowed-roles': ['client', 'business'],
      },
    });
    const withString = token({
      'https://hasura.io/jwt/claims': {
        'x-hasura-allowed-roles': '["business"]',
      },
    });
    expect(decodeHasuraAllowedRoles(withArray)).toEqual(['client', 'business']);
    expect(tokenAllowsHasuraRole(withString, 'business')).toBe(true);
    expect(tokenAllowsHasuraRole(withArray, 'agent')).toBe(false);
  });

  it('sends the business role header only for an allowed business session', () => {
    const tokenValue = token({
      'https://hasura.io/jwt/claims': {
        'x-hasura-allowed-roles': ['client', 'business'],
      },
    });
    expect(businessHasuraRoleHeaders(tokenValue, 'business')).toEqual({
      'x-hasura-role': 'business',
    });
    expect(businessHasuraRoleHeaders(tokenValue, 'client')).toEqual({});
    expect(businessHasuraRoleHeaders(tokenValue, 'agent')).toEqual({});
    expect(businessHasuraRoleHeaders(null, 'business')).toEqual({});
  });

  it('sends the user role header only for a delegation session whose token allows user', () => {
    const delegateToken = token({
      'https://hasura.io/jwt/claims': {
        'x-hasura-allowed-roles': ['user'],
      },
    });
    expect(delegateHasuraRoleHeaders(delegateToken, true)).toEqual({
      'x-hasura-role': 'user',
    });
    expect(delegateHasuraRoleHeaders(delegateToken, false)).toEqual({});
    expect(delegateHasuraRoleHeaders(null, true)).toEqual({});
    expect(
      delegateHasuraRoleHeaders(
        token({
          'https://hasura.io/jwt/claims': {
            'x-hasura-allowed-roles': ['client', 'business'],
          },
        }),
        true
      )
    ).toEqual({});
  });

  it('returns undefined for a missing or corrupt payload', () => {
    expect(decodeAuth0SubFromToken('not-a-jwt')).toBeUndefined();
    expect(decodeHasuraUserIdFromAccessToken('hdr.')).toBeUndefined();
    expect(decodeAuth0SubFromToken('hdr.@@@.sig')).toBeUndefined();
  });
});
