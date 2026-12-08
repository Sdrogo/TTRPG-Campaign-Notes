import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '../../utils';
import { CardGrid } from '../../../components/layout/CardGrid';

describe('CardGrid (ticket 84 Decision 5)', () => {
  it('puts the grid in its own size container, so its columns follow the space it has', () => {
    renderWithProviders(
      <CardGrid className="maps-page-grid" data-tour="sections">
        <p>Carta</p>
      </CardGrid>,
    );
    const grid = screen.getByText('Carta').parentElement!;
    expect(grid).toHaveClass('documents-grid', 'maps-page-grid');
    expect(grid).toHaveAttribute('data-tour', 'sections');
    expect(grid.parentElement).toHaveClass('card-grid-scope');
  });

  it('is a plain documents grid without a class of its own', () => {
    renderWithProviders(
      <CardGrid>
        <p>Carta</p>
      </CardGrid>,
    );
    expect(screen.getByText('Carta').parentElement!.className).toBe('documents-grid');
  });
});
