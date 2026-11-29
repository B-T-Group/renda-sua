import { render, screen } from '@testing-library/react';
import RatingAgentHeader, { getAgentInitials } from './RatingAgentHeader';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, defaultValue?: string) => defaultValue ?? _key,
  }),
}));

describe('RatingAgentHeader', () => {
  it('shows the agent name and profile picture', () => {
    render(
      <RatingAgentHeader
        agent={{
          firstName: 'Jane',
          lastName: 'Doe',
          profilePictureUrl: 'https://cdn.example/jane.jpg',
        }}
      />
    );

    expect(screen.getByText('Jane Doe')).toBeTruthy();
    const img = screen.getByRole('img', { name: 'Jane Doe' });
    expect(img.getAttribute('src')).toBe('https://cdn.example/jane.jpg');
  });

  it('falls back to initials when there is no picture', () => {
    render(
      <RatingAgentHeader
        agent={{ firstName: 'Jane', lastName: 'Doe', profilePictureUrl: null }}
      />
    );

    expect(screen.getByText('JD')).toBeTruthy();
  });

  it('falls back to a generic label and icon when the agent is unknown', () => {
    render(<RatingAgentHeader agent={null} />);

    expect(screen.getByText('Your delivery agent')).toBeTruthy();
    expect(getAgentInitials(null)).toBe('');
  });
});
