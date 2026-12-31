import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { PlaceSidePane } from '../../../components/maps/PlaceSidePane';
import { toGeoMapDetail, type RawGeoMapDetail } from '../../../lib/geoMaps';
import type { GeoBoard } from '../../../types/geoMap';
import type { ColorMeanings } from '../../../types/map';
import { rawGeoMapDetail } from '../../fixtures';
import { renderWithProviders } from '../../utils';

const map = toGeoMapDetail(rawGeoMapDetail() as unknown as RawGeoMapDetail);
const board: GeoBoard = { areas: map.areas, pins: map.pins, links: map.links };

function render(place: { kind: 'area' | 'pin'; id: string }, onBoard: GeoBoard = board, meanings?: ColorMeanings) {
  const onPick = vi.fn();
  const onClose = vi.fn();
  renderWithProviders(<PlaceSidePane board={onBoard} place={place} meanings={meanings} onPick={onPick} onClose={onClose} />);
  return { onPick, onClose, user: userEvent.setup() };
}

describe('PlaceSidePane (spec 50)', () => {
  it("shows a pin's name, note and links, and opens a linked place", async () => {
    const { onPick, onClose, user } = render({ kind: 'pin', id: 'pin-2' });
    expect(screen.getByRole('complementary', { name: 'Luogo aperto accanto alla mappa' })).toBeInTheDocument();
    expect(screen.getByText('Shibuya 109')).toBeInTheDocument();
    expect(screen.getByText('Il cilindro argentato.')).toBeInTheDocument();
    expect(screen.getByText('Collegamenti')).toBeInTheDocument();
    // The link comes in from Shibuya Sky (a Document's pin) with no reverse label.
    await user.click(screen.getByRole('button', { name: /Shibuya Sky/ }));
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ documentId: 'doc-2' }), { kind: 'pin', id: 'pin-1' });
    await user.click(screen.getByRole('button', { name: 'Chiudi il pannello' }));
    expect(onClose).toHaveBeenCalled();
  });

  it("shows an area's subtitle, and no \"Nessuna nota\" beside it (ticket #544)", () => {
    render({ kind: 'area', id: 'area-2' }, {
      ...board,
      areas: board.areas.map((area) => (area.id === 'area-2' ? { ...area, note: null } : area)),
    });
    expect(screen.getByText('Il bosco')).toBeInTheDocument();
    expect(screen.getByText('Sacro')).toBeInTheDocument();
    expect(screen.queryByText('Nessuna nota')).not.toBeInTheDocument();
    expect(screen.queryByText('Collegamenti')).not.toBeInTheDocument();
  });

  describe('what the place is, and its links (ticket #544)', () => {
    it("says a pin is a place on the map, with the map's marker in its color", () => {
      render({ kind: 'pin', id: 'pin-2' });
      const line = screen.getByText('Luogo sulla mappa').parentElement!;
      // A plain place is a circle; the diamond is a Document's.
      expect(line.querySelector('[data-sign="place"]')).not.toBeNull();
    });

    it("says an area is an area, with the legend's sample and what its color means", () => {
      render({ kind: 'area', id: 'area-2' }, board, { emerald: 'Terra di nessuno' });
      const line = screen.getByText('Area sulla mappa · Terra di nessuno').parentElement!;
      expect(within(line).getByTestId('area-sample')).toBeInTheDocument();
    });

    it('leaves the meaning out when the legend has none for the color', () => {
      render({ kind: 'area', id: 'area-2' }, board, { blue: 'Sotto la Corte' });
      expect(screen.getByText('Area sulla mappa')).toBeInTheDocument();
    });

    // AC8: each link with its label, read from this place, and the other end's sign.
    it('lists each link with its label and opens the linked place (AC8)', async () => {
      const links = [
        { ...board.links[0], reverseLabel: 'la vista' },
        { ...board.links[0], id: 'link-2', from: { areaId: null, pinId: 'pin-2' }, to: { areaId: 'area-2', pinId: null }, label: 'confina con' },
        { ...board.links[0], id: 'link-3', from: { areaId: 'area-2', pinId: null }, to: { areaId: null, pinId: 'pin-2' }, label: null },
      ];
      const { onPick, user } = render({ kind: 'pin', id: 'pin-2' }, { ...board, links });
      // A heading, so the pane's outline has it.
      expect(screen.getByRole('heading', { level: 3, name: 'Collegamenti' })).toBeInTheDocument();
      const rows = screen.getAllByRole('button').filter((button) => button.textContent !== '');
      expect(rows.map((row) => row.textContent)).toEqual(['Shibuya Skyla vista', 'Il boscoconfina con', 'Il bosco']);
      // None of these is Master-only.
      expect(screen.queryByRole('img', { name: 'Visibile solo ai Master' })).not.toBeInTheDocument();
      expect(rows[0].querySelector('[data-sign="document"]')).not.toBeNull();
      expect(within(rows[1]).getByTestId('area-sample')).toBeInTheDocument();
      // With links and no note there is no "Nessuna nota".
      await user.click(rows[1]);
      expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: 'area-2' }), { kind: 'area', id: 'area-2' });
    });

    // A Master's board holds Master-only places: a link to one carries the mark the list gives it.
    it('marks a link to a Master-only place', () => {
      const pins = board.pins.map((pin) => (pin.id === 'pin-1' ? { ...pin, masterOnly: true } : pin));
      render({ kind: 'pin', id: 'pin-2' }, { ...board, pins });
      const link = screen.getByRole('button', { name: /Shibuya Sky/ });
      expect(within(link).getByRole('img', { name: 'Visibile solo ai Master' })).toBeInTheDocument();
    });

    it('says "Nessuna nota" only when there is no subtitle, no note and no link', () => {
      const bare = {
        ...board,
        links: [],
        pins: board.pins.map((pin) => (pin.id === 'pin-2' ? { ...pin, note: null } : pin)),
      };
      render({ kind: 'pin', id: 'pin-2' }, bare);
      expect(screen.getByText('Nessuna nota')).toBeInTheDocument();
      expect(screen.getByText('Luogo sulla mappa')).toBeInTheDocument();
    });

    it('has no "Nessuna nota" for a place with only links', () => {
      render({ kind: 'pin', id: 'pin-2' }, { ...board, pins: board.pins.map((pin) => ({ ...pin, note: null })) });
      expect(screen.getByText('Collegamenti')).toBeInTheDocument();
      expect(screen.queryByText('Nessuna nota')).not.toBeInTheDocument();
    });
  });

  it('reads the note as Markdown', () => {
    render({ kind: 'pin', id: 'pin-2' }, {
      ...board,
      pins: board.pins.map((pin) => (pin.id === 'pin-2' ? { ...pin, note: 'Un **grande** schermo' } : pin)),
    });
    expect(screen.getByText('grande').tagName).toBe('STRONG');
  });

  it('says when the place is gone, and still closes', async () => {
    const { onClose, user } = render({ kind: 'pin', id: 'pin-9' });
    expect(screen.getByText('Luogo non trovato')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Chiudi il pannello' }));
    expect(onClose).toHaveBeenCalled();
  });
});
