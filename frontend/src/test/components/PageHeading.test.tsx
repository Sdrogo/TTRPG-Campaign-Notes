import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PageHeading } from '../../components/PageHeading';
import { EmptyState } from '../../components/EmptyState';
import { SectionLoader } from '../../components/PageState';
import { renderWithProviders } from '../utils';

// Spec 57c: the shared heading, empty state and in-page loader.
describe('PageHeading', () => {
  it('shows only the title when nothing else is given', () => {
    const { container } = renderWithProviders(<PageHeading title="Mappe" />);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: 'Mappe' })).toBeInTheDocument();
    expect(container.querySelector('.page-heading-kicker')).toBeNull();
    expect(container.querySelector('.page-heading-actions')).toBeNull();
    expect(container.querySelector('.page-heading-below')).toBeNull();
  });

  // Ticket 490: a second, full-width row inside the heading, above its rule.
  it('puts a full-width row under the title row, inside the heading', () => {
    renderWithProviders(<PageHeading title="Sessione 0" below={<nav aria-label="Tappe">1. Retro</nav>} />);
    const row = screen.getByRole('navigation', { name: 'Tappe' });
    expect(row.parentElement).toHaveClass('page-heading-below');
    expect(row.closest('.page-heading')).toContainElement(screen.getByRole('heading', { level: 1 }));
  });

  // #552: Session 0 on a phone, where the session selector is the visible title.
  it('keeps a hidden title as the one h1, and takes a class of the page', () => {
    const { container } = renderWithProviders(
      <PageHeading title="Sessione 0" titleHidden className="sz-heading" titleAfter={<button>Sessione 1</button>} />,
    );
    const titles = screen.getAllByRole('heading', { level: 1 });
    expect(titles).toHaveLength(1);
    expect(titles[0]).toHaveAccessibleName('Sessione 0');
    expect(titles[0]).toHaveClass('mantine-VisuallyHidden-root');
    expect(titles[0]).not.toHaveClass('page-heading-title');
    expect(container.querySelector('.page-heading')).toHaveClass('sz-heading');
    expect(screen.getByRole('button', { name: 'Sessione 1' }).closest('.page-heading-title-row')).not.toBeNull();
  });

  it('shows the kicker, description, controls and actions', () => {
    renderWithProviders(
      <PageHeading
        kicker="La Cripta"
        title="Documenti"
        titleAfter={<button>Filtri</button>}
        description="Tutti i Documenti"
        actions={<button>Crea</button>}
        data-tour="room"
      />,
    );
    expect(screen.getByText('La Cripta')).toHaveClass('page-heading-kicker');
    expect(screen.getByRole('heading', { level: 1, name: 'Documenti' })).toBeInTheDocument();
    expect(screen.getByText('Tutti i Documenti')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Filtri' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Crea' }).closest('.page-heading-actions')).not.toBeNull();
    expect(document.querySelector('[data-tour="room"]')).toHaveClass('page-heading');
  });
});

describe('EmptyState', () => {
  it('shows its text, icon and optional action', () => {
    const { container, rerender } = renderWithProviders(<EmptyState icon={<svg data-testid="icon" />}>Nessuna mappa</EmptyState>);
    expect(screen.getByText('Nessuna mappa')).toBeInTheDocument();
    expect(screen.getByTestId('icon')).toBeInTheDocument();
    expect(container.querySelector('.empty-state')).not.toBeNull();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();

    rerender(
      <EmptyState icon={<svg />} action={<button>Crea</button>}>
        Nessuna mappa
      </EmptyState>,
    );
    expect(screen.getByRole('button', { name: 'Crea' })).toBeInTheDocument();
  });
});

describe('SectionLoader', () => {
  it('renders a loader', () => {
    const { container } = renderWithProviders(<SectionLoader />);
    expect(container.querySelector('.mantine-Loader-root')).not.toBeNull();
  });
});

// Ticket 84 Decision 6: the kicker becomes the way up, each step a link.
describe('PageHeading breadcrumb', () => {
  it('links each page above, outermost first, in a labelled navigation', () => {
    renderWithProviders(
      <PageHeading
        title="Hoshino Mirai"
        kicker="ignored"
        crumbs={[
          { label: 'Tokyo by Night', to: '/rooms/r1' },
          { label: 'Documenti', to: '/rooms/r1/documents' },
        ]}
      />,
    );
    const nav = screen.getByRole('navigation', { name: 'Percorso' });
    const links = within(nav).getAllByRole('link');
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Tokyo by Night', '/rooms/r1'],
      ['Documenti', '/rooms/r1/documents'],
    ]);
    expect(nav).toHaveTextContent('Tokyo by Night › Documenti');
    expect(screen.queryByText('ignored')).not.toBeInTheDocument();
  });

  it('falls back to the plain kicker with no crumbs', () => {
    renderWithProviders(<PageHeading title="Mappe" kicker="La Cripta" crumbs={[]} />);
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(screen.getByText('La Cripta')).toBeInTheDocument();
  });
});
