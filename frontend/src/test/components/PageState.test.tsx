import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '../utils';
import { FullPageLoader, FullPageMessage, SignInRequired } from '../../components/PageState';

describe('FullPageLoader', () => {
  it('renders a loader', () => {
    const { container } = renderWithProviders(<FullPageLoader />);

    expect(container.querySelector('.mantine-Loader-root')).toBeInTheDocument();
  });
});

describe('FullPageMessage', () => {
  it('shows the message', () => {
    renderWithProviders(<FullPageMessage>Stanza non trovata</FullPageMessage>);

    expect(screen.getByText('Stanza non trovata')).toBeInTheDocument();
  });

  it('renders the action as a link to the given route', () => {
    renderWithProviders(
      <FullPageMessage actionLabel="Torna alle stanze" actionTo="/rooms">
        Documento non trovato
      </FullPageMessage>,
    );

    expect(screen.getByRole('link', { name: 'Torna alle stanze' })).toHaveAttribute(
      'href',
      '/rooms',
    );
  });

  // Ticket #551: a page that is only a message still needs its `h1`.
  it('shows the title as the page heading, above the message', () => {
    renderWithProviders(<FullPageMessage title="Pagina non trovata">Niente qui</FullPageMessage>);

    const heading = screen.getByRole('heading', { level: 1, name: 'Pagina non trovata' });
    expect(heading.compareDocumentPosition(screen.getByText('Niente qui'))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it('has no heading without a title', () => {
    renderWithProviders(<FullPageMessage>Solo un messaggio</FullPageMessage>);

    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });

  it('renders no action when there is nowhere to go', () => {
    renderWithProviders(<FullPageMessage>Solo un messaggio</FullPageMessage>);

    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  // Both halves are needed for a usable button; a label with no destination
  // would render a dead control.
  it('renders no action when only a label was given', () => {
    renderWithProviders(<FullPageMessage actionLabel="Vai">Messaggio</FullPageMessage>);

    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});

describe('SignInRequired', () => {
  it('points at the sign-in page', () => {
    renderWithProviders(<SignInRequired>Accedi per vedere questa stanza</SignInRequired>);

    expect(screen.getByText('Accedi per vedere questa stanza')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Vai al login' })).toHaveAttribute('href', '/login');
  });

  // Ticket 85 Decision 13: the sign-in comes back to the page that asked for it.
  it('passes the page it is shown on as the way back', () => {
    renderWithProviders(<SignInRequired>Accedi</SignInRequired>, { route: '/rooms/r1/documents?tag=t1' });

    expect(screen.getByRole('link', { name: 'Vai al login' })).toHaveAttribute(
      'href',
      '/login?next=%2Frooms%2Fr1%2Fdocuments%3Ftag%3Dt1',
    );
  });
});
