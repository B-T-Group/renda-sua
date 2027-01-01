import { Module, forwardRef } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { AddressesModule } from '../addresses/addresses.module';
import { AgentContractsModule } from '../agent-contracts/agent-contracts.module';
import { AgentsModule } from '../agents/agents.module';
import { BusinessContractsModule } from '../business-contracts/business-contracts.module';
import { BusinessReferralsModule } from '../business-referrals/business-referrals.module';
import { CreditsModule } from '../credits/credits.module';
import { HasuraModule } from '../hasura/hasura.module';
import { LaunchPromoModule } from '../launch-promo/launch-promo.module';
import { MetaConversionsModule } from '../meta-conversions/meta-conversions.module';
import { MobilePaymentPhoneSeedModule } from '../mobile-payment-phones/mobile-payment-phone-seed.module';
import { PaymentProgramsModule } from '../payment-programs/payment-programs.module';
import { RbacModule } from '../rbac/rbac.module';
import { SiteEventsModule } from '../site-events/site-events.module';
import { AuthGuard } from './auth.guard';
import { Auth0Service } from './auth0.service';
import { Auth0ActionsController } from './auth0-actions.controller';
import { PhoneVerificationController } from './phone-verification.controller';
import { PhoneAutoVerificationService } from '../users/phone-auto-verification.service';
import { PhoneRequiredService } from '../users/phone-required.service';
import { LocationsModule } from '../locations/locations.module';
import { PhoneVerificationService } from './phone-verification.service';
import { SocialAuthController } from './social-auth.controller';
import { SocialAuthService } from './social-auth.service';
import { LoginController } from './login.controller';
import { LoginService } from './login.service';
import { PermissionService } from './permission.service';
import { SignupController } from './signup.controller';
import { BusinessOnboardingController } from './business-onboarding.controller';
import { BusinessOnboardingService } from './business-onboarding.service';
import { SignupDraftController } from './signup-draft.controller';
import { SignupDraftService } from './signup-draft.service';
import { SignupService } from './signup.service';
import { SignupAttemptCleanupService } from './signup-attempt-cleanup.service';
import { SessionStoreService } from './session-store.service';
import { AuthAvailabilityLimiterService } from './auth-availability-limiter.service';
import { AuthFlowV2StoreService } from './auth-flow-v2-store.service';
import { LockoutService } from './lockout.service';
import { OtpSendLimiterService } from './otp-send-limiter.service';
import { BusinessProvisioningService } from './provisioning/business-provisioning.service';
import { ReferralProvisioningService } from './provisioning/referral-provisioning.service';
import { UserProvisioningService } from './provisioning/user-provisioning.service';

@Module({
  imports: [
    ConfigModule,
    HasuraModule,
    RbacModule,
    AddressesModule,
    AgentsModule,
    BusinessReferralsModule,
    CreditsModule,
    BusinessContractsModule,
    AgentContractsModule,
    LaunchPromoModule,
    MobilePaymentPhoneSeedModule,
    MetaConversionsModule,
    forwardRef(() => PaymentProgramsModule),
    SiteEventsModule,
    LocationsModule,
  ],
  controllers: [
    SignupController,
    BusinessOnboardingController,
    SignupDraftController,
    LoginController,
    Auth0ActionsController,
    PhoneVerificationController,
    SocialAuthController,
  ],
  providers: [
    AuthGuard,
    Auth0Service,
    LoginService,
    SessionStoreService,
    LockoutService,
    OtpSendLimiterService,
    AuthAvailabilityLimiterService,
    AuthFlowV2StoreService,
    PhoneAutoVerificationService,
    PhoneRequiredService,
    PhoneVerificationService,
    SocialAuthService,
    PermissionService,
    SignupService,
    BusinessOnboardingService,
    SignupDraftService,
    SignupAttemptCleanupService,
    UserProvisioningService,
    BusinessProvisioningService,
    ReferralProvisioningService,
    {
      provide: APP_GUARD,
      useClass: AuthGuard,
    },
  ],
  exports: [
    AuthGuard,
    BusinessOnboardingService,
    SignupDraftService,
    PermissionService,
    Auth0Service,
    SignupService,
    LoginService,
    SessionStoreService,
    LockoutService,
    OtpSendLimiterService,
    AuthAvailabilityLimiterService,
    AuthFlowV2StoreService,
    PhoneAutoVerificationService,
    PhoneRequiredService,
    SocialAuthService,
    RbacModule,
  ],
})
export class AuthModule {}
