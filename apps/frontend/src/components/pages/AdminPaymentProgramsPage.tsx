import { Box, Stack } from '@mui/material';
import React from 'react';
import { useParams } from 'react-router-dom';
import { AssignmentProgressSection } from './admin-payment-programs/AssignmentProgressSection';
import { ProgramHub } from './admin-payment-programs/ProgramHub';
import { ProgramNav } from './admin-payment-programs/ProgramNav';
import {
  AdvanceSection,
  AssignmentSection,
  CampaignSection,
  CreditSection,
  PartnerSection,
  ReferralBonusSection,
  ScheduleSection,
} from './admin-payment-programs/ProgramSections';

const SECTIONS = [
  'schedules',
  'advances',
  'credits',
  'assignments',
  'progress',
  'partners',
  'campaigns',
  'referral-bonuses',
] as const;

export default function AdminPaymentProgramsPage() {
  const section = useSection();
  return (
    <Stack spacing={2} sx={{ width: '100%' }}>
      <ProgramNav section={section} />
      <Box sx={{ width: '100%', minWidth: 0 }}>
        {section === 'hub' && <ProgramHub />}
        {section === 'schedules' && <ScheduleSection />}
        {section === 'advances' && <AdvanceSection />}
        {section === 'credits' && <CreditSection />}
        {section === 'assignments' && <AssignmentSection />}
        {section === 'progress' && <AssignmentProgressSection />}
        {section === 'partners' && <PartnerSection />}
        {section === 'campaigns' && <CampaignSection />}
        {section === 'referral-bonuses' && <ReferralBonusSection />}
      </Box>
    </Stack>
  );
}

function useSection(): (typeof SECTIONS)[number] | 'hub' {
  const params = useParams();
  const value = params.section;
  return SECTIONS.includes(value as (typeof SECTIONS)[number])
    ? (value as (typeof SECTIONS)[number])
    : 'hub';
}
