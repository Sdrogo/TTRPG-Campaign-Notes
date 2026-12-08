import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ActionsMenu } from '../../components/ActionsMenu';
import { renderWithProviders } from '../utils';

// Ticket 84 Decision 8: one labelled button, a menu grouped under titles.
describe('ActionsMenu', () => {
  it('groups the entries under their titles, with descriptions, danger last, links and the footer', async () => {
    const onExport = vi.fn();
    renderWithProviders(
      <ActionsMenu
        aria-label="Azioni per la Stanza La Cripta"
        footer={{ label: 'Tutti gli strumenti', to: '/rooms/r1/tools', state: { from: '/rooms/r1' } }}
        groups={[
          {
            key: 'io',
            label: 'Importa ed esporta',
            items: [
              { key: 'export', label: 'Esporta', description: 'JSON o PDF', icon: <svg />, onClick: onExport },
              { key: 'import', label: 'Importa', icon: <svg />, hidden: true },
            ],
          },
          { key: 'none', label: 'Vuoto', items: [{ key: 'x', label: 'Nascosto', icon: <svg />, hidden: true }] },
          {
            key: 'room',
            items: [
              { key: 'setup', label: 'Impostazioni', icon: <svg />, to: '/rooms/r1/setup' },
              { key: 'leave', label: 'Esci', icon: <svg />, danger: true, disabled: true, onClick: vi.fn() },
            ],
          },
        ]}
      />,
    );
    const user = userEvent.setup();
    const button = screen.getByRole('button', { name: 'Azioni per la Stanza La Cripta' });
    expect(button).toHaveTextContent('Azioni');

    await user.click(button);

    const menu = screen.getByRole('menu');
    expect(within(menu).getByText('Importa ed esporta')).toBeInTheDocument();
    expect(within(menu).queryByText('Vuoto')).not.toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: /Importa/ })).not.toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Esporta JSON o PDF' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Impostazioni' })).toHaveAttribute('href', '/rooms/r1/setup');
    expect(screen.getByRole('menuitem', { name: 'Esci' })).toBeDisabled();
    expect(screen.getByRole('link', { name: 'Tutti gli strumenti' })).toHaveAttribute('href', '/rooms/r1/tools');

    await user.click(screen.getByRole('menuitem', { name: 'Esporta JSON o PDF' }));
    expect(onExport).toHaveBeenCalledOnce();
  });

  it('shows nothing when no entry is left and there is no footer', () => {
    renderWithProviders(
      <ActionsMenu groups={[{ key: 'a', items: [{ key: 'b', label: 'B', icon: <svg />, hidden: true }] }]} />,
    );
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('keeps a footer alone when every entry is hidden', async () => {
    renderWithProviders(<ActionsMenu groups={[]} footer={{ label: 'Tutti gli strumenti', to: '/t' }} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Azioni' }));
    expect(screen.getByRole('link', { name: 'Tutti gli strumenti' })).toBeInTheDocument();
  });
});
