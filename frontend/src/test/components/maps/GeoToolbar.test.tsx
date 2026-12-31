import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { GeoToolbar, type GeoToolbarProps } from '../../../components/maps/GeoToolbar';
import { setLanguage } from '../../../i18n';
import { renderWithProviders } from '../../utils';

const tags = [{ id: 'tag-1', name: 'Camarilla', category: null, mainPosition: null }];

function render(props: Partial<GeoToolbarProps> = {}) {
  const handlers = {
    onEdit: vi.fn(),
    onDone: vi.fn(),
    onTool: vi.fn(),
    onTag: vi.fn(),
    onZoomIn: vi.fn(),
    onZoomOut: vi.fn(),
    onFit: vi.fn(),
  };
  renderWithProviders(
    <GeoToolbar
      narrow={false}
      editable
      editing={false}
      tool="select"
      tags={tags}
      tagId={null}
      zoom={0.31}
      fit="whole"
      names={{ mapSize: 'medium', own: null, onOwn: vi.fn() }}
      {...handlers}
      {...props}
    />,
  );
  return { user: userEvent.setup(), ...handlers };
}

describe('GeoToolbar (ticket #542)', () => {
  it('asks for the zoom, each fit and editing, and marks the fit in view', async () => {
    const { user, onZoomIn, onZoomOut, onFit, onEdit } = render();
    await user.click(screen.getByRole('button', { name: 'Ingrandisci' }));
    await user.click(screen.getByRole('button', { name: 'Rimpicciolisci' }));
    expect(onZoomIn).toHaveBeenCalledOnce();
    expect(onZoomOut).toHaveBeenCalledOnce();
    await user.click(screen.getByRole('button', { name: 'Riempi il riquadro' }));
    await user.click(screen.getByRole('button', { name: 'Mostra tutta la mappa' }));
    expect(onFit.mock.calls).toEqual([['fill'], ['whole']]);
    expect(screen.getByRole('button', { name: 'Mostra tutta la mappa' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Riempi il riquadro' })).toHaveAttribute('aria-pressed', 'false');
    await user.click(screen.getByRole('button', { name: 'Modifica la mappa' }));
    expect(onEdit).toHaveBeenCalledOnce();
    expect(screen.getByTitle('Livello di zoom')).toHaveTextContent('31%');
  });

  it("writes the zoom the language's way", async () => {
    await setLanguage('de');
    render();
    // German puts a no-break space before the sign.
    expect(screen.getByTitle('Zoomstufe')).toHaveTextContent(/^31\s%$/);
  });

  it('offers neither editing to a reader nor a filter in a Room without Tags, in either form', () => {
    render({ editable: false, tags: [] });
    expect(screen.queryByRole('button', { name: 'Modifica la mappa' })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Filtra per Tag' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Schermo intero' })).not.toBeInTheDocument();
  });

  it('shows the tools and "Fine modifiche" while editing', async () => {
    const { user, onTool, onDone } = render({ editing: true });
    await user.click(screen.getByRole('radio', { name: 'Luogo' }));
    expect(onTool).toHaveBeenCalledWith('pin');
    await user.click(screen.getByRole('button', { name: 'Fine modifiche' }));
    expect(onDone).toHaveBeenCalledOnce();
  });

  it('names the map in full screen, and its button says the way out without being a pressed toggle', async () => {
    const onToggle = vi.fn();
    const { user } = render({ narrow: true, tagId: 'tag-1', fullScreen: { on: true, onToggle, name: 'Tokyo di notte' } });
    expect(screen.getByRole('heading', { level: 1, name: 'Tokyo di notte' })).toBeInTheDocument();
    const leave = screen.getByRole('button', { name: 'Esci da schermo intero' });
    expect(leave).not.toHaveAttribute('aria-pressed');
    await user.click(leave);
    expect(onToggle).toHaveBeenCalledOnce();
    // The narrow filter, with a Tag chosen, is in the accent variant.
    expect(screen.getByRole('button', { name: 'Filtra per Tag' })).toHaveAttribute('data-variant', 'light');
  });
});
