import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../utils';
import { PageErrorBoundary } from '../../components/PageErrorBoundary';

function Broken(): never {
  throw new Error('boom');
}

afterEach(() => {
  vi.restoreAllMocks();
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

  it('draws the page again when the path changes', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let fail = true;
    function Page() {
      if (fail) throw new Error('boom');
      return <p>Le mie Stanze</p>;
    }

    const { rerender } = renderWithProviders(
      <PageErrorBoundary resetKey="/account">
        <Page />
      </PageErrorBoundary>,
    );
    expect(screen.getByRole('button', { name: 'Ricarica' })).toBeInTheDocument();

    fail = false;
    rerender(
      <PageErrorBoundary resetKey="/rooms">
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
