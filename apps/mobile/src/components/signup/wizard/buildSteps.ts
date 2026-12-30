import type { StepContext, WizardStepMeta } from './types';

/** Ordered registry — Country is merged into Contact; business adds Restaurant, Commission model, and Working hours. */
export const WIZARD_STEP_META: WizardStepMeta[] = [
  {
    id: 'contact',
    labelKey: 'auth.signupFlow.stepYourDetails',
    labelDefault: 'Your details',
    subtitleKey: 'auth.signupFlow.subContact',
    subtitleDefault: '',
    isEnabled: () => true,
  },
  {
    id: 'personas',
    labelKey: 'auth.signupFlow.stepHowStart',
    labelDefault: 'How do you want to start?',
    subtitleKey: 'auth.signupFlow.subPersonas',
    subtitleDefault: '',
    isEnabled: (ctx) => !ctx.skipPersonas,
  },
  {
    id: 'agentFocus',
    labelKey: 'auth.signupFlow.stepAgentFocus',
    labelDefault: 'Agent focus',
    subtitleKey: 'auth.signupFlow.subAgentFocus',
    subtitleDefault: 'Do you want to deliver, recruit businesses, or both?',
    isEnabled: (ctx) => ctx.personas.includes('agent'),
  },
  {
    id: 'storeLocation',
    labelKey: 'auth.signupFlow.stepWhereStore',
    labelDefault: 'Where is your store?',
    subtitleKey: 'auth.signupFlow.subStoreLocation',
    subtitleDefault: '',
    isEnabled: (ctx) => ctx.personas.includes('business'),
  },
  {
    id: 'restaurant',
    labelKey: 'locationSetup.restaurant.title',
    labelDefault: 'Is this location a restaurant?',
    subtitleKey: 'locationSetup.restaurant.subtitle',
    subtitleDefault:
      'Your answer determines your commission and where customers find you.',
    isEnabled: (ctx) => ctx.personas.includes('business') && !ctx.skipRestaurant,
  },
  {
    id: 'commissionModel',
    labelKey: 'locationSetup.commission.title',
    labelDefault: 'How should Rendasua’s commission work?',
    subtitleKey: 'locationSetup.commission.subtitle',
    subtitleDefault: 'Choose how you set prices at this location.',
    isEnabled: (ctx) => ctx.personas.includes('business'),
  },
  {
    id: 'workingHours',
    labelKey: 'locationSetup.hours.title',
    labelDefault: 'What are your working hours?',
    subtitleKey: 'locationSetup.hours.subtitle',
    subtitleDefault: 'Let customers know when they can visit or order from you.',
    isEnabled: (ctx) => ctx.personas.includes('business'),
  },
];

export function buildSteps(ctx: StepContext): WizardStepMeta[] {
  return WIZARD_STEP_META.filter((step) => step.isEnabled(ctx));
}
