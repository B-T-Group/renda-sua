import TimelineIcon from '@mui/icons-material/Timeline';
import {
  Box,
  Card,
  CardContent,
  Step,
  StepLabel,
  Stepper,
  Typography,
} from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { orderProgressSteps } from '../../../utils/orderPhase';
import { ProgressTrail } from '../../common/ProgressTrail';
import { TrailStepConnector, TrailStepIcon } from '../../common/TrailStepper';

export interface ProgressIndicatorProps {
  status: string;
  fulfillmentMethod?: string | null;
  activeStep: number;
  hide?: boolean;
}

export function resolveProgressStep(
  status: string,
  fulfillmentMethod?: string | null
): number {
  const stepKeys = orderProgressSteps(fulfillmentMethod);
  const statusMap: Record<string, string> = {
    pending: 'pending',
    pending_payment: 'pending',
    confirmed: 'confirmed',
    preparing: 'confirmed',
    ready_for_pickup: 'ready_for_pickup',
    assigned_to_agent: 'assigned_to_agent',
    picked_up: 'assigned_to_agent',
    in_transit: 'assigned_to_agent',
    out_for_delivery: 'out_for_delivery',
    delivered: 'complete',
    complete: 'complete',
  };
  if (['cancelled', 'failed'].includes(status)) {
    return Math.max(stepKeys.length - 1, 0);
  }
  const key = statusMap[status] ?? status;
  const idx = stepKeys.indexOf(key);
  return idx >= 0 ? idx : 0;
}

export const ProgressIndicator: React.FC<ProgressIndicatorProps> = ({
  status,
  fulfillmentMethod,
  activeStep,
  hide = false,
}) => {
  const { t } = useTranslation();
  if (hide || ['cancelled', 'failed'].includes(status)) return null;

  const stepKeys = orderProgressSteps(fulfillmentMethod);
  const isComplete = ['complete', 'delivered'].includes(status);
  const currentKey = stepKeys[Math.min(activeStep, stepKeys.length - 1)] ?? stepKeys[0];

  return (
    <Card sx={{ mb: 3, overflow: 'visible' }}>
      <CardContent sx={{ p: { xs: 2, md: 4 } }}>
        <Box sx={{ display: 'flex', alignItems: 'center', mb: 3 }}>
          <TimelineIcon color="primary" sx={{ mr: 1 }} />
          <Typography variant="h6" fontWeight="bold">
            {t('orders.orderProgress', 'Order Progress')}
          </Typography>
        </Box>
        <Stepper
          alternativeLabel
          activeStep={isComplete ? stepKeys.length : activeStep}
          connector={<TrailStepConnector />}
          sx={{ display: { xs: 'none', md: 'flex' } }}
        >
          {stepKeys.map((stepKey) => (
            <Step key={stepKey}>
              <StepLabel StepIconComponent={TrailStepIcon}>
                {t(`common.orderStatus.${stepKey}`, stepKey)}
              </StepLabel>
            </Step>
          ))}
        </Stepper>
        <Box sx={{ display: { xs: 'block', md: 'none' } }}>
          <Typography variant="body2" color="text.secondary" gutterBottom>
            {t('orders.progressStepOf', 'Step {{current}} of {{total}}: {{status}}', {
              current: Math.min(activeStep + 1, stepKeys.length),
              total: stepKeys.length,
              status: t(`common.orderStatus.${currentKey}`, currentKey),
            })}
          </Typography>
          <ProgressTrail
            steps={stepKeys.length}
            current={activeStep}
            complete={isComplete}
            label={t(`common.orderStatus.${currentKey}`, currentKey)}
          />
        </Box>
      </CardContent>
    </Card>
  );
};

export default ProgressIndicator;
