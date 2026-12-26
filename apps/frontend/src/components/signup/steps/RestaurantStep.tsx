import React from 'react';
import { useFormContext, useWatch } from 'react-hook-form';
import { RestaurantSetupStep } from '../../business/location-setup';
import { useSignupWizardUi } from '../wizard/SignupWizardUiContext';
import type { SignupFormValues } from '../wizard/types';

export const RestaurantStep: React.FC = () => {
  const {
    control,
    setValue,
    clearErrors,
    formState: { errors },
  } = useFormContext<SignupFormValues>();
  const { countries } = useSignupWizardUi();

  const isRestaurant = useWatch({ control, name: 'isRestaurant' });
  const country = useWatch({ control, name: 'country' });

  const countryConfig = countries.find(
    (c) => c.code.toUpperCase() === (country || '').toUpperCase()
  );

  return (
    <RestaurantSetupStep
      value={typeof isRestaurant === 'boolean' ? isRestaurant : null}
      onChange={(next) => {
        setValue('isRestaurant', next, { shouldDirty: true, shouldValidate: true });
        clearErrors('isRestaurant');
      }}
      countryCode={country || null}
      countryName={countryConfig?.name ?? null}
      error={errors.isRestaurant?.message ? String(errors.isRestaurant.message) : null}
      hideTitle
    />
  );
};

export default RestaurantStep;
