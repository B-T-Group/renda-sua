import React, { StrictMode } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { __resetBlogAvailabilityCache, useBlogHasArticles } from './useBlog';

function Probe({ id }: { id: string }) {
  const has = useBlogHasArticles();
  return <span data-testid={id}>{has ? 'yes' : 'no'}</span>;
}

const originalFetch = global.fetch;
beforeEach(() => {
  __resetBlogAvailabilityCache();
});
afterEach(() => {
  global.fetch = originalFetch;
});

describe('useBlogHasArticles', () => {
  it('shares one request between concurrent consumers and later mounts', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ data: { articles: [], total: 2 } }),
    });
    global.fetch = fetchMock as any;
    const first = render(
      <StrictMode>
        <Probe id="header" />
        <Probe id="footer" />
      </StrictMode>
    );
    await waitFor(() => expect(screen.getByTestId('header').textContent).toBe('yes'));
    expect(screen.getByTestId('footer').textContent).toBe('yes');
    first.unmount();
    render(<Probe id="later" />);
    expect(screen.getByTestId('later').textContent).toBe('yes');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('allows a later mount to retry after a failure', async () => {
    const fetchMock = jest
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ data: { articles: [], total: 1 } }),
      });
    global.fetch = fetchMock as any;
    const first = render(<Probe id="first" />);
    await new Promise((resolve) => setTimeout(resolve, 0));
    first.unmount();
    render(<Probe id="retry" />);
    await waitFor(() => expect(screen.getByTestId('retry').textContent).toBe('yes'));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
