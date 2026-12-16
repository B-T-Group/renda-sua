import { asksPlatformHeadcount } from './assistant-admin-headcount';

describe('asksPlatformHeadcount', () => {
  it.each([
    'How many merchants do we have',
    'How many agents',
    'how many businesses',
    'Combien de marchands',
    'combien d’agents',
    'How many sellers are on the platform',
  ])('matches %s', (text) => {
    expect(asksPlatformHeadcount(text)).toBe(true);
  });

  it.each([
    'What are agent earnings?',
    'Become a delivery agent',
    'How does shopping work?',
    'How many items in my cart',
  ])('ignores %s', (text) => {
    expect(asksPlatformHeadcount(text)).toBe(false);
  });
});
