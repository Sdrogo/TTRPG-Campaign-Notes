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

  // Ticket #544: a geographic map's heading on a phone.
  it('is an icon button where asked, named by its label, with a dimmed note first in the menu', async () => {
    renderWithProviders(
      <ActionsMenu
        iconOnly
        aria-label="Azioni per la mappa Tokyo di notte"
        note="Su uno schermo così piccolo la mappa è in sola lettura."
        groups={[{ key: 'map', items: [{ key: 'export', label: 'Esporta', icon: <svg /> }] }]}
      />,
    );
    const user = userEvent.setup();
    const button = screen.getByRole('button', { name: 'Azioni per la mappa Tokyo di notte' });
    expect(button).toHaveTextContent('');
    await user.click(button);
    const menu = await screen.findByRole('menu');
    expect(within(menu).getByText('Su uno schermo così piccolo la mappa è in sola lettura.')).toBeInTheDocument();
    // The note is no entry: the menu's only one is the action.
    expect(within(menu).getAllByRole('menuitem')).toHaveLength(1);
    // A line parts the note from the actions.
    expect(menu.querySelectorAll('.mantine-Menu-divider')).toHaveLength(1);
  });

  // #552: Session 0's heading on a phone shows "⋮", not the toolbox.
  it('shows the icon given on its icon button', () => {
    renderWithProviders(
      <ActionsMenu
        iconOnly
        icon={<svg data-icon="dots" />}
        aria-label="Azioni della Sessione 0"
        groups={[{ key: 'danger', items: [{ key: 'delete', label: 'Elimina', icon: <svg /> }] }]}
      />,
    );
    const button = screen.getByRole('button', { name: 'Azioni della Sessione 0' });
    expect(button.querySelectorAll('svg')).toHaveLength(1);
    expect(button.querySelector('[data-icon="dots"]')).not.toBeNull();
  });

  it('is named "Azioni" with no label, and opens for a note alone', async () => {
    renderWithProviders(<ActionsMenu iconOnly note="Solo lettura" groups={[]} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Azioni' }));
    const menu = await screen.findByRole('menu');
    expect(within(menu).getByText('Solo lettura')).toBeInTheDocument();
    expect(menu.querySelectorAll('.mantine-Menu-divider')).toHaveLength(0);
  });

  it('is a small quiet button under a list item when compact', () => {
    renderWithProviders(
      <ActionsMenu compact aria-label="Azioni per il Commento" groups={[{ key: 'c', items: [{ key: 'edit', label: 'Modifica', icon: <svg /> }] }]} />,
    );
    const button = screen.getByRole('button', { name: 'Azioni per il Commento' });
    expect(button).toHaveTextContent('Azioni');
    expect(button).toHaveAttribute('data-variant', 'subtle');
    expect(button).toHaveAttribute('data-size', 'compact-sm');
  });
});
