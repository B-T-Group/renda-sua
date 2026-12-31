
import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { UserProvisioningService } from './provisioning/user-provisioning.service';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { SignupService } from './signup.service';
import { SocialAuthService } from './social-auth.service';
import { NativeSocialAuthDto, SocialFinishSignupDto } from './dto/social-auth.dto';
import { SignupVerifyOtpDto } from './dto/signup-otp.dto';
import { SignupCompleteDraftDto } from './dto/signup-draft.dto';
import { normalizeSignupLanguage } from './signup-language.util';

describe('signup language preservation', () => {
  const pipe = new ValidationPipe({ transform: true, whitelist: true });
  const transform = (metatype: any, value: any) =>
    pipe.transform(value, { type: 'body', metatype });

  it('normalizes supported languages and ignores unsupported ones', () => {
    expect(normalizeSignupLanguage('en')).toBe('en');
    expect(normalizeSignupLanguage('fr-CA')).toBe('fr');
    expect(normalizeSignupLanguage('de')).toBeUndefined();
    expect(normalizeSignupLanguage(undefined)).toBeUndefined();
  });

  it('keeps the language through DTO whitelisting', async () => {
    const id = '11111111-1111-4111-8111-111111111111';
    await expect(transform(NativeSocialAuthDto, { provider: 'google', preferred_language: 'en' }))
      .resolves.toMatchObject({ preferred_language: 'en' });
    await expect(transform(SignupVerifyOtpDto, { attemptId: id, otp: '0000', preferred_language: 'fr' }))
      .resolves.toMatchObject({ preferred_language: 'fr' });
    const finish = await transform(SocialFinishSignupDto, {
      finishToken: 'finish-token-value', countryCode: 'CA', persona: 'client', acceptedTerms: true,
      preferred_language: 'en',
    });
    expect(finish.preferred_language).toBe('en');
    const draft = await transform(SignupCompleteDraftDto, {
      draftId: 'draft-id-1234567890', flowId: id, first_name: 'Test', last_name: '', accept_terms: true,
      preferred_language: 'fr',
    });
    expect(draft.preferred_language).toBe('fr');
  });

  function provisioning() {
    const executeMutation = jest.fn(async (_query: string, _vars: Record<string, unknown>) => ({
      insert_users_one: { id: 'u1', first_name: 'A', last_name: 'B' },
    }));
    const service = new UserProvisioningService({ executeMutation } as any);
    return { service, executeMutation };
  }

  it.each(['en', 'fr'])('stores %s on a newly provisioned user', async (lang) => {
    const { service, executeMutation } = provisioning();
    await service.createPendingUser({ first_name: 'A', last_name: 'B', personas: ['client'], preferred_language: lang });
    const [query, vars] = executeMutation.mock.calls[0];
    expect(query).toContain('preferred_language: $preferred_language');
    expect(vars.preferred_language).toBe(lang);
  });

  it.each([undefined, 'de'])('keeps the database default when language is %s', async (lang) => {
    const { service, executeMutation } = provisioning();
    await service.createPendingUser({ first_name: 'A', last_name: 'B', personas: ['client'], preferred_language: lang });
    const [query, vars] = executeMutation.mock.calls[0];
    expect(query).not.toContain('preferred_language');
    expect(vars).not.toHaveProperty('preferred_language');
  });

  it('stores the language for legacy profile completion inserts', () => {
    const hasura: any = Object.create(HasuraSystemService.prototype);
    const withLang = hasura.buildMultiPersonaUserInsert({ first_name: 'A', last_name: 'B', personas: ['client'], preferred_language: 'en' });
    expect(withLang.mutation).toContain('preferred_language: $preferred_language');
    expect(withLang.variables.preferred_language).toBe('en');
    const without = hasura.buildMultiPersonaUserInsert({ first_name: 'A', last_name: 'B', personas: ['client'] });
    expect(without.mutation).not.toContain('preferred_language');
  });

  it('prefers the completion language and falls back to the language saved at signup start', () => {
    const signup: any = Object.create(SignupService.prototype);
    const attempt = { email: 'a@example.com', phone_number: null, payload: { preferred_language: 'fr', profile: {} } };
    expect(signup.mergeFinishPayload(attempt, { preferred_language: 'en' }).preferred_language).toBe('en');
    expect(signup.mergeFinishPayload(attempt, {}).preferred_language).toBe('fr');
    expect(signup.mergeFinishPayload({ ...attempt, payload: {} }, {}).preferred_language).toBeUndefined();
  });

  it('loads an existing user on OTP resume without changing their language', async () => {
    const signup: any = Object.create(SignupService.prototype);
    const executeMutation = jest.fn();
    signup.hasuraSystemService = { executeMutation };
    signup.referralProvisioning = {
      resolveSignupReferral: jest.fn().mockResolvedValue(null),
      getBusinessInsertReferralFields: jest.fn().mockReturnValue({}),
      getAgentInsertReferralFields: jest.fn().mockReturnValue({}),
      runPostCommitEffects: jest.fn(),
    };
    const stop = new Error('stop after loading existing user');
    signup.userProvisioning = { createPendingUser: jest.fn() };
    signup.loadProvisionedUserContext = jest.fn().mockRejectedValue(stop);
    await expect(signup.createVerifiedUser({
      payload: { first_name: 'A', last_name: 'B', profile: {}, preferred_language: 'en' },
      personas: ['client'], email: 'a@example.com', phoneNumber: '', channel: 'email', resumeUserId: 'existing',
    })).rejects.toThrow();
    expect(signup.loadProvisionedUserContext).toHaveBeenCalledWith('existing');
    expect(signup.userProvisioning.createPendingUser).not.toHaveBeenCalled();
    expect(executeMutation).not.toHaveBeenCalled();
  });

  it('carries the web social language through the OAuth state', () => {
    const social: any = Object.create(SocialAuthService.prototype);
    social.assertProviderConfigured = jest.fn();
    social.configService = { get: () => ({ domain: 'example.auth0.com', clientId: 'client' }) };
    social.getSocialConfig = () => ({ connection: 'google', callbackUrl: 'https://example.com/cb' });
    social.getStateSecret = () => 'test-secret-test-secret-test-secret';
    social.logger = { warn: jest.fn(), log: jest.fn() };
    const { authorizeUrl } = social.buildWebAuthorizeRedirect({ provider: 'google', preferredLanguage: 'en' });
    const state = new URL(authorizeUrl).searchParams.get('state') || '';
    const decoded = JSON.parse(Buffer.from(state.split('.')[0] || state, 'base64url').toString('utf8'));
    expect(JSON.stringify(decoded)).toContain('"preferredLanguage":"en"');
  });
});
