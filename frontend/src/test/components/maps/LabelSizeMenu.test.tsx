import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { LabelSizeMenu, type LabelSizeMenuProps } from '../../../components/maps/LabelSizeMenu';
import { renderWithProviders } from '../../utils';

async function open(props: Partial<LabelSizeMenuProps> = {}) {
  const onOwn = vi.fn();
  const user = userEvent.setup();
  renderWithProviders(<LabelSizeMenu mapSize="medium" own={null} onOwn={onOwn} {...props} />);
  const button = screen.getByRole('button', { name: 'Dimensione dei nomi' });
  await user.click(button);
  await screen.findByRole('radio', { name: 'Medi' });
  return { user, onOwn, button };
}

describe('LabelSizeMenu (ticket #543)', () => {
  it('offers the three sizes, the map\'s one chosen while the viewer has none (AC9)', async () => {
    const { user, onOwn, button } = await open();
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByRole('radio').map((radio) => (radio as HTMLInputElement).labels![0].textContent)).toEqual(['Piccoli', 'Medi', 'Grandi']);
    expect(screen.getByRole('radio', { name: 'Medi' })).toBeChecked();
    expect(screen.getByText('Vale solo per te. Misura della mappa: Medi.')).toBeInTheDocument();
    // Nothing to go back from, and nothing to give everyone.
    expect(screen.queryByRole('button', { name: 'Torna alla misura della mappa' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /per tutti/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Grandi' }));
    expect(onOwn).toHaveBeenCalledWith('large');
    // The button closes the menu again.
    await user.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'false');
  });

  it("shows a Player their own size and the way back to the map's, never \"per tutti\" (AC10, AC12)", async () => {
    const { user, onOwn } = await open({ own: 'large' });
    expect(screen.getByRole('radio', { name: 'Grandi' })).toBeChecked();
    expect(screen.getByText('Vale solo per te. Misura della mappa: Medi.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /per tutti/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Torna alla misura della mappa' }));
    expect(onOwn).toHaveBeenCalledWith(null);
  });

  it('lets a manager make their size the map\'s, when it differs from it (AC11)', async () => {
    const onForAll = vi.fn();
    const { user } = await open({ own: 'small', onForAll });
    await user.click(screen.getByRole('button', { name: 'Usa Piccoli per tutti' }));
    expect(onForAll).toHaveBeenCalledWith('small');
  });

  it('has no "per tutti" for a manager whose size is the map\'s, or who has none', async () => {
    await open({ own: 'medium', onForAll: vi.fn() });
    expect(screen.queryByRole('button', { name: /per tutti/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Torna alla misura della mappa' })).toBeInTheDocument();
  });

  it('has none for a manager who follows the map either', async () => {
    await open({ onForAll: vi.fn() });
    expect(screen.queryByRole('button', { name: /per tutti/ })).not.toBeInTheDocument();
  });

  it('shows the map\'s size being saved', async () => {
    await open({ own: 'large', onForAll: vi.fn(), saving: true });
    expect(screen.getByRole('button', { name: 'Usa Grandi per tutti' })).toHaveAttribute('data-loading', 'true');
  });
});
