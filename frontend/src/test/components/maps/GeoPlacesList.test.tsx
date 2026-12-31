import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { GeoPlacesList } from '../../../components/maps/GeoPlacesList';
import { toGeoMapDetail, type RawGeoMapDetail } from '../../../lib/geoMaps';
import { geoPlaces, type GeoPlace } from '../../../lib/geoPlaces';
import type { GeoBoard } from '../../../types/geoMap';
import { rawGeoMapDetail } from '../../fixtures';
import { renderWithProviders } from '../../utils';

const map = toGeoMapDetail(rawGeoMapDetail() as unknown as RawGeoMapDetail);
const board: GeoBoard = { areas: map.areas, pins: map.pins, links: map.links };
// The Document of `area-1` with a second area: one row, "2 aree".
const twoAreas: GeoBoard = { ...board, areas: [...board.areas, { ...board.areas[0], id: 'area-3' }] };

function render(
  places: GeoPlace[] = geoPlaces(twoAreas),
  props: { total?: number; selectedKey?: string | null; phone?: boolean } = {},
) {
  const onChoose = vi.fn();
  const onClose = vi.fn();
  const onEscape = vi.fn();
  renderWithProviders(
    <GeoPlacesList
      places={places}
      total={props.total ?? places.length}
      selectedKey={props.selectedKey ?? null}
      phone={props.phone}
      onChoose={onChoose}
      onClose={onClose}
      onEscape={onEscape}
    />,
  );
  return { onChoose, onClose, onEscape, user: userEvent.setup() };
}

const search = () => screen.getByRole('textbox', { name: 'Cerca un luogo' });
const rows = () => within(screen.getByRole('listbox', { name: 'Luoghi' })).queryAllByRole('option');

describe('GeoPlacesList (ticket #544)', () => {
  it('lists each place with its subtitle and kind, a Document with several areas once (AC1)', () => {
    render();
    expect(rows().map((row) => row.textContent)).toEqual([
      'Il boscoSacroArea',
      'IncrocioIl cuore2 aree',
      'Shibuya 109Luogo',
      'Shibuya SkyDocumento',
    ]);
    expect(screen.getByText('4')).toBeInTheDocument();
    // A plain place is a circle, a Document's a diamond with a dot, an area the legend's sample.
    expect(rows()[2].querySelector('[data-sign="place"]')).not.toBeNull();
    expect(rows()[3].querySelector('[data-sign="document"]')).not.toBeNull();
    expect(within(rows()[0]).getByTestId('area-sample')).toBeInTheDocument();
    // Only the place kept from the Players says so.
    expect(within(rows()[2]).getByRole('img', { name: 'Visibile solo ai Master' })).toBeInTheDocument();
    expect(within(rows()[3]).queryByRole('img')).not.toBeInTheDocument();
  });

  it('filters by name as one types, and counts what is left (AC1)', async () => {
    const { user } = render();
    // AC9: the focus is in the search field when the list opens.
    expect(search()).toHaveFocus();
    await user.keyboard('SHIB');
    expect(rows().map((row) => row.textContent)).toEqual(['Shibuya 109Luogo', 'Shibuya SkyDocumento']);
    expect(screen.getByText('2 di 4')).toBeInTheDocument();
    await user.keyboard('x');
    expect(rows()).toHaveLength(0);
    expect(screen.getByRole('status')).toHaveTextContent('Nessun luogo con questo nome.');
    expect(screen.getByText('0 di 4')).toBeInTheDocument();
  });

  it('counts against the whole map while the Tag filter narrows it (AC4)', () => {
    render(geoPlaces(twoAreas, 'tag-1'), { total: 4 });
    expect(rows().map((row) => row.textContent)).toEqual(['IncrocioIl cuore2 aree']);
    expect(screen.getByText('1 di 4')).toBeInTheDocument();
  });

  // QA L3: "no place with this name" is about a search, and was said with nothing typed.
  it('says why it is empty: the search, the Tag filter, or a map with no place', async () => {
    const { user } = render([], { total: 4 });
    expect(screen.getByRole('status')).toHaveTextContent('Nessun luogo con questo Tag.');
    expect(screen.getByText('0 di 4')).toBeInTheDocument();
    // Once something is typed, it is the name that finds nothing.
    await user.keyboard('bosco');
    expect(screen.getByRole('status')).toHaveTextContent('Nessun luogo con questo nome.');
    await user.clear(search());
    await user.keyboard('  ');
    expect(screen.getByRole('status')).toHaveTextContent('Nessun luogo con questo Tag.');
  });

  it('says a map with no place has none yet', () => {
    render([], { total: 0 });
    expect(screen.getByRole('status')).toHaveTextContent('Questa mappa non ha ancora luoghi.');
  });

  it('takes the focus in the search field on opening, with a small close button', () => {
    render();
    expect(search()).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Chiudi' }).style.getPropertyValue('--cb-size')).not.toContain('2.5rem');
  });

  // Product owner, fix round of #544: the on-screen keyboard would cover the list. QA L4: a 40 px close button.
  it('on a phone leaves the search field alone until it is tapped, and has a 40 px close button', async () => {
    const { onChoose, user } = render(undefined, { phone: true });
    expect(search()).not.toHaveFocus();
    expect(document.querySelector('[data-geo-places]')).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Chiudi' }).style.getPropertyValue('--cb-size')).toContain('2.5rem');
    await user.click(search());
    expect(search()).toHaveFocus();
    await user.keyboard('bosco{Enter}');
    expect(onChoose).toHaveBeenCalledWith(expect.objectContaining({ name: 'Il bosco' }));
  });

  it('chooses a row on a click, and marks the selected place', async () => {
    const { onChoose, user } = render(undefined, { selectedKey: 'pin:pin-1' });
    expect(rows().map((row) => row.getAttribute('aria-selected'))).toEqual(['false', 'false', 'false', 'true']);
    await user.click(rows()[1]);
    expect(onChoose).toHaveBeenCalledWith(expect.objectContaining({ key: 'document:doc-1', ref: { kind: 'area', id: 'area-1' } }));
  });

  it('moves through the rows with the arrows from the search field, and chooses with Enter (AC9)', async () => {
    const { onChoose, user } = render();
    const list = screen.getByRole('listbox', { name: 'Luoghi' });
    expect(search()).toHaveAttribute('aria-controls', list.id);
    expect(search()).not.toHaveAttribute('aria-activedescendant');
    await user.keyboard('{ArrowDown}{ArrowDown}');
    // The field keeps the focus and points at the row, which a screen reader then reads.
    expect(search()).toHaveFocus();
    expect(search()).toHaveAttribute('aria-activedescendant', rows()[1].id);
    expect(rows()[1]).toHaveAttribute('data-active', 'true');
    await user.keyboard('{ArrowUp}{ArrowUp}{ArrowUp}');
    expect(search()).toHaveAttribute('aria-activedescendant', rows()[0].id);
    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}');
    expect(search()).toHaveAttribute('aria-activedescendant', rows()[3].id);
    await user.keyboard('{Enter}');
    expect(onChoose).toHaveBeenCalledWith(expect.objectContaining({ key: 'pin:pin-1' }));
  });

  it('goes to the last row with the up arrow from the field, and to the first with Enter alone', async () => {
    const { onChoose, user } = render();
    await user.keyboard('{ArrowUp}');
    expect(search()).toHaveAttribute('aria-activedescendant', rows()[3].id);
    // A search that drops the row the arrows were on leaves none: Enter takes the first.
    await user.keyboard('bosco');
    expect(search()).not.toHaveAttribute('aria-activedescendant');
    await user.keyboard('{Enter}');
    expect(onChoose).toHaveBeenCalledWith(expect.objectContaining({ key: 'area:area-2' }));
  });

  it('does nothing on the arrows or Enter with no result', async () => {
    const { onChoose, user } = render();
    await user.keyboard('drago{ArrowDown}{ArrowUp}{Enter}');
    expect(onChoose).not.toHaveBeenCalled();
    expect(search()).not.toHaveAttribute('aria-activedescendant');
  });

  it('hands Escape and the close button to the board', async () => {
    const { onEscape, onClose, user } = render();
    await user.keyboard('{Escape}');
    expect(onEscape).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Chiudi' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
