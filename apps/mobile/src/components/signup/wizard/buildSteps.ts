import type { StepContext, WizardStepMeta } from './types';

/** Ordered registry — Country is merged into Contact and Review is dropped. */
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
    isEnabled: () => true,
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
];

export function buildSteps(ctx: StepContext): WizardStepMeta[] {
  return WIZARD_STEP_META.filter((step) => step.isEnabled(ctx));
}
