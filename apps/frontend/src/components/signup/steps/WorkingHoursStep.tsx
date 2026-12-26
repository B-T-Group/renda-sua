import React from 'react';
import { useFormContext, useWatch } from 'react-hook-form';
import {
  createDefaultCustomHoursValue,
  WorkingHoursSetupStep,
} from '../../business/location-setup';
import type { SignupFormValues } from '../wizard/types';

export const WorkingHoursStep: React.FC = () => {
  const {
    control,
    setValue,
    clearErrors,
    formState: { errors },
  } = useFormContext<SignupFormValues>();

  const choice = useWatch({ control, name: 'workingHoursChoice' }) ?? 'mon_sat';
  const customValue =
    useWatch({ control, name: 'customOperatingHours' }) ??
    createDefaultCustomHoursValue();
  const isRestaurant = useWatch({ control, name: 'isRestaurant' });

  return (
    <WorkingHoursSetupStep
      choice={choice}
      onChoiceChange={(next) => {
        setValue('workingHoursChoice', next, { shouldDirty: true });
        clearErrors('customOperatingHours');
      }}
      customValue={customValue}
      onCustomChange={(next) => {
        setValue('customOperatingHours', next, { shouldDirty: true });
        clearErrors('customOperatingHours');
      }}
      isRestaurant={isRestaurant === true}
      error={
        errors.customOperatingHours?.message
          ? String(errors.customOperatingHours.message)
          : null
      }
      hideTitle
    />
  );
};

export default WorkingHoursStep;
