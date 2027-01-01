import { Box, Step, StepLabel, Stepper } from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { TrailStepConnector, TrailStepIcon } from './TrailStepper';

interface CheckoutProgressStepperProps {
  /** Current step: 0 = Cart, 1 = Pickup or delivery, 2 = Review */
  activeStep: 0 | 1 | 2;
}

/**
 * Shared progress stepper for Cart → Checkout → Pay flow, used in CartPage and CheckoutPage.
 * Done steps are blue, the current step is gold, and the speed-line trail leads into it.
 */
const CheckoutProgressStepper: React.FC<CheckoutProgressStepperProps> = ({
  activeStep,
}) => {
  const { t } = useTranslation();
  const steps = [
    t('cart.steps.cart', 'Cart'),
    t('cart.steps.checkout', 'Pickup or delivery'),
    t('cart.steps.pay', 'Review'),
  ];

  return (
    <Box sx={{ mb: 4 }}>
      <Stepper activeStep={activeStep} alternativeLabel connector={<TrailStepConnector />}>
        {steps.map((label, i) => (
          <Step key={label} completed={activeStep > i}>
            <StepLabel StepIconComponent={TrailStepIcon}>{label}</StepLabel>
          </Step>
        ))}
      </Stepper>
    </Box>
  );
};

export default CheckoutProgressStepper;
