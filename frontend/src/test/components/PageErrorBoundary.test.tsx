import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../utils';
import { PageErrorBoundary } from '../../components/PageErrorBoundary';

function Broken(): never {
  throw new Error('boom');
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('PageErrorBoundary', () => {
  it('shows a message with a reload instead of a blank page when a page throws', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    renderWithProviders(
      <PageErrorBoundary resetKey="/account">
        <Broken />
      </PageErrorBoundary>,
    );

    expect(screen.getByText('Qualcosa è andato storto nel mostrare questa pagina.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ricarica' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Torna alle mie Stanze' })).toHaveAttribute('href', '/rooms');
  });

  it('reloads the browser page from the message', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const reload = vi.fn();
    vi.stubGlobal('location', { ...window.location, reload });

    renderWithProviders(
      <PageErrorBoundary resetKey="a">
        <Broken />
      </PageErrorBoundary>,
    );
    await userEvent.setup().click(screen.getByRole('button', { name: 'Ricarica' }));

    expect(reload).toHaveBeenCalledOnce();
  });

  it('draws the page again on the next navigation, also to the same path', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let fail = true;
    function Page() {
      if (fail) throw new Error('boom');
      return <p>Le mie Stanze</p>;
    }

    const { rerender } = renderWithProviders(
      <PageErrorBoundary resetKey="a">
        <Page />
      </PageErrorBoundary>,
    );
    expect(screen.getByRole('button', { name: 'Ricarica' })).toBeInTheDocument();

    fail = false;
    rerender(
      <PageErrorBoundary resetKey="b">
        <Page />
      </PageErrorBoundary>,
    );
    expect(screen.getByText('Le mie Stanze')).toBeInTheDocument();
  });

  it('passes the page through when nothing throws', () => {
    renderWithProviders(
      <PageErrorBoundary resetKey="/account">
        <p>Account</p>
      </PageErrorBoundary>,
    );

    expect(screen.getByText('Account')).toBeInTheDocument();
  });
});
