import type { FieldPath } from 'react-hook-form';
import type { SignupFormValues, StepContext, WizardStepId } from './types';

export interface WizardStepMeta {
  id: WizardStepId;
  labelKey: string;
  labelDefault: string;
  subtitleKey: string;
  subtitleDefault: string;
  fields: FieldPath<SignupFormValues>[];
  isEnabled: (ctx: StepContext) => boolean;
}

/** Ordered registry — Country is merged into Contact and Review is dropped. */
export const WIZARD_STEP_META: WizardStepMeta[] = [
  {
    id: 'contact',
    labelKey: 'signupPage.steps.yourDetails',
    labelDefault: 'Your details',
    subtitleKey: 'signupPage.contactSubtitle',
    subtitleDefault: '',
    fields: [
      'country',
      'contact.firstName',
      'contact.lastName',
      'contact.email',
      'contact.phone',
    ],
    isEnabled: () => true,
  },
  {
    id: 'personas',
    labelKey: 'signupPage.steps.howStart',
    labelDefault: 'How do you want to start?',
    subtitleKey: 'signupPage.personasSubtitle',
    subtitleDefault: '',
    fields: [
      'personas',
      'business.name',
      'business.referralAgentCode',
      'business.website',
    ],
    isEnabled: (ctx) => !ctx.skipPersonas,
  },
  {
    id: 'agentFocus',
    labelKey: 'signupPage.steps.agentFocus',
    labelDefault: 'Agent focus',
    subtitleKey: 'signupPage.agentFocusSubtitle',
    subtitleDefault: 'Do you want to deliver, recruit businesses, or both?',
    fields: ['agentFocus'],
    isEnabled: (ctx) => ctx.personas.includes('agent'),
  },
  {
    id: 'storeLocation',
    labelKey: 'signupPage.steps.whereStore',
    labelDefault: 'Where is your store?',
    subtitleKey: 'signupPage.storeLocationSubtitle',
    subtitleDefault: '',
    fields: [
      'storeLocation.street',
      'storeLocation.city',
      'storeLocation.region',
      'storeLocation.postalCode',
    ],
    isEnabled: (ctx) => ctx.personas.includes('business'),
  },
  {
    id: 'restaurant',
    labelKey: 'locationSetup.restaurant.title',
    labelDefault: 'Is this location a restaurant?',
    subtitleKey: 'locationSetup.restaurant.subtitle',
    subtitleDefault:
      'Your answer determines your commission and where customers find you.',
    fields: ['isRestaurant'],
    isEnabled: (ctx) => ctx.personas.includes('business') && !ctx.skipRestaurant,
  },
  {
    id: 'commissionModel',
    labelKey: 'locationSetup.commissionModel.title',
    labelDefault: 'How should Rendasua’s commission work?',
    subtitleKey: 'locationSetup.commissionModel.subtitle',
    subtitleDefault: 'Choose how you set prices at this location.',
    fields: ['commissionPricingMode'],
    isEnabled: (ctx) => ctx.personas.includes('business'),
  },
  {
    id: 'workingHours',
    labelKey: 'locationSetup.workingHours.title',
    labelDefault: 'What are your working hours?',
    subtitleKey: 'locationSetup.workingHours.subtitle',
    subtitleDefault:
      'Let customers know when they can visit or order from you.',
    fields: ['workingHoursChoice', 'customOperatingHours'],
    isEnabled: (ctx) => ctx.personas.includes('business'),
  },
];

export function buildSteps(ctx: StepContext): WizardStepMeta[] {
  return WIZARD_STEP_META.filter((step) => step.isEnabled(ctx));
}
