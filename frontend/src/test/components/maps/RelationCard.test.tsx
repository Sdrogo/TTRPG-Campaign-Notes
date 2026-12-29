import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { RelationCard, type RelationCardProps } from '../../../components/maps/RelationCard';
import { DOUBLE_CLICK_TIME, recordPress } from '../../../hooks/usePressableSoon';
import { CARD_GAP, CARD_MARGIN } from '../../../lib/relationCard';
import type { MapArrow } from '../../../types/map';
import { renderWithProviders } from '../../utils';

const arrow: MapArrow = {
  id: 'arrow-1',
  from: { cardId: 'a', groupId: null },
  to: { cardId: 'b', groupId: null },
  direction: 'forward',
  label: 'ricatta',
  reverseLabel: null,
  labelPosition: 0.4,
  reverseLabelPosition: null,
  labelOffset: 10,
  reverseLabelOffset: null,
  labelPast: null,
  reverseLabelPast: null,
  bend: null,
  lineStyle: 'solid',
  head: 'filled',
  reverseHead: 'filled',
  fromSide: null,
  toSide: null,
  labelOrientation: 'horizontal',
  color: 'red',
  masterOnly: false,
};

const place = { board: { width: 1000, height: 700 }, middle: { x: 500, y: 200 }, points: [{ x: 500, y: 200 }] };

/** The card over an arrow that takes its changes, as the board does. */
function renderCard(overrides: Partial<RelationCardProps> = {}, start: MapArrow = arrow) {
  const patches: Partial<MapArrow>[] = [];
  const handlers = {
    onLabelEditChange: vi.fn(),
    onResetBend: vi.fn(),
    onDelete: vi.fn(),
    onClose: vi.fn(),
    locate: vi.fn(() => place),
  };
  function Harness() {
    const [value, setValue] = useState(start);
    return (
      <RelationCard
        arrow={value}
        fromName="Contessa Vareth"
        toName="Padre Anselmo"
        isMaster
        bent={false}
        labelEdit={null}
        onChange={(patch) => {
          patches.push(patch);
          setValue((current) => ({ ...current, ...patch }));
        }}
        {...handlers}
        {...overrides}
      />
    );
  }
  renderWithProviders(<Harness />);
  const card = screen.getByRole('dialog', { name: 'Relazione' });
  const user = userEvent.setup();
  return { patches, last: () => patches[patches.length - 1], card, user, ...handlers };
}

const group = (name: string) => screen.getByRole('group', { name });
const pressed = (name: string) =>
  within(group(name))
    .getAllByRole('button')
    .filter((button) => button.getAttribute('aria-pressed') === 'true')
    .map((button) => button.getAttribute('aria-label'));

describe('RelationCard (ticket #499)', () => {
  it('holds every choice in view for a one-way relation, with no Save (AC1)', () => {
    const { card } = renderCard();
    expect(within(card).getByText('Contessa Vareth → Padre Anselmo')).toBeInTheDocument();
    expect(within(card).getByRole('radiogroup', { name: 'Direzione' })).toBeInTheDocument();
    expect(within(card).getByRole('textbox', { name: 'Etichetta' })).toHaveValue('ricatta');
    expect(within(card).getByRole('radio', { name: 'Rosso' })).toBeChecked();
    expect(pressed('Tratto')).toEqual(['Continuo']);
    expect(pressed('Punta')).toEqual(['Freccia piena']);
    expect(within(card).getByRole('switch', { name: 'Visibile solo ai Master' })).not.toBeChecked();
    expect(within(card).getByRole('button', { name: 'Elimina la relazione' })).toBeInTheDocument();
    expect(within(card).queryByRole('button', { name: 'Salva' })).not.toBeInTheDocument();
    // Not a modal: the board behind stays usable.
    expect(card).not.toHaveAttribute('aria-modal');
  });

  it('changes the line style and the arrowhead at once (AC2, AC7, AC8)', async () => {
    const { last, user } = renderCard();
    await user.click(within(group('Tratto')).getByRole('button', { name: 'Tratteggiato' }));
    expect(last()).toEqual({ lineStyle: 'dashed' });
    expect(pressed('Tratto')).toEqual(['Tratteggiato']);
    await user.click(within(group('Tratto')).getByRole('button', { name: 'Punteggiato' }));
    expect(last()).toEqual({ lineStyle: 'dotted' });
    await user.click(within(group('Punta')).getByRole('button', { name: 'Pallino' }));
    expect(last()).toEqual({ head: 'dot' });
    await user.click(within(group('Punta')).getByRole('button', { name: 'Freccia aperta' }));
    expect(last()).toEqual({ head: 'open' });
    expect(pressed('Punta')).toEqual(['Freccia aperta']);
  });

  it('offers both labels and both arrowheads of a two-way relation, named after the card each points at (AC5, AC8)', async () => {
    const { last, card, user } = renderCard();
    await user.click(screen.getByText('In entrambi'));
    expect(last()).toEqual({ direction: 'both' });
    expect(within(card).getByText('Contessa Vareth ↔ Padre Anselmo')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Etichetta verso Padre Anselmo' })).toHaveValue('ricatta');
    await user.type(screen.getByRole('textbox', { name: 'Etichetta verso Contessa Vareth' }), 'teme');
    expect(last()).toEqual({ reverseLabel: 'teme' });
    expect(screen.queryByRole('group', { name: 'Punta' })).not.toBeInTheDocument();
    await user.click(within(group('Punta verso Contessa Vareth')).getByRole('button', { name: 'Pallino' }));
    expect(last()).toEqual({ reverseHead: 'dot' });
    await user.click(within(group('Punta verso Padre Anselmo')).getByRole('button', { name: 'Freccia aperta' }));
    expect(last()).toEqual({ head: 'open' });
    expect(pressed('Punta verso Contessa Vareth')).toEqual(['Pallino']);
  });

  it('signs both label fields of a two-way relation as the labels on the map (ticket #529, AC8, AC9)', async () => {
    const { card, user } = renderCard({ signs: { label: 20, reverse: -160 } });
    const turns = () =>
      [...card.querySelectorAll<HTMLElement>('[data-label-sign]')].map((sign) => [
        sign.closest('label')!.textContent,
        sign.querySelector('svg')!.style.transform,
      ]);
    expect(turns()).toEqual([]);
    await user.click(screen.getByText('In entrambi'));
    const [towardsTo, towardsFrom] = [
      ['Etichetta verso Padre Anselmo', 'rotate(20deg)'],
      ['Etichetta verso Contessa Vareth', 'rotate(-160deg)'],
    ];
    expect(turns()).toEqual([towardsTo, towardsFrom]);
    await user.click(screen.getByRole('button', { name: 'Riduci' }));
    expect(turns()).toEqual([towardsTo]);
    await user.click(screen.getByRole('button', { name: 'Mostra tutte le opzioni' }));
    await user.click(screen.getByText('Solo linea'));
    expect(turns()).toEqual([]);
  });

  it('offers no arrowhead on a line, and a relation no longer two-way gives up its second label (AC8)', async () => {
    const { last, card, user } = renderCard({}, { ...arrow, direction: 'both', reverseLabel: 'teme' });
    await user.click(screen.getByText('Solo linea'));
    expect(last()).toEqual({
      direction: 'none',
      reverseLabel: null,
      reverseLabelPosition: null,
      reverseLabelOffset: null,
      reverseLabelPast: null,
    });
    expect(within(card).getByText('Contessa Vareth — Padre Anselmo')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: /^Punta/ })).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Etichetta' })).toBeInTheDocument();
    expect(group('Tratto')).toBeInTheDocument();
  });

  it('keeps what is typed in a label while the board gets it trimmed, and removes an emptied label', async () => {
    const { last, user } = renderCard();
    const field = screen.getByRole('textbox', { name: 'Etichetta' });
    // Ticket #500 AC8.
    expect(field).toHaveAttribute('maxlength', '120');
    await user.type(field, ' e ');
    expect(field).toHaveValue('ricatta e ');
    expect(last()).toEqual({ label: 'ricatta e' });
    await user.clear(field);
    expect(last()).toEqual({ label: null, labelPosition: null, labelOffset: null, labelPast: null });
  });

  it('follows a label typed on the map: the matching field shows it with the accent border', async () => {
    const { patches, onLabelEditChange, user } = renderCard({ labelEdit: { which: 'label', text: 'ricat' } });
    const field = screen.getByRole('textbox', { name: 'Etichetta' });
    expect(field).toHaveValue('ricat');
    expect(field.style.borderColor).toBe('var(--accent-primary)');
    await user.type(field, 't');
    expect(onLabelEditChange).toHaveBeenCalledWith('ricatt');
    expect(patches).toEqual([]);
  });

  it('shows six colors, then all seventeen, and what the chosen one means in the legend', async () => {
    const { last, user } = renderCard({ meanings: { red: 'Avversario' } });
    expect(within(screen.getByRole('radiogroup', { name: 'Colore' })).getAllByRole('radio')).toHaveLength(6);
    expect(screen.getByText('In questa mappa: Avversario')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Rosso' })).toHaveAttribute('title', 'Rosso: Avversario');
    await user.click(screen.getByRole('button', { name: 'Altri' }));
    const all = within(screen.getByRole('radiogroup', { name: 'Colore' })).getAllByRole('radio');
    expect(all).toHaveLength(17);
    await user.click(screen.getByRole('radio', { name: 'Smeraldo' }));
    expect(last()).toEqual({ color: 'emerald' });
    expect(screen.getByText('Questo colore non ha ancora un significato nella legenda.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Meno' }));
    expect(within(screen.getByRole('radiogroup', { name: 'Colore' })).getAllByRole('radio')).toHaveLength(6);
  });

  it('opens with every color when the relation has one of the folded ones, and says nothing of meanings without a legend', () => {
    renderCard({}, { ...arrow, color: 'emerald' });
    expect(within(screen.getByRole('radiogroup', { name: 'Colore' })).getAllByRole('radio')).toHaveLength(17);
    expect(screen.queryByText(/In questa mappa/)).not.toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Rosso' })).not.toHaveAttribute('title');
  });

  it('lets only the Master mark a relation Master only', async () => {
    const { last, user } = renderCard();
    await user.click(screen.getByRole('switch', { name: 'Visibile solo ai Master' }));
    expect(last()).toEqual({ masterOnly: true });
  });

  it('hides the Master-only switch from a Player', () => {
    renderCard({ isMaster: false });
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
  });

  it('goes back to the automatic curve only when the relation has its own, deletes and closes (AC6, AC14)', async () => {
    const { onResetBend, onDelete, onClose, user } = renderCard();
    // Nothing to undo: the "Reimposta" menu itself is off (ticket #500).
    expect(screen.getByRole('button', { name: 'Reimposta' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Reimposta arco' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Elimina la relazione' }));
    expect(onDelete).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Chiudi' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onResetBend).not.toHaveBeenCalled();
  });

  it('resets the curve of a bent relation', async () => {
    const { onResetBend, user } = renderCard({ bent: true });
    await user.click(screen.getByRole('button', { name: 'Reimposta' }));
    // Its ends are automatic: only the curve can be reset.
    expect(await screen.findByRole('menuitem', { name: 'Estremità automatiche' })).toBeDisabled();
    await user.click(screen.getByRole('menuitem', { name: 'Reimposta arco' }));
    expect(onResetBend).toHaveBeenCalledTimes(1);
  });

  it('gives both ends back to the map from the "Reimposta" menu (ticket #500 AC3)', async () => {
    const { patches, user } = renderCard({}, { ...arrow, fromSide: 'top', toSide: null });
    await user.click(screen.getByRole('button', { name: 'Reimposta' }));
    // The curve is the automatic one: only the ends can be reset.
    expect(await screen.findByRole('menuitem', { name: 'Reimposta arco' })).toBeDisabled();
    await user.click(screen.getByRole('menuitem', { name: 'Estremità automatiche' }));
    expect(patches).toEqual([{ fromSide: null, toSide: null }]);
    // Both automatic again, and no bend: nothing left to undo.
    expect(screen.getByRole('button', { name: 'Reimposta' })).toBeDisabled();
  });

  it('offers both resets on a bent relation with a fixed end', async () => {
    const { user } = renderCard({ bent: true }, { ...arrow, toSide: 'left' });
    await user.click(screen.getByRole('button', { name: 'Reimposta' }));
    expect(await screen.findByRole('menuitem', { name: 'Reimposta arco' })).toBeEnabled();
    expect(screen.getByRole('menuitem', { name: 'Estremità automatiche' })).toBeEnabled();
  });

  it('turns the labels horizontal or along the relation, beside the first label field only (ticket #500 AC9)', async () => {
    const { patches, user } = renderCard({}, { ...arrow, direction: 'both', reverseLabel: 'teme' });
    const horizontal = () => screen.getByRole('button', { name: 'Etichette orizzontali' });
    const alongRelation = () => screen.getByRole('button', { name: 'Etichette lungo la relazione' });
    // One control for both labels.
    expect(screen.getAllByRole('button', { name: /^Etichette / })).toHaveLength(2);
    expect(horizontal()).toHaveAttribute('aria-pressed', 'true');
    expect(alongRelation()).toHaveAttribute('aria-pressed', 'false');
    // On the row of the first field, 30 px high with a mouse.
    const row = screen.getByRole('textbox', { name: 'Etichetta verso Padre Anselmo' }).closest('.mantine-Group-root')!;
    expect(row).toContainElement(horizontal());
    expect(row).not.toContainElement(screen.getByRole('textbox', { name: 'Etichetta verso Contessa Vareth' }));
    expect([alongRelation().style.width, alongRelation().style.height]).toEqual(['30px', '30px']);
    await user.click(alongRelation());
    expect(patches).toEqual([{ labelOrientation: 'along' }]);
    expect(alongRelation()).toHaveAttribute('aria-pressed', 'true');
    expect(horizontal()).toHaveAttribute('aria-pressed', 'false');
    await user.click(horizontal());
    expect(patches[1]).toEqual({ labelOrientation: 'horizontal' });
    // The tooltip says what the icon means.
    await user.hover(alongRelation());
    expect(await screen.findByRole('tooltip', { name: 'Etichette lungo la relazione' })).toBeInTheDocument();
  });

  // QA re-check finding 5 (from ticket #499): the field was focused with
  // `autoFocus`, in the render before the card is placed, while it is still
  // `visibility: hidden`, and a browser gives no focus to what it does not
  // show (jsdom does): typing after drawing a relation went nowhere.
  it('puts the cursor in the label of a relation just drawn, once the card is seen', async () => {
    const hiddenAtFocus: boolean[] = [];
    const focus = vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(function (this: HTMLElement) {
      hiddenAtFocus.push(this.closest<HTMLElement>('[role="dialog"]')!.style.visibility === 'hidden');
    });
    try {
      renderCard({ focusLabel: true }, { ...arrow, label: null });
      expect(focus.mock.contexts).toEqual([screen.getByRole('textbox', { name: 'Etichetta' })]);
      expect(hiddenAtFocus).toEqual([false]);
    } finally {
      focus.mockRestore();
    }
  });

  it('takes what is typed right after a relation is drawn', async () => {
    const { last, user } = renderCard({ focusLabel: true }, { ...arrow, label: null });
    expect(screen.getByRole('textbox', { name: 'Etichetta' })).toHaveFocus();
    await user.keyboard('teme');
    expect(last()).toEqual({ label: 'teme' });
  });

  it('leaves the cursor where it is for a relation that was only selected', () => {
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    try {
      renderCard();
      expect(focus).not.toHaveBeenCalled();
    } finally {
      focus.mockRestore();
    }
  });

  it('opens beside the relation and is dragged by its header, never out of the board', () => {
    const { card, locate } = renderCard();
    // jsdom measures the card as 0 by 0: its corner is under the middle of the relation.
    expect(locate).toHaveBeenCalledTimes(1);
    expect([card.style.left, card.style.top]).toEqual(['500px', `${200 + CARD_GAP}px`]);
    expect(card.style.visibility).toBe('');

    const header = screen.getByTestId('relation-card-header');
    // A move with no press, and a press on the close button, drag nothing.
    fireEvent.pointerMove(header, { pointerId: 1, clientX: 900, clientY: 900 });
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Chiudi' }), { button: 0, pointerId: 1, clientX: 510, clientY: 240 });
    fireEvent.pointerMove(header, { pointerId: 1, clientX: 900, clientY: 900 });
    fireEvent.pointerDown(header, { button: 2, pointerId: 1, clientX: 510, clientY: 240 });
    fireEvent.pointerMove(header, { pointerId: 1, clientX: 900, clientY: 900 });
    expect([card.style.left, card.style.top]).toEqual(['500px', `${200 + CARD_GAP}px`]);

    fireEvent.pointerDown(header, { button: 0, pointerId: 1, clientX: 510, clientY: 240 });
    fireEvent.pointerMove(header, { pointerId: 1, clientX: 310, clientY: 340 });
    expect([card.style.left, card.style.top]).toEqual(['300px', `${300 + CARD_GAP}px`]);
    fireEvent.pointerMove(header, { pointerId: 1, clientX: -400, clientY: 5000 });
    expect([card.style.left, card.style.top]).toEqual([`${CARD_MARGIN}px`, `${700 - CARD_MARGIN}px`]);
    fireEvent.pointerUp(header, { pointerId: 1 });
    fireEvent.pointerMove(header, { pointerId: 1, clientX: 600, clientY: 300 });
    fireEvent.pointerDown(header, { button: 0, pointerId: 1, clientX: 10, clientY: 695 });
    fireEvent.pointerCancel(header, { pointerId: 1 });
    fireEvent.pointerMove(header, { pointerId: 1, clientX: 600, clientY: 300 });
    expect([card.style.left, card.style.top]).toEqual([`${CARD_MARGIN}px`, `${700 - CARD_MARGIN}px`]);
    expect(locate).toHaveBeenCalledTimes(1);
  });

  // Ticket #500, QA finding B. The click that selects a relation opens the
  // card, at times under the pointer: the second click of a double click on a
  // label landed on a control of the card (an arrowhead changed) instead of
  // editing the label. That the press really goes through to the label is
  // seen in the browser; this proves the card lets it through, and for how long.
  it('takes no press for the time of a double click when it opens under the pointer, then takes them all', () => {
    vi.useFakeTimers();
    // The card on screen once placed: 292 by 300 at its corner.
    const box = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const left = parseFloat(this.style.left) || 0;
      const top = parseFloat(this.style.top) || 0;
      return { left, top, width: 292, height: 300, right: left + 292, bottom: top + 300 } as DOMRect;
    });
    try {
      // The board was just pressed where the card opens (500, 234).
      recordPress({ clientX: 600, clientY: 300, pointerType: 'mouse' });
      const { card } = renderCard();
      expect(DOUBLE_CLICK_TIME).toBe(500);
      expect(card.style.pointerEvents).toBe('none');
      act(() => void vi.advanceTimersByTime(499));
      expect(card.style.pointerEvents).toBe('none');
      act(() => void vi.advanceTimersByTime(1));
      expect(card.style.pointerEvents).toBe('');
    } finally {
      box.mockRestore();
      vi.useRealTimers();
    }
  });

  // QA re-check finding 3: only what opens under the pointer waits.
  it('takes every press at once when it opens away from the pointer', () => {
    const box = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const left = parseFloat(this.style.left) || 0;
      const top = parseFloat(this.style.top) || 0;
      return { left, top, width: 292, height: 300, right: left + 292, bottom: top + 300 } as DOMRect;
    });
    try {
      // Pressed on the relation's middle; the card opens 34 px under it. Measured
      // before it is placed (at 0, 0), the card would be taken as under a press there.
      recordPress({ clientX: 500, clientY: 200, pointerType: 'mouse' });
      expect(renderCard().card.style.pointerEvents).toBe('');
      cleanup();
      recordPress({ clientX: 100, clientY: 100, pointerType: 'mouse' });
      expect(renderCard({}, { ...arrow, id: 'arrow-2' }).card.style.pointerEvents).toBe('');
    } finally {
      box.mockRestore();
    }
  });

  // QA re-check finding 1: the card was measured and placed 292 px wide, then
  // widened to its touch width (and by its scrollbar) toward the relation.
  describe('is placed as wide as it will be seen', () => {
    /** The card's width when the board is asked where the relation is, which is when it is placed. */
    const widthWhenPlaced = () => {
      const widths: string[] = [];
      const locate = vi.fn(() => {
        // Not seen yet, so not found by its role.
        widths.push(document.querySelector<HTMLElement>('[role="dialog"]')!.style.width);
        return place;
      });
      renderCard({ locate });
      expect(locate).toHaveBeenCalledTimes(1);
      return widths[0];
    };

    it('its touch width from the first measure', () => {
      const original = window.matchMedia;
      window.matchMedia = ((query: string) => ({
        ...original(query),
        matches: query === '(pointer: coarse)',
      })) as typeof original;
      try {
        expect(widthWhenPlaced()).toContain('20.25rem');
      } finally {
        window.matchMedia = original;
      }
    });

    it('with its scrollbar, when it opens taller than the board', () => {
      const width = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(() => 292);
      const inner = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => 290 - 15);
      try {
        expect(widthWhenPlaced()).toContain(`${(292 + 15) / 16}rem`);
      } finally {
        width.mockRestore();
        inner.mockRestore();
      }
    });
  });

  it('opens clear of the controls the board says the relation shows', () => {
    // A label sits right under the middle of the relation: the card opens under the label.
    const controls = [{ x: 460, y: 220, width: 80, height: 24 }];
    const { card } = renderCard({ locate: vi.fn(() => ({ ...place, controls })) });
    expect([card.style.left, card.style.top]).toEqual(['500px', `${244 + CARD_GAP}px`]);
  });

  it('moves back inside the board when it grows past its edge', async () => {
    const size = { width: 292, height: 300 };
    const width = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(() => size.width);
    const height = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => size.height);
    // No scrollbar: the inside is the card less its two 1 px borders.
    const inner = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => size.width - 2);
    try {
      const { card, user } = renderCard({
        locate: () => ({ ...place, middle: { x: 500, y: 350 }, points: [{ x: 500, y: 350 }] }),
      });
      expect([card.style.left, card.style.top]).toEqual(['354px', `${350 + CARD_GAP}px`]);
      // More colors make it taller than the room left under it.
      size.height = 400;
      await user.click(screen.getByRole('button', { name: 'Altri' }));
      expect([card.style.left, card.style.top]).toEqual(['354px', `${700 - 400 - CARD_MARGIN}px`]);
      size.width = 900;
      await user.click(screen.getByRole('button', { name: 'Meno' }));
      expect(card.style.left).toBe(`${1000 - 900 - CARD_MARGIN}px`);
    } finally {
      width.mockRestore();
      height.mockRestore();
      inner.mockRestore();
    }
  });

  it('grows by the width of its scrollbar, so nothing is cut when it scrolls', async () => {
    const bar = { width: 0 };
    const width = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(() => 292);
    const inner = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => 290 - bar.width);
    try {
      const { card, user } = renderCard();
      expect(card.style.width).toContain('18.25rem');
      // Taller than the board: a 15 px scrollbar shows.
      bar.width = 15;
      await user.click(screen.getByRole('button', { name: 'Altri' }));
      expect(card.style.width).toContain(`${(292 + 15) / 16}rem`);
      bar.width = 0;
      await user.click(screen.getByRole('button', { name: 'Meno' }));
      expect(card.style.width).toContain('18.25rem');
    } finally {
      width.mockRestore();
      inner.mockRestore();
    }
  });

  it('does not select the page text while it is dragged by its header', () => {
    renderCard();
    const header = screen.getByTestId('relation-card-header');
    expect(header.style.userSelect).toBe('none');
    // `fireEvent` answers false when the default was prevented.
    expect(fireEvent.pointerDown(header, { button: 0, pointerId: 1, clientX: 510, clientY: 240 })).toBe(false);
    fireEvent.pointerUp(header, { pointerId: 1 });
    // A press on the close button is the button's own.
    expect(fireEvent.pointerDown(screen.getByRole('button', { name: 'Chiudi' }), { button: 0, pointerId: 1 })).toBe(true);
  });

  it('is wider with controls 44 px high on a touch screen (AC16)', () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      ...original(query),
      matches: query === '(pointer: coarse)',
    })) as typeof original;
    try {
      const { card } = renderCard({ meanings: {} }, { ...arrow, direction: 'both' });
      expect(card.style.width).toContain('20.25rem');
      for (const button of within(group('Tratto')).getAllByRole('button')) expect(button.style.height).toBe('44px');
      // Every color is a 44 px target around its disc, the six in view and the unfolded ones.
      const sizes = () =>
        within(screen.getByRole('radiogroup', { name: 'Colore' }))
          .getAllByRole('radio')
          .map((radio) => [radio.style.width, radio.style.height, (radio.firstElementChild as HTMLElement).style.width]);
      expect(sizes()).toEqual(Array.from({ length: 6 }, () => ['44px', '44px', '32px']));
      fireEvent.click(screen.getByRole('button', { name: 'Altri' }));
      expect(sizes()).toEqual(Array.from({ length: 17 }, () => ['44px', '44px', '32px']));
      const less = screen.getByRole('button', { name: 'Meno' });
      expect([less.style.minHeight, less.style.minWidth]).toEqual([
        'calc(2.75rem * var(--mantine-scale))',
        'calc(2.75rem * var(--mantine-scale))',
      ]);
      fireEvent.click(less);
      expect(screen.getByRole('button', { name: 'Altri' }).style.minWidth).toBe('calc(2.75rem * var(--mantine-scale))');
      expect(screen.getByRole('textbox', { name: 'Etichetta verso Padre Anselmo' }).style.minHeight).toBe('44px');
      expect(screen.getByRole('button', { name: 'Elimina la relazione' }).style.minHeight).toContain('2.75rem');
    } finally {
      window.matchMedia = original;
    }
  });

  it('is 292 px wide with a mouse', () => {
    const { card } = renderCard();
    expect(card.style.width).toContain('18.25rem');
    expect(within(group('Tratto')).getAllByRole('button')[0].style.height).toBe('38px');
    expect(screen.getByRole('button', { name: 'Altri' }).style.minWidth).toBe('');
    const red = screen.getByRole('radio', { name: 'Rosso' });
    expect([red.style.width, red.style.height, (red.firstElementChild as HTMLElement).style.width]).toEqual([
      '22px',
      '22px',
      '22px',
    ]);
  });

  // Ticket #506, design "Si apre ridotta".
  describe('folded', () => {
    const fold = () => screen.getByRole('button', { name: 'Riduci' });
    const unfold = () => screen.getByRole('button', { name: 'Mostra tutte le opzioni' });
    /** The card's size on screen: 400 px high whole, 120 folded. */
    const measured = (run: () => Promise<void> | void) => {
      const width = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(292);
      const inner = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(290);
      const height = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
        return this.querySelector('[role="group"]') ? 400 : 120;
      });
      return Promise.resolve(run()).finally(() => [width, inner, height].forEach((spy) => spy.mockRestore()));
    };
    const low = {
      board: { width: 600, height: 420 },
      middle: { x: 300, y: 210 },
      points: [{ x: 300, y: 210 }],
      controls: [{ x: 280, y: 196, width: 40, height: 28 }],
    };

    it('opens with title, ends and label only where the board has no place for it clear of the controls', () =>
      measured(async () => {
        const { card, user, last } = renderCard({ locate: () => low });
        expect(unfold()).toHaveAttribute('aria-expanded', 'false');
        expect(screen.getByText('Contessa Vareth → Padre Anselmo')).toBeInTheDocument();
        expect(screen.queryByRole('group', { name: 'Tratto' })).not.toBeInTheDocument();
        expect(screen.queryByRole('radio')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Etichette orizzontali' })).not.toBeInTheDocument();
        // Placed as low as it now is: under the handle, 120 px high.
        expect(card.style.top).toBe(`${210 + CARD_GAP}px`);
        await user.type(screen.getByRole('textbox', { name: 'Etichetta' }), '!');
        expect(last()).toEqual({ label: 'ricatta!' });

        // Unfolded it holds every choice, pushed inside the board from where it was.
        await user.click(unfold());
        expect(fold()).toHaveAttribute('aria-expanded', 'true');
        expect(group('Tratto')).toBeInTheDocument();
        expect(card.style.top).toBe(`${420 - 400 - CARD_MARGIN}px`);
        // Folded again, it goes back clear of the relation.
        await user.click(fold());
        expect(card.style.top).toBe(`${210 + CARD_GAP}px`);
      }));

    it('opens whole where there is a place, and folds by hand from there', () =>
      measured(async () => {
        const { card, user, locate } = renderCard();
        expect(fold()).toBeInTheDocument();
        expect(group('Tratto')).toBeInTheDocument();
        await user.click(fold());
        expect(screen.queryByRole('group', { name: 'Tratto' })).not.toBeInTheDocument();
        expect(card.style.top).toBe(`${200 + CARD_GAP}px`);
        expect(locate).toHaveBeenCalledTimes(2);
      }));

    it('puts the cursor in the label of a relation just drawn once only, not at each fold', () =>
      measured(async () => {
        const { user } = renderCard({ focusLabel: true, locate: () => low }, { ...arrow, label: null });
        expect(screen.getByRole('textbox', { name: 'Etichetta' })).toHaveFocus();
        await user.click(unfold());
        await user.click(fold());
        expect(unfold()).toHaveFocus();
      }));
  });
});
