import { screen } from '@testing-library/react-native';
import { renderWithProviders } from '@/__tests__/test-utils';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { RatingAgentHeader, type RatingAgentHeaderProps } from './RatingAgentHeader';

function renderHeader(props: RatingAgentHeaderProps) {
  return renderWithProviders(
    <ThemeProvider>
      <RatingAgentHeader {...props} />
    </ThemeProvider>
  );
}

describe('RatingAgentHeader', () => {
  it('shows the agent name and profile picture', async () => {
    await renderHeader({
      agent: { firstName: 'Jane', lastName: 'Doe', profilePictureUrl: 'https://cdn.example/jane.jpg' },
    });
    expect(screen.getByText('Jane Doe')).toBeTruthy();
    expect(screen.getByTestId('rating-agent-avatar-image')).toBeTruthy();
  });

  it('falls back to initials without a picture', async () => {
    await renderHeader({ agent: { firstName: 'Jane', lastName: 'Doe', profilePictureUrl: null } });
    expect(screen.getByTestId('rating-agent-avatar-text')).toBeTruthy();
    expect(screen.getByText('JD')).toBeTruthy();
  });

  it('falls back to an icon and generic label for an unknown agent', async () => {
    await renderHeader({ agent: null });
    expect(screen.getByTestId('rating-agent-avatar-icon')).toBeTruthy();
    expect(screen.getByText('Your delivery agent')).toBeTruthy();
  });
});
