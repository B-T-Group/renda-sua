import React from 'react';
import { useFormContext, useWatch } from 'react-hook-form';
import { CommissionModelSetupStep } from '../../business/location-setup';
import { useSignupWizardUi } from '../wizard/SignupWizardUiContext';
import type { SignupFormValues } from '../wizard/types';

export const CommissionModelStep: React.FC = () => {
  const { control, setValue } = useFormContext<SignupFormValues>();
  const { countries, goToStep } = useSignupWizardUi();

  const mode = useWatch({ control, name: 'commissionPricingMode' });
  const isRestaurant = useWatch({ control, name: 'isRestaurant' });
  const country = useWatch({ control, name: 'country' });

  const countryConfig = countries.find(
    (c) => c.code.toUpperCase() === (country || '').toUpperCase()
  );

  return (
    <CommissionModelSetupStep
      value={mode ?? 'included_in_price'}
      onChange={(next) =>
        setValue('commissionPricingMode', next, { shouldDirty: true })
      }
      isRestaurant={isRestaurant === true}
      countryCode={country || null}
      countryName={countryConfig?.name ?? null}
      currencyCode={countryConfig?.currencyCode ?? null}
      onChangeRestaurant={goToStep ? () => goToStep('restaurant') : undefined}
      hideTitle
    />
  );
};

export default CommissionModelStep;
