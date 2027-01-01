import { act, fireEvent, screen, within } from '@testing-library/react';
import { NodeChangeset } from '@xyflow/react';
import userEvent from '@testing-library/user-event';
import { useState, type Dispatch, type SetStateAction } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useBoardHistory } from '../../../hooks/useBoardHistory';
import { MapBoard } from '../../../components/maps/MapBoard';
import type { LegendSetup } from '../../../components/maps/MapLegend';
import type { LabelSpot } from '../../../lib/relationLayout';
import type { Document } from '../../../types/document';
import type { Board, MapCard } from '../../../types/map';
import type { GroupNodeData, MapEdge } from '../../../types/mapNodes';
import { flow } from '../../xyflowMock';
import { renderWithProviders } from '../../utils';

vi.mock('@xyflow/react', async (original) => ({
  ...(await original<object>()),
  ...(await import('../../xyflowMock')).xyflowMock,
}));

function card(id: string, overrides: Partial<MapCard> = {}): MapCard {
  return {
    id,
    documentId: null,
    text: `testo ${id}`,
    groupId: null,
    caption: null,
    imageId: null,
    size: 'normal',
    masterOnly: false,
    color: 'default',
    struck: false,
    x: 0,
    y: 0,
    document: null,
    ...overrides,
  };
}

const initial: Board = {
  groups: [
    {
      id: 'g',
      title: 'Corte',
      color: 'red',
      struck: false,
      x: 300,
      y: 0,
      width: 300,
      height: 300,
    },
    {
      id: 'h',
      title: null,
      color: 'default',
      struck: false,
      x: 1000,
      y: 0,
      width: 100,
      height: 100,
    },
  ],
  cards: [
    card('mira', {
      documentId: 'doc-mira',
      text: null,
      document: {
        id: 'doc-mira',
        name: 'Mira',
        subtitle: 'La Idol',
        image: null,
        tagIds: [],
      },
    }),
    card('thorn', {
      documentId: 'doc-thorn',
      text: null,
      groupId: 'g',
      x: 10,
      y: 50,
      document: {
        id: 'doc-thorn',
        name: 'Thorn',
        subtitle: null,
        image: null,
        tagIds: [],
      },
    }),
    card('fire'),
    // A card whose group isn't on this viewer's board is drawn free.
    card('lost', { groupId: 'gone' }),
  ],
  arrows: [
    {
      id: 'both',
      from: { cardId: 'mira', groupId: null },
      to: { cardId: 'thorn', groupId: null },
      direction: 'both',
      label: 'alleata',
      reverseLabel: 'alleato',
      labelPosition: null,
      reverseLabelPosition: null,
      labelOffset: null,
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
      color: 'green',
      masterOnly: false,
    },
    {
      id: 'line',
      from: { cardId: 'fire', groupId: null },
      to: { cardId: null, groupId: 'h' },
      direction: 'none',
      label: null,
      reverseLabel: null,
      labelPosition: null,
      reverseLabelPosition: null,
      labelOffset: null,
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
      color: 'default',
      masterOnly: false,
    },
    {
      id: 'forward',
      from: { cardId: null, groupId: 'g' },
      to: { cardId: 'fire', groupId: null },
      direction: 'forward',
      label: null,
      reverseLabel: null,
      labelPosition: null,
      reverseLabelPosition: null,
      labelOffset: null,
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
      color: 'default',
      masterOnly: false,
    },
  ],
};

const documents = [
  { id: 'doc-mira', name: 'Mira', subtitle: null, images: [], tagIds: [] },
  { id: 'doc-aldric', name: 'Aldric', subtitle: null, images: [], tagIds: [] },
] as unknown as Document[];

function renderBoard({
  editable = true,
  isMaster = true,
  docs = documents,
  mode = undefined as 'free' | 'mention' | undefined,
  onSelectDocument = undefined as ((documentId: string) => void) | undefined,
  legend = undefined as LegendSetup | undefined,
} = {}) {
  const changes: Board[] = [];
  function Harness() {
    const [board, setBoard] = useState(initial);
    return (
      <MapBoard
        roomId="room-1"
        board={board}
        editable={editable}
        isMaster={isMaster}
        documents={docs}
        tags={[]}
        onChange={(next) => {
          changes.push(next);
          setBoard(next);
        }}
        mode={mode}
        onSelectDocument={onSelectDocument}
        height={mode ? 360 : undefined}
        legend={legend}
      />
    );
  }
  const { unmount } = renderWithProviders(<Harness />);
  const last = () => changes[changes.length - 1];
  return { changes, last, unmount, user: userEvent.setup() };
}

type Handler = (...args: unknown[]) => unknown;
const call = (name: string, ...args: unknown[]) => act(() => (flow.props[name] as Handler)(...args) as void);
const node = (id: string) => flow.props.nodes.find((candidate) => candidate.id === id)! as (typeof flow.props.nodes)[number] & { width?: number; height?: number };

beforeEach(() => {
  flow.reset();
});

describe('MapBoard', () => {
  it('draws groups before their cards, and the arrows with their heads', () => {
    renderBoard();
    const { nodes, edges } = flow.props;
    expect(nodes.map((n) => [n.id, n.type])).toEqual([
      ['g', 'mapGroup'],
      ['h', 'mapGroup'],
      ['mira', 'documentCard'],
      ['thorn', 'documentCard'],
      ['fire', 'textCard'],
      ['lost', 'textCard'],
    ]);
    expect((node('thorn') as unknown as { parentId: string }).parentId).toBe('g');
    expect((node('lost') as unknown as { parentId?: string }).parentId).toBeUndefined();
    const byId = Object.fromEntries(edges.map((edge) => [edge.id, edge]));
    // Ticket #499: the arrow draws its own heads, one per end that has one.
    const heads = (id: string) =>
      [...screen.getByTestId(`edge-${id}`).querySelectorAll('[data-head]')].map((head) => head.getAttribute('data-end'));
    expect(heads('both')).toEqual(['to', 'from']);
    expect(heads('line')).toEqual([]);
    expect(heads('forward')).toEqual(['to']);
    expect(byId.both.markerStart).toBeUndefined();
    expect(byId.both.markerEnd).toBeUndefined();
    expect(byId.forward.source).toBe('g');
    expect(screen.getByRole('button', { name: 'Raggruppa' })).toBeDisabled();
  });

  it('only moves and recolors cards on a mention map (spec 36)', async () => {
    const { changes, last, user } = renderBoard({ mode: 'mention' });
    expect(screen.queryByRole('button', { name: 'Aggiungi Documenti' })).not.toBeInTheDocument();
    expect(flow.props.nodesConnectable).toBe(false);
    expect(flow.props.deleteKeyCode).toBeNull();
    expect(flow.props.nodesDraggable).toBe(true);
    call('onEdgeClick', null, { id: 'both' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Modifica la carta: Mira' }));
    await user.click(screen.getByRole('button', { name: 'Annulla' }));
    expect(changes).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Modifica la carta: Mira' }));
    await user.click(screen.getByRole('radio', { name: 'Rosso' }));
    await user.click(screen.getByRole('button', { name: 'Salva' }));
    expect(last().cards.find((c) => c.id === 'mira')!.color).toBe('red');
  });

  it('selects a Document card on click while the split pane follows the selection (spec 37)', () => {
    const onSelectDocument = vi.fn();
    renderBoard({ editable: false, onSelectDocument });
    expect(flow.props.elementsSelectable).toBe(true);
    call('onNodeClick', null, node('thorn'));
    call('onNodeClick', null, node('fire'));
    expect(onSelectDocument).toHaveBeenCalledTimes(1);
    expect(onSelectDocument).toHaveBeenCalledWith('doc-thorn');
  });

  it('leaves a read-only board unselectable without the split pane', () => {
    renderBoard({ editable: false });
    expect(flow.props.elementsSelectable).toBe(false);
    call('onNodeClick', null, node('thorn'));
  });

  it('is only a view when not editable', async () => {
    const { changes } = renderBoard({ editable: false });
    expect(screen.queryByRole('button', { name: 'Aggiungi Documenti' })).not.toBeInTheDocument();
    expect(flow.props.deleteKeyCode).toBeNull();
    call('onEdgeClick', null, { id: 'both' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(changes).toEqual([]);
  });

  it('selects by dragging on the board and saves a selection moved as a whole', () => {
    const { last } = renderBoard();
    expect(flow.props.selectionOnDrag).toBe(true);
    expect(flow.props.panOnDrag).toEqual([1, 2]);
    expect(screen.getByText(/Trascina sullo sfondo/)).toBeInTheDocument();
    call('onSelectionDragStop', null, [{ ...node('fire'), position: { x: 700, y: 40 } }]);
    expect(last().cards.find((c) => c.id === 'fire')).toMatchObject({ x: 700, y: 40 });
  });

  it('keeps panning with a finger on a touch screen, with no selection box', () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      ...original(query),
      matches: query === '(pointer: coarse)',
    })) as typeof original;
    try {
      renderBoard();
      expect(flow.props.selectionOnDrag).toBe(false);
      expect(flow.props.panOnDrag).toBe(true);
      expect(screen.queryByText(/Trascina sullo sfondo/)).not.toBeInTheDocument();
    } finally {
      window.matchMedia = original;
    }
  });

  it('keeps panning with a plain drag when not editable', () => {
    renderBoard({ editable: false });
    expect(flow.props.selectionOnDrag).toBe(false);
    expect(flow.props.panOnDrag).toBe(true);
  });

  it('moves groups first, then drops cards into or out of groups', () => {
    const { last } = renderBoard();
    flow.measured.mira = { width: 160, height: 80 };
    call('onNodeDragStop', null, null, [
      { ...node('thorn'), position: { x: 10, y: 60 } },
      { ...node('g'), position: { x: 320, y: 0 } },
      { ...node('mira'), position: { x: 350, y: 100 } },
      { ...node('fire'), position: { x: 2000, y: 2000 } },
    ]);
    const board = last();
    expect(board.groups[0]).toMatchObject({ x: 320, y: 0 });
    expect(board.cards.find((c) => c.id === 'thorn')).toMatchObject({
      groupId: 'g',
      x: 10,
      y: 60,
    });
    expect(board.cards.find((c) => c.id === 'mira')).toMatchObject({
      groupId: 'g',
      x: 30,
      y: 100,
    });
    expect(board.cards.find((c) => c.id === 'fire')).toMatchObject({
      groupId: null,
      x: 2000,
    });
  });

  describe('the relation card (ticket #499)', () => {
    const card = () => screen.getByRole('dialog', { name: 'Relazione' });
    const noCard = () => expect(screen.queryByRole('dialog', { name: 'Relazione' })).not.toBeInTheDocument();
    const edgeData = (id: string) =>
      flow.props.edges.find((edge) => edge.id === id)!.data as {
        selected: boolean;
        bend: number | null;
        labelEdit: { which: 'label' | 'reverse'; text: string } | null;
        onBend: (id: string, bend: number | null) => void;
        onLabelEdit: (id: string, which: 'label' | 'reverse') => void;
        onLabelEditChange: (text: string) => void;
        onLabelEditEnd: (save: boolean) => void;
      };
    const arrowOf = (board: Board, id: string) => board.arrows.find((arrow) => arrow.id === id)!;

    it('draws an arrow between two cards and opens its card with the cursor in the label (AC1)', async () => {
      const { last, changes, user } = renderBoard();
      call('onConnect', { source: 'fire', target: 'fire' });
      expect(changes).toEqual([]);

      call('onConnect', { source: 'fire', target: 'mira' });
      const added = last().arrows[3];
      expect(added).toMatchObject({
        from: { cardId: 'fire' },
        to: { cardId: 'mira' },
        direction: 'forward',
        lineStyle: 'solid',
        head: 'filled',
      });
      expect(edgeData(added.id).selected).toBe(true);
      const label = within(card()).getByRole('textbox', { name: 'Etichetta' });
      expect(label).toHaveFocus();
      // No modal and no Save: what is typed is on the board at once (AC2).
      await user.type(label, 'teme');
      expect(last().arrows[3].label).toBe('teme');
      expect(card()).toBeInTheDocument();
    });

    it('opens on a click on the relation, names both ends and changes the board at once (AC1, AC2)', async () => {
      const { last, user } = renderBoard();
      call('onEdgeClick', null, { id: 'both' });
      expect(edgeData('both').selected).toBe(true);
      expect(edgeData('forward').selected).toBe(false);
      expect(screen.getByTestId('halo-both')).toBeInTheDocument();
      expect(screen.getByRole('textbox', { name: 'Etichetta verso Thorn' })).toHaveValue('alleata');
      expect(screen.getByRole('textbox', { name: 'Etichetta verso Mira' })).toHaveValue('alleato');

      await user.click(within(screen.getByRole('group', { name: 'Tratto' })).getByRole('button', { name: 'Tratteggiato' }));
      expect(arrowOf(last(), 'both').lineStyle).toBe('dashed');
      expect(screen.getByTestId('path-both')).toHaveAttribute('stroke-dasharray', '9 6');
      await user.click(within(screen.getByRole('group', { name: 'Punta verso Mira' })).getByRole('button', { name: 'Pallino' }));
      expect(arrowOf(last(), 'both')).toMatchObject({ head: 'filled', reverseHead: 'dot' });
      await user.click(within(card()).getByRole('radio', { name: 'Rosso' }));
      expect(arrowOf(last(), 'both').color).toBe('red');
      await user.click(screen.getByText('Solo linea'));
      expect(arrowOf(last(), 'both')).toMatchObject({ direction: 'none', reverseLabel: null });
      // The other relations are untouched.
      expect(arrowOf(last(), 'line')).toEqual(arrowOf(initial, 'line'));

      await user.click(screen.getByRole('button', { name: 'Elimina la relazione' }));
      expect(last().arrows.map((a) => a.id)).toEqual(['line', 'forward']);
      noCard();
    });

    it('closes with its button, Escape and a click on the empty board, saving nothing more (AC3)', async () => {
      const { changes, user } = renderBoard();
      call('onEdgeClick', null, { id: 'both' });
      await user.click(within(card()).getByRole('button', { name: 'Chiudi' }));
      noCard();
      expect(edgeData('both').selected).toBe(false);

      call('onEdgeClick', null, { id: 'both' });
      await user.keyboard('a');
      expect(card()).toBeInTheDocument();
      await user.keyboard('{Escape}');
      noCard();

      call('onEdgeClick', null, { id: 'both' });
      call('onPaneClick');
      noCard();
      expect(changes).toEqual([]);
    });

    it('moves to another relation on a click on it', () => {
      renderBoard();
      call('onEdgeClick', null, { id: 'both' });
      call('onEdgeClick', null, { id: 'forward' });
      expect(edgeData('both').selected).toBe(false);
      expect(edgeData('forward').selected).toBe(true);
      expect(within(card()).getByRole('textbox', { name: 'Etichetta' })).not.toHaveFocus();
    });

    it('names a text card, a titled and an untitled group as arrow ends', async () => {
      const { user } = renderBoard();
      call('onEdgeClick', null, { id: 'line' });
      await user.click(screen.getByText('In entrambi'));
      expect(
        screen.getByRole('textbox', {
          name: 'Etichetta verso Gruppo senza titolo',
        }),
      ).toBeInTheDocument();
      expect(screen.getByRole('textbox', { name: 'Etichetta verso testo fire' })).toBeInTheDocument();
      await user.keyboard('{Escape}');

      call('onEdgeClick', null, { id: 'forward' });
      await user.click(screen.getByText('In entrambi'));
      expect(screen.getByRole('textbox', { name: 'Etichetta verso Corte' })).toBeInTheDocument();
    });

    it('opens from a label of the relation', async () => {
      const { user } = renderBoard();
      await user.click(screen.getByRole('button', { name: 'Modifica la relazione: alleato, verso Mira' }));
      expect(card()).toBeInTheDocument();
      expect(edgeData('both').selected).toBe(true);
    });

    // Ticket #500, QA finding B and finding 3 of the re-check: the board
    // remembers where it was pressed, and what that press brings up under the
    // pointer (here everything: jsdom's boxes are made 40 px squares at the
    // origin) lets the second click of a double click through to the label.
    it('holds back the card and the handles a press on a label brings up under the pointer, and no others', () => {
      flow.internal.thorn = { internals: { positionAbsolute: { x: 300, y: 0 } }, measured: { width: 100, height: 50 } };
      const box = vi
        .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
        .mockReturnValue({ left: 0, top: 0, width: 40, height: 40, right: 40, bottom: 40 } as DOMRect);
      try {
        renderBoard();
        const label = () => screen.getByRole('button', { name: 'Modifica la relazione: alleato, verso Mira' });
        const shown = () =>
          [card(), ...screen.getAllByRole('button', { name: /^Sposta l'estremità/ })].map(
            (control) => control.style.pointerEvents,
          );
        fireEvent.pointerDown(label(), { button: 0, pointerId: 1, pointerType: 'mouse', clientX: 20, clientY: 20 });
        fireEvent.pointerUp(label(), { pointerId: 1 });
        fireEvent.click(label());
        expect(shown()).toEqual(['none', 'none', 'none']);

        call('onPaneClick');
        fireEvent.pointerDown(label(), { button: 0, pointerId: 1, pointerType: 'mouse', clientX: 300, clientY: 300 });
        fireEvent.pointerUp(label(), { pointerId: 1 });
        fireEvent.click(label());
        expect(shown()).toEqual(['', 'all', 'all']);
      } finally {
        box.mockRestore();
      }
    });

    it('opens under the middle of the board for a relation not laid out yet', () => {
      flow.internal.mira = undefined;
      renderBoard();
      call('onEdgeClick', null, { id: 'both' });
      expect(card()).toBeInTheDocument();
    });

    // Ticket #500, QA finding B: the board tells the card where the relation's
    // handles and labels are, in its own pixels, and the card opens clear of them.
    it('opens the card clear of the end handles of the relation, not only of its line', () => {
      const width = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(292);
      const height = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(200);
      const frame = vi
        .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
        .mockReturnValue({ left: 20, top: 10, width: 1000, height: 700 } as DOMRect);
      try {
        // A relation drawn right to left, which bows upward: its ends are lower than its middle.
        flow.internal.fire = { internals: { positionAbsolute: { x: 600, y: 300 } }, measured: { width: 100, height: 50 } };
        flow.internal.h = { internals: { positionAbsolute: { x: 200, y: 300 } }, measured: { width: 100, height: 50 } };
        renderBoard();
        call('onEdgeClick', null, { id: 'line' });
        // Its middle is at 430, 291 of the board: 34 px under it (325) the card would clear the
        // line, whose ends are at 291, but lie on the end handles, 28 px areas that reach down
        // to 296, and on the two cards, down to 340 (ticket #506). It opens 34 px under those.
        expect(card().style.left).toBe(`${430 - 146}px`);
        expect(parseFloat(card().style.top)).toBeCloseTo(340 + 34, 1);
      } finally {
        width.mockRestore();
        height.mockRestore();
        frame.mockRestore();
      }
    });

    it('opens for a relation whose end has no size yet', () => {
      flow.internal.thorn = { internals: { positionAbsolute: { x: 300, y: 0 } }, measured: {} };
      renderBoard();
      call('onEdgeClick', null, { id: 'both' });
      expect(card()).toBeInTheDocument();
    });

    it('shows the bend handle with the selection, saves a bend and resets it from the card (AC6)', async () => {
      // The two cards apart: a line with no length has no room for a bend handle (ticket #500).
      flow.internal.thorn = {
        internals: { positionAbsolute: { x: 300, y: 0 } },
        measured: { width: 100, height: 50 },
      };
      const { last, user } = renderBoard();
      expect(screen.queryByRole('button', { name: 'Piega la relazione' })).not.toBeInTheDocument();
      call('onEdgeClick', null, { id: 'both' });
      expect(screen.getByRole('button', { name: 'Piega la relazione' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Reimposta' })).toBeDisabled();
      expect(screen.queryByRole('button', { name: "Regola l'arco" })).not.toBeInTheDocument();

      // Dropping the handle saves the bend with the board.
      act(() => edgeData('both').onBend('both', 42));
      expect(arrowOf(last(), 'both').bend).toBe(42);
      await user.click(screen.getByRole('button', { name: 'Reimposta' }));
      await user.click(await screen.findByRole('menuitem', { name: 'Reimposta arco' }));
      expect(arrowOf(last(), 'both').bend).toBeNull();
      expect(screen.getByRole('button', { name: 'Reimposta' })).toBeDisabled();
    });

    it('shows a handle per end with the selection, and fixes an end to a side or frees it (ticket #500)', () => {
      const { last } = renderBoard();
      const handles = () => screen.queryAllByRole('button', { name: /^Sposta l'estremità su / });
      expect(handles()).toHaveLength(0);
      call('onEdgeClick', null, { id: 'both' });
      // AC1: one per end, named after the card it touches.
      expect(handles().map((handle) => handle.getAttribute('aria-label'))).toEqual([
        "Sposta l'estremità su Mira",
        "Sposta l'estremità su Thorn",
      ]);
      const data = () =>
        edgeData('both') as unknown as { onSide: (id: string, end: 'from' | 'to', side: string | null) => void };
      // AC2, AC4: only that end of that relation changes.
      act(() => data().onSide('both', 'to', 'top'));
      expect(arrowOf(last(), 'both')).toMatchObject({ fromSide: null, toSide: 'top' });
      act(() => data().onSide('both', 'from', 'left'));
      expect(arrowOf(last(), 'both')).toMatchObject({ fromSide: 'left', toSide: 'top' });
      act(() => data().onSide('both', 'to', null));
      expect(arrowOf(last(), 'both')).toMatchObject({ fromSide: 'left', toSide: null });
      expect(last().arrows).toHaveLength(initial.arrows.length);
      expect(arrowOf(last(), 'both')).toMatchObject({ from: initial.arrows[0].from, to: initial.arrows[0].to });
    });

    it('says which keys move a focused end handle, in place of the hint about selecting (ticket #506)', () => {
      const { last } = renderBoard();
      call('onEdgeClick', null, { id: 'both' });
      expect(screen.getByText(/^Trascina sullo sfondo/)).toBeInTheDocument();
      const handle = screen.getByRole('button', { name: "Sposta l'estremità su Thorn" });
      fireEvent.keyDown(handle, { key: 'ArrowUp' });
      expect(arrowOf(last(), 'both')).toMatchObject({ fromSide: null, toSide: 'top' });
      expect(screen.getByRole('status')).toHaveTextContent('← ↑ ↓ → scegli il lato · Canc estremità automatica');
      expect(screen.queryByText(/^Trascina sullo sfondo/)).not.toBeInTheDocument();
      fireEvent.keyDown(handle, { key: 'Delete' });
      expect(arrowOf(last(), 'both').toSide).toBeNull();
      // Closed with the focus still on the handle: the hint goes with it.
      call('onPaneClick');
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
      expect(screen.getByText(/^Trascina sullo sfondo/)).toBeInTheDocument();
    });

    it('gives no end handle to a member who cannot edit the map (ticket #500 AC14)', () => {
      renderBoard({ editable: false });
      call('onEdgeClick', null, { id: 'both' });
      expect(screen.queryByRole('button', { name: /^Sposta l'estremità su / })).not.toBeInTheDocument();
      expect(screen.getByText('alleata')).toBeInTheDocument();
    });

    it('types a label on the map: Enter saves, Escape leaves it, an empty one is removed (AC4)', async () => {
      const { last, changes, user } = renderBoard();
      await user.dblClick(screen.getByRole('button', { name: 'Modifica la relazione: alleato, verso Mira' }));
      expect(edgeData('both').labelEdit).toMatchObject({ which: 'reverse', text: 'alleato' });
      expect(edgeData('forward').labelEdit).toBeNull();
      const onMap = () => within(screen.getByTestId('edge-both')).getByRole('textbox', { name: 'Etichetta' });
      // The card's field shows what is typed on the map.
      await user.type(onMap(), ' fedele ');
      expect(within(card()).getByRole('textbox', { name: 'Etichetta verso Mira' })).toHaveValue('alleato fedele ');
      expect(changes).toEqual([]);
      await user.keyboard('{Enter}');
      expect(arrowOf(last(), 'both').reverseLabel).toBe('alleato fedele');
      expect(edgeData('both').labelEdit).toBeNull();
      expect(card()).toBeInTheDocument();

      // Escape leaves the label as it was, and the relation selected.
      const saved = changes.length;
      await user.dblClick(screen.getByRole('button', { name: 'Modifica la relazione: alleata, verso Thorn' }));
      await user.type(onMap(), 'xyz');
      await user.keyboard('{Escape}');
      expect(changes).toHaveLength(saved);
      expect(edgeData('both').labelEdit).toBeNull();
      expect(card()).toBeInTheDocument();
      act(() => edgeData('both').onLabelEditEnd(true));
      expect(changes).toHaveLength(saved);

      // The card's field types into the same text; emptied and left with a click outside, the label goes.
      await user.dblClick(screen.getByRole('button', { name: 'Modifica la relazione: alleata, verso Thorn' }));
      fireEvent.change(within(card()).getByRole('textbox', { name: 'Etichetta verso Thorn' }), { target: { value: '  ' } });
      expect(onMap()).toHaveValue('  ');
      await user.click(within(card()).getByText('Tratto'));
      expect(arrowOf(last(), 'both')).toMatchObject({ label: null, labelPosition: null, labelOffset: null });
      expect(screen.queryByRole('button', { name: 'Modifica la relazione: alleata, verso Thorn' })).not.toBeInTheDocument();
    });

    it('saves the label being typed on the map when the page is left (ticket #527)', async () => {
      const { last, changes, user, unmount } = renderBoard();
      await user.dblClick(screen.getByRole('button', { name: 'Modifica la relazione: alleato, verso Mira' }));
      await user.type(within(screen.getByTestId('edge-both')).getByRole('textbox', { name: 'Etichetta' }), ' fedele');
      expect(changes).toEqual([]);
      unmount();
      expect(changes).toHaveLength(1);
      expect(arrowOf(last(), 'both').reverseLabel).toBe('alleato fedele');
    });

    it('starts typing a label that does not exist yet from an empty text', () => {
      renderBoard();
      act(() => edgeData('line').onLabelEdit('line', 'label'));
      expect(edgeData('line').labelEdit).toMatchObject({ which: 'label', text: '' });
      act(() => edgeData('line').onLabelEditChange('nuova'));
      expect(edgeData('line').labelEdit).toMatchObject({ which: 'label', text: 'nuova' });
    });

    it.each([
      ['a board that cannot be edited', { editable: false }],
      ['a mention map', { mode: 'mention' as const }],
    ])('selects nothing on %s: no card, no handle, no typing (AC10, AC13)', async (_, options) => {
      const { changes, user } = renderBoard(options);
      call('onEdgeClick', null, { id: 'both' });
      noCard();
      expect(edgeData('both').selected).toBe(false);
      expect(screen.queryByRole('button', { name: 'Piega la relazione' })).not.toBeInTheDocument();
      act(() => edgeData('both').onLabelEdit('both', 'label'));
      expect(edgeData('both').labelEdit).toBeNull();
      await user.dblClick(screen.getByText('alleata'));
      expect(within(screen.getByTestId('edge-both')).queryByRole('textbox')).not.toBeInTheDocument();
      expect(changes).toEqual([]);
    });

    it('hides the Master-only switch from a Player who edits the map', () => {
      renderBoard({ isMaster: false });
      call('onEdgeClick', null, { id: 'line' });
      expect(within(card()).queryByRole('switch')).not.toBeInTheDocument();
    });
  });

  it('saves where each label of an arrow was dropped', () => {
    const { last } = renderBoard();
    const data = () => flow.props.edges.find((edge) => edge.id === 'both')!.data as {
      onMoveLabel: (
        id: string,
        which: 'label' | 'reverse',
        spot: LabelSpot,
      ) => void;
    };
    act(() => data().onMoveLabel('both', 'label', { position: 0.6, offset: -15, past: null }));
    act(() => data().onMoveLabel('both', 'reverse', { position: 0, offset: 40, past: 120 }));
    const moved = last().arrows.find((arrow) => arrow.id === 'both')!;
    expect(moved.labelPosition).toBe(0.6);
    expect(moved.reverseLabelPosition).toBe(0);
    expect([moved.labelOffset, moved.reverseLabelOffset]).toEqual([-15, 40]);
    expect([moved.labelPast, moved.reverseLabelPast]).toEqual([null, 120]);
  });

  describe('the sign of the card a label is towards (ticket #529)', () => {
    const label = (text: string) => screen.getByText(text).parentElement!;
    const sign = (element: Element) => element.querySelector<HTMLElement>('[data-label-sign]');
    const turn = (element: Element) => sign(element)!.querySelector('svg')!.style.transform;
    beforeEach(() => {
      flow.internal.thorn = { internals: { positionAbsolute: { x: 500, y: 0 } }, measured: { width: 100, height: 50 } };
    });

    it('is on both labels, on the side of the card, and is read with its name (AC1, AC11)', () => {
      renderBoard();
      const [thorn, mira] = [
        screen.getByRole('button', { name: 'Modifica la relazione: alleata, verso Thorn' }),
        screen.getByRole('button', { name: 'Modifica la relazione: alleato, verso Mira' }),
      ];
      // The words stay on the label's place: only the box moves, by half the sign.
      expect(thorn.style.transform).toMatch(/translateX\(9px\)$/);
      expect(sign(thorn)).toBe(thorn.lastElementChild);
      expect(mira.style.transform).toMatch(/translateX\(-9px\)$/);
      expect(sign(mira)).toBe(mira.firstElementChild);
      expect(sign(mira)).toHaveAttribute('aria-hidden', 'true');
      // The text wraps where it did: the sign has room of its own.
      expect(thorn.style.maxWidth).toContain('218');
    });

    it('is there on a read-only board too, with the name for a screen reader (AC1, AC11)', () => {
      renderBoard({ editable: false });
      expect(sign(label('alleata'))).not.toBeNull();
      expect(sign(label('alleato'))).not.toBeNull();
      expect(screen.getByText('alleata, verso Thorn')).toBeInTheDocument();
      expect(screen.getByText('alleato, verso Mira')).toBeInTheDocument();
      expect(screen.getByText('alleata')).toHaveAttribute('aria-hidden', 'true');
    });

    it('turns with the label during a drag, in the relation card too (AC3, AC9)', () => {
      renderBoard();
      call('onEdgeClick', null, { id: 'both' });
      const field = () => screen.getByText('Etichetta verso Thorn');
      const before = turn(label('alleata'));
      expect(turn(field())).toBe(before);
      fireEvent.pointerDown(label('alleata'), { button: 0, pointerId: 1, clientX: 10, clientY: 10 });
      fireEvent.pointerMove(label('alleata'), { pointerId: 1, clientX: 550, clientY: 300 });
      expect(turn(label('alleata'))).toBe('rotate(-90deg)');
      expect(turn(field())).toBe('rotate(-90deg)');
      fireEvent.pointerCancel(label('alleata'), { pointerId: 1 });
      expect(turn(label('alleata'))).toBe(before);
      expect(turn(field())).toBe(before);
    });

    it('comes and goes with the direction chosen in the relation card (AC7, AC8)', async () => {
      const { user } = renderBoard();
      call('onEdgeClick', null, { id: 'both' });
      await user.click(screen.getByText('In un senso'));
      expect(document.querySelector('[data-label-sign]')).toBeNull();
      expect(screen.getByRole('button', { name: 'Modifica la relazione: alleata' }).style.maxWidth).toContain('200');
      await user.click(screen.getByText('In entrambi'));
      // One label is left, and the card has both fields.
      expect(sign(label('alleata'))).not.toBeNull();
      expect(document.querySelectorAll('[data-label-sign]')).toHaveLength(3);
    });
  });

  describe('on a board that is not editable (ticket #521)', () => {
    /** A board whose `editable` the test switches, as a resized window or View As does. */
    function renderSwitchable(startEditable: boolean) {
      flow.internal.thorn = { internals: { positionAbsolute: { x: 400, y: 0 } }, measured: { width: 100, height: 50 } };
      const onChange = vi.fn();
      let setEditable: Dispatch<SetStateAction<boolean>>;
      function Harness() {
        const [editable, set] = useState(startEditable);
        setEditable = set;
        return (
          <MapBoard
            roomId="room-1"
            board={initial}
            editable={editable}
            isMaster
            documents={documents}
            tags={[]}
            onChange={onChange}
          />
        );
      }
      renderWithProviders(<Harness />);
      return { onChange, setEditable: (value: boolean) => act(() => setEditable(value)) };
    }
    const label = (text: string) => screen.getByText(text).parentElement!;

    it('neither moves nor saves a dragged label', () => {
      const { onChange } = renderSwitchable(false);
      for (const text of ['alleata', 'alleato']) {
        const before = label(text).style.transform;
        fireEvent.pointerDown(label(text), { button: 0, pointerId: 1, clientX: 10, clientY: 10 });
        fireEvent.pointerMove(label(text), { pointerId: 1, clientX: 90, clientY: 60 });
        fireEvent.pointerUp(label(text), { pointerId: 1, clientX: 90, clientY: 60 });
        expect(label(text).style.transform).toBe(before);
      }
      expect(onChange).not.toHaveBeenCalled();
    });

    it('gives up the drag of a label when the board turns read-only, for good', () => {
      const { onChange, setEditable } = renderSwitchable(true);
      const before = label('alleata').style.transform;
      fireEvent.pointerDown(label('alleata'), { button: 0, pointerId: 1, clientX: 10, clientY: 10 });
      fireEvent.pointerMove(label('alleata'), { pointerId: 1, clientX: 90, clientY: 60 });
      expect(label('alleata').style.transform).not.toBe(before);
      setEditable(false);
      expect(label('alleata').style.transform).toBe(before);
      fireEvent.pointerUp(label('alleata'), { pointerId: 1, clientX: 90, clientY: 60 });
      // Editable again, the pointer over the label does not take the old drag up.
      setEditable(true);
      fireEvent.pointerMove(label('alleata'), { pointerId: 1, clientX: 120, clientY: 80 });
      fireEvent.pointerUp(label('alleata'), { pointerId: 1, clientX: 120, clientY: 80 });
      expect(label('alleata').style.transform).toBe(before);
      expect(onChange).not.toHaveBeenCalled();
    });

    it('passes on no change to a relation, whichever control asks for it', () => {
      const { onChange, setEditable } = renderSwitchable(true);
      const data = () => flow.props.edges.find((edge) => edge.id === 'both')!.data as MapEdge['data'] & object;
      // A label being typed when the board turns read-only is not saved either.
      act(() => data().onLabelEdit('both', 'label'));
      setEditable(false);
      act(() => data().onLabelEditEnd(true));
      act(() => data().onMoveLabel('both', 'label', { position: 0.6, offset: -15, past: null }));
      act(() => data().onBend('both', 40));
      act(() => data().onSide('both', 'from', 'left'));
      call('onConnect', { source: 'mira', target: 'fire' });
      expect(onChange).not.toHaveBeenCalled();
    });
  });

  describe('turned read-only while something is dragged or resized (ticket #523)', () => {
    /** Mira, at (0, 0), and Fire far from her: Fire dragged near x 0 brings up a guide. */
    const start: Board = {
      ...initial,
      cards: initial.cards.map((c) => (c.id === 'fire' ? { ...c, x: 700, y: 500 } : c)),
    };
    function renderSwitchable(mode?: 'mention') {
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(-1000, -1000, 4000, 3000));
      flow.measured = { mira: { width: 160, height: 100 }, fire: { width: 100, height: 50 } };
      const changes: Board[] = [];
      let setEditable: Dispatch<SetStateAction<boolean>>;
      function Harness() {
        const [board, setBoard] = useState(start);
        const [editable, set] = useState(true);
        setEditable = set;
        return (
          <MapBoard
            roomId="room-1"
            board={board}
            editable={editable}
            isMaster
            documents={documents}
            tags={[]}
            onChange={(next) => {
              changes.push(next);
              setBoard(next);
            }}
            mode={mode}
          />
        );
      }
      const { unmount } = renderWithProviders(<Harness />);
      return { changes, unmount, setEditable: (value: boolean) => act(() => setEditable(value)) };
    }
    afterEach(() => {
      vi.restoreAllMocks();
    });
    const change = (...changes: ConstructorParameters<typeof NodeChangeset>[0] & object) =>
      call('onNodesChange', new NodeChangeset(changes));
    const places = () => flow.props.nodes.map(({ id }) => [id, (node(id) as unknown as MapCard & { position: object }).position]);
    const guides = () => document.querySelectorAll('[data-guide]').length;
    /** React Flow's own order: the node moves, then the handler hears of it. */
    const move = (ids: string[], x: number, y: number) => {
      change(...ids.map((id) => ({ type: 'position' as const, id, position: { x, y }, dragging: true })));
      const dragged = ids.map((id) => ({ ...node(id), position: { x, y } }));
      call('onNodeDrag', { altKey: false }, dragged[0], dragged);
    };
    /** The release: with several selected cards both handlers are called. */
    const release = (ids: string[], x: number, y: number) => {
      change(...ids.map((id) => ({ type: 'position' as const, id, position: { x, y }, dragging: false })));
      const dropped = ids.map((id) => ({ ...node(id), position: { x, y } }));
      call('onNodeDragStop', null, dropped[0], dropped);
      if (ids.length > 1) call('onSelectionDragStop', null, dropped);
    };

    it.each([
      ['a card', ['fire'], undefined],
      ['several cards', ['fire', 'mira'], undefined],
      ['a group with its cards', ['g', 'thorn'], undefined],
      ['a card of a mention map', ['fire'], 'mention' as const],
    ])('puts %s back and saves nothing, on the release and after it', (_, ids, mode) => {
      const { changes, setEditable } = renderSwitchable(mode);
      const before = places();
      call('onNodeDragStart');
      move(ids, 4, 600);
      expect(places()).not.toEqual(before);
      setEditable(false);
      expect(places()).toEqual(before);
      expect(flow.props.autoPanOnNodeDrag).toBe(false);
      // React Flow's own drag goes on until the release.
      move(ids, 40, 640);
      expect(places()).toEqual(before);
      expect(guides()).toBe(0);
      release(ids, 40, 640);
      expect(places()).toEqual(before);
      expect(changes).toEqual([]);
    });

    it('takes the guides off, and moves and saves the next drag once editable again (AC6)', () => {
      const { changes, setEditable } = renderSwitchable();
      call('onNodeDragStart');
      move(['fire'], 4, 600);
      expect(guides()).toBe(1);
      setEditable(false);
      expect(guides()).toBe(0);
      release(['fire'], 4, 600);
      setEditable(true);
      call('onNodeDragStart');
      expect(flow.props.autoPanOnNodeDrag).toBe(true);
      move(['fire'], 800, 640);
      expect(node('fire')).toMatchObject({ position: { x: 800, y: 640 } });
      release(['fire'], 800, 640);
      expect(changes).toHaveLength(1);
      expect(changes[0].cards.find((c) => c.id === 'fire')).toMatchObject({ x: 800, y: 640 });
    });

    it('saves nothing even if the board is editable again before the release (AC5)', () => {
      const { changes, setEditable } = renderSwitchable();
      const before = places();
      call('onNodeDragStart');
      move(['fire', 'mira'], 4, 600);
      setEditable(false);
      setEditable(true);
      move(['fire', 'mira'], 40, 640);
      expect(places()).toEqual(before);
      expect(guides()).toBe(0);
      expect(flow.props.autoPanOnNodeDrag).toBe(false);
      release(['fire', 'mira'], 40, 640);
      expect(places()).toEqual(before);
      expect(changes).toEqual([]);
      // The arrow keys, after the release, are not held back.
      change({ type: 'position', id: 'fire', position: { x: 705, y: 500 }, dragging: false });
      expect(changes).toHaveLength(1);
    });

    it('saves nothing when the page goes away during the drag, as when View As starts (AC4)', () => {
      const { changes, unmount } = renderSwitchable();
      call('onNodeDragStart');
      move(['fire'], 4, 600);
      const stop = flow.props.onNodeDragStop as Handler;
      const dropped = node('fire');
      unmount();
      stop(null, dropped, [dropped]);
      expect(changes).toEqual([]);
    });

    it('saves no move while it is not editable, whoever asks for it', () => {
      const { changes, setEditable } = renderSwitchable();
      setEditable(false);
      call('onNodeDragStop', null, null, [node('fire')]);
      expect(changes).toEqual([]);
    });

    describe('a second finger (ticket #525)', () => {
      const touch = (kind: 'touchStart' | 'touchEnd', fingers: number) =>
        act(() => {
          fireEvent[kind](window, { touches: Array.from({ length: fingers }, () => ({})) });
        });
      beforeEach(() => {
        vi.useFakeTimers();
      });
      afterEach(() => {
        vi.useRealTimers();
      });

      it.each([
        ['a card', ['fire']],
        ['several cards', ['fire', 'mira']],
        ['a group with its cards', ['g', 'thorn']],
      ])('puts %s being dragged back at once and saves nothing (AC8)', (_, ids) => {
        const { changes } = renderSwitchable();
        const before = places();
        touch('touchStart', 1);
        call('onNodeDragStart');
        move(ids, 4, 600);
        expect(places()).not.toEqual(before);
        touch('touchStart', 2);
        expect(places()).toEqual(before);
        expect(guides()).toBe(0);
        expect(flow.props.autoPanOnNodeDrag).toBe(false);
        // The finger that dragged goes up: React Flow tells the end where it was.
        touch('touchEnd', 1);
        release(ids, 40, 640);
        // The other one, on the same card, tells it again, and may even have begun a drag of its own.
        call('onNodeDragStart');
        expect(flow.props.autoPanOnNodeDrag).toBe(false);
        move(ids, 60, 660);
        touch('touchEnd', 0);
        release(ids, 60, 660);
        release(ids, 60, 660);
        expect(places()).toEqual(before);
        expect(changes).toEqual([]);

        // The next drag is one like any other.
        vi.runAllTimers();
        touch('touchStart', 1);
        call('onNodeDragStart');
        move(ids, 800, 640);
        touch('touchEnd', 0);
        release(ids, 800, 640);
        expect(changes.length).toBeGreaterThan(0);
      });

      it('gives a group being resized its frame back (AC8)', () => {
        const { changes } = renderSwitchable();
        change({ type: 'select', id: 'g', selected: true });
        const frame = () => [node('g').width, node('g').height];
        const handle = document.querySelector('[data-resize="handle-bottom-right"]')!;
        const resize = (width: number, resizing: boolean) =>
          change({ type: 'dimensions', id: 'g', resizing, setAttributes: true, dimensions: { width, height: 300 } });
        touch('touchStart', 1);
        fireEvent.pointerDown(handle);
        resize(350, true);
        expect(frame()).toEqual([350, 300]);
        touch('touchStart', 2);
        expect(frame()).toEqual([300, 300]);
        resize(380, true);
        touch('touchEnd', 1);
        touch('touchEnd', 0);
        fireEvent.click(handle);
        resize(380, false);
        expect(frame()).toEqual([300, 300]);
        expect(changes).toEqual([]);
        vi.runAllTimers();
        // With the mouse, right after: nothing is held back.
        fireEvent.pointerDown(handle);
        fireEvent.click(handle);
        expect(changes).toHaveLength(1);
      });

      it('changes nothing with no gesture going on, nor for the next one', () => {
        const { changes } = renderSwitchable();
        touch('touchStart', 2);
        // One lifted finger was not heard of: the next touch is a new one all the same.
        touch('touchStart', 1);
        call('onNodeDragStart');
        move(['fire'], 800, 640);
        release(['fire'], 800, 640);
        expect(changes).toHaveLength(1);
      });
    });

    it.each([false, true])('gives a group being resized its frame back (editable again before the release: %s)', (again) => {
      const { changes, setEditable } = renderSwitchable();
      change({ type: 'select', id: 'g', selected: true });
      const frames = () => flow.props.nodes.map((n) => n as unknown as { width?: number; height?: number }).map(({ width, height }) => [width, height]);
      const before = [places(), frames()];
      const corner = document.querySelector('[data-resize="handle-top-left"]')!;
      fireEvent.pointerDown(corner);
      const resize = (x: number, resizing: boolean) =>
        change(
          { type: 'position', id: 'g', position: { x, y: 0 } },
          { type: 'dimensions', id: 'g', resizing, setAttributes: true, dimensions: { width: 600 - x, height: 300 } },
        );
      resize(200, true);
      expect([places(), frames()]).not.toEqual(before);
      const { onResized } = node('g').data as GroupNodeData;
      setEditable(false);
      expect([places(), frames()]).toEqual(before);
      if (again) setEditable(true);
      resize(100, true);
      expect([places(), frames()]).toEqual(before);
      // The handle is gone, but React Flow still calls what it was given.
      act(() => onResized('g', { x: 100, y: 0, width: 500, height: 300 }));
      change({ type: 'dimensions', id: 'g', resizing: false, dimensions: { width: 500, height: 300 } });
      // What React Flow measures by itself still counts.
      change({ type: 'dimensions', id: 'fire', dimensions: { width: 120, height: 60 } });
      expect(node('fire').measured).toEqual({ width: 120, height: 60 });
      expect(node('g').measured).not.toEqual({ width: 500, height: 300 });
      expect(places()).toEqual(before[0]);
      expect(changes).toEqual([]);

      setEditable(true);
      const next = document.querySelector('[data-resize="handle-top-left"]')!;
      fireEvent.pointerDown(next);
      fireEvent.click(next);
      expect(changes).toHaveLength(1);
      expect(changes[0].groups[0]).toMatchObject({ x: 5, y: 6, width: 400, height: 300 });
    });
  });

  it('deletes only what was selected: a group leaves its cards behind', async () => {
    const { last } = renderBoard();
    const filtered = (await (flow.props.onBeforeDelete as Handler)({
      nodes: [
        { ...node('g'), selected: true },
        { ...node('thorn'), selected: false },
      ],
      edges: [
        { id: 'both', source: 'mira', target: 'thorn', selected: false },
        { id: 'forward', source: 'g', target: 'fire', selected: false },
        { id: 'line', source: 'fire', target: 'h', selected: true },
      ],
    })) as { nodes: { id: string }[]; edges: { id: string }[] };
    expect(filtered.nodes.map((n) => n.id)).toEqual(['g']);
    expect(filtered.edges.map((e) => e.id)).toEqual(['forward', 'line']);

    call('onDelete', {
      nodes: [node('g'), node('fire')],
      edges: [{ id: 'both' }],
    });
    const board = last();
    expect(board.groups.map((g) => g.id)).toEqual(['h']);
    expect(board.cards.map((c) => c.id)).toEqual(['mira', 'thorn', 'lost']);
    expect(board.cards.find((c) => c.id === 'thorn')).toMatchObject({
      groupId: null,
      x: 310,
      y: 50,
    });
    expect(board.arrows).toEqual([]);
  });

  it('frames the selected cards in a new group and opens it', async () => {
    const { last, user } = renderBoard();
    flow.measured.fire = { width: 100, height: 40 };
    flow.measured.mira = { width: 0 };
    call(
      'onNodesChange',
      new NodeChangeset([
        { type: 'select', id: 'fire', selected: true },
        { type: 'select', id: 'mira', selected: true },
        { type: 'select', id: 'g', selected: true },
      ]),
    );
    await user.click(screen.getByRole('button', { name: 'Raggruppa' }));
    const board = last();
    expect(board.groups).toHaveLength(3);
    expect(board.cards.find((c) => c.id === 'fire')?.groupId).toBe(board.groups[2].id);
    // The selection survives the rebuild that follows the change.
    expect(node('fire').selected).toBe(true);

    const dialog = screen.getByRole('dialog', { name: 'Gruppo' });
    await user.type(within(dialog).getByLabelText('Titolo'), 'Nemici');
    await user.click(within(dialog).getByRole('button', { name: 'Salva' }));
    expect(last().groups[2].title).toBe('Nemici');
  });

  it('edits and removes a group from its pencil, and resizes it', async () => {
    const { last, user } = renderBoard();
    call('onNodesChange', new NodeChangeset([{ type: 'select', id: 'g', selected: true }]));
    // Thorn is in the group, at (10, 50) from its corner at (300, 0).
    flow.measured.thorn = { width: 40, height: 40 };
    await user.click(document.querySelector('[data-resize="handle-top-left"]')!.firstElementChild!);
    expect(last().groups[0]).toMatchObject({
      x: 5,
      y: 6,
      width: 400,
      height: 300,
    });
    // Ticket #503 AC9, AC10: the corner moved, the card did not.
    expect(last().cards.find((c) => c.id === 'thorn')).toMatchObject({ groupId: 'g', x: 305, y: 44 });

    await user.click(screen.getAllByRole('button', { name: 'Modifica il gruppo' })[0]);
    await user.click(screen.getByRole('button', { name: 'Rimuovi il gruppo' }));
    expect(last().groups.map((g) => g.id)).toEqual(['h']);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('keeps its resize controls as they are when the board is drawn again, and saves on the newest board (ticket #525)', () => {
    const changes: Board[] = [];
    let setBoard: Dispatch<SetStateAction<Board>>;
    function Harness() {
      const [board, set] = useState(initial);
      setBoard = set;
      return (
        <MapBoard roomId="room-1" board={board} editable isMaster documents={documents} tags={[]} onChange={(next) => changes.push(next)} />
      );
    }
    renderWithProviders(<Harness />);
    call('onNodesChange', new NodeChangeset([{ type: 'select', id: 'g', selected: true }]));
    const handle = document.querySelector('[data-resize="handle-bottom-right"]')!;
    const setUp = flow.resizersSetUp;
    expect(setUp).toBeGreaterThan(0);
    fireEvent.pointerDown(handle);
    call('onNodesChange', new NodeChangeset([{ type: 'dimensions', id: 'g', resizing: true, setAttributes: true, dimensions: { width: 320, height: 310 } }]));
    // Another member's save arrives during the resize.
    act(() => setBoard((board) => ({ ...board, cards: board.cards.map((c) => (c.id === 'fire' ? { ...c, x: 77 } : c)) })));
    expect(flow.resizersSetUp).toBe(setUp);
    fireEvent.click(handle);
    expect(changes).toHaveLength(1);
    expect(changes[0].groups[0]).toMatchObject({ width: 400, height: 300 });
    expect(changes[0].cards.find((c) => c.id === 'fire')).toMatchObject({ x: 77 });
  });

  it('shows the image picked for a Document card, and its favorite again once unpicked', async () => {
    const images = [
      { id: 'a', url: 'http://img/a', isFavorite: true },
      { id: 'b', url: 'http://img/b', isFavorite: false },
    ];
    const docs = [{ ...documents[0], images }, documents[1]] as unknown as Document[];
    const { last, user } = renderBoard({ docs });

    await user.click(screen.getByRole('button', { name: 'Modifica la carta: Mira' }));
    await user.click(screen.getByRole('button', { name: 'Immagine 2' }));
    await user.click(screen.getByRole('button', { name: 'Salva' }));
    expect(last().cards[0]).toMatchObject({ imageId: 'b', document: { image: images[1] } });

    await user.click(screen.getByRole('button', { name: 'Modifica la carta: Mira' }));
    await user.click(screen.getByRole('button', { name: 'Immagine 1' }));
    await user.click(screen.getByRole('button', { name: 'Salva' }));
    expect(last().cards[0]).toMatchObject({ imageId: null, document: { image: images[0] } });
  });

  it('edits a Document card caption and takes a card off the map', async () => {
    const { last, user } = renderBoard();
    await user.click(screen.getByRole('button', { name: 'Modifica la carta: Mira' }));
    await user.type(screen.getByLabelText('Didascalia'), 'Neonata');
    await user.click(screen.getByRole('radio', { name: 'Fucsia' }));
    await user.click(screen.getByRole('button', { name: 'Salva' }));
    expect(last().cards[0]).toMatchObject({ caption: 'Neonata', color: 'purple', size: 'normal', masterOnly: false, text: null });

    await user.click(screen.getByRole('button', { name: 'Modifica la carta: Thorn' }));
    await user.click(screen.getByRole('button', { name: 'Togli dalla mappa' }));
    expect(last().cards.map((c) => c.id)).toEqual(['mira', 'fire', 'lost']);
    expect(last().arrows.map((a) => a.id)).toEqual(['line', 'forward']);
  });

  it('edits a text card', async () => {
    const { last, user } = renderBoard();
    await user.click(screen.getAllByRole('button', { name: 'Modifica il testo' })[0]);
    const text = screen.getByRole('textbox', { name: /Testo/ });
    await user.clear(text);
    await user.type(text, 'La notte');
    await user.click(screen.getByLabelText('Visibile solo ai Master'));
    await user.click(screen.getByRole('button', { name: 'Salva' }));
    expect(last().cards.find((c) => c.id === 'fire')).toMatchObject({ text: 'La notte', masterOnly: true, caption: null });
  });

  it('adds a text card and Documents at the center of the view', async () => {
    const { last, user } = renderBoard({ isMaster: false });
    await user.click(screen.getByRole('button', { name: 'Aggiungi testo' }));
    expect(screen.queryByLabelText('Visibile solo ai Master')).not.toBeInTheDocument();
    await user.type(screen.getByLabelText(/Testo/), 'Nuove idee');
    await user.click(screen.getByRole('button', { name: 'Aggiungi' }));
    expect(last().cards[4]).toMatchObject({
      text: 'Nuove idee',
      documentId: null,
    });

    await user.click(screen.getByRole('button', { name: 'Aggiungi Documenti' }));
    expect(screen.getByRole('checkbox', { name: 'Mira' })).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: 'Aldric' }));
    await user.click(screen.getByRole('button', { name: 'Aggiungi 1 Documento' }));
    expect(last().cards[5]).toMatchObject({
      documentId: 'doc-aldric',
      document: { name: 'Aldric' },
    });
  });

  it('closes a dialog without changing anything', async () => {
    const { changes, user } = renderBoard();
    await user.click(screen.getByRole('button', { name: 'Aggiungi testo' }));
    await user.keyboard('{Escape}');
    expect(changes).toEqual([]);
  });

  describe('the color legend (spec 68)', () => {
    const legend: LegendSetup = { mapId: 'map-1', meanings: { green: 'Alleato', red: 'Nemico' }, presetName: null };
    const faded = (id: string) => (flow.props.edges.find((edge) => edge.id === id)!.data as { faded: boolean }).faded;

    it('highlights the relations of a row, until the board is clicked or Esc pressed', async () => {
      const { user } = renderBoard({ legend });
      const row = screen.getByRole('listitem', { name: 'Verde: Alleato' });
      // Red has a meaning but no relation.
      expect(screen.getAllByRole('listitem')).toHaveLength(1);
      expect(faded('both')).toBe(false);
      await user.click(row);
      expect(faded('both')).toBe(false);
      expect(faded('line')).toBe(true);
      expect(screen.getByTestId('relation-line')).toHaveAttribute('opacity', '0.2');
      expect(screen.getByTestId('relation-both')).not.toHaveAttribute('opacity');
      await user.keyboard('a');
      expect(faded('line')).toBe(true);
      await user.keyboard('{Escape}');
      expect(faded('line')).toBe(false);
      await user.click(row);
      call('onPaneClick');
      expect(faded('line')).toBe(false);
    });

    // Ticket #506: the Legend lay on a handle of the selected relation.
    describe('gives way to the selected relation', () => {
      const pill = () => screen.queryByRole('button', { name: 'Legenda · 1' });
      const list = () => screen.queryByRole('list', { name: 'Legenda' });
      /** The legend's box on screen; the board's is at 20, 10. */
      const at = (box: { left: number; top: number; width: number; height: number }) =>
        vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
          const legendBox = this.children.length === 1 && this.querySelector(':scope > [aria-label="Legenda"]');
          return (legendBox ? box : { left: 20, top: 10, width: 1000, height: 700 }) as DOMRect;
        });
      beforeEach(() => {
        localStorage.clear();
        flow.internal.thorn = { internals: { positionAbsolute: { x: 300, y: 0 } }, measured: { width: 100, height: 50 } };
      });

      it('folds while it covers a handle, remembering nothing, and is whole again once the relation is closed', () => {
        const box = at({ left: 260, top: 40, width: 250, height: 150 });
        try {
          renderBoard({ legend });
          expect(list()).toBeInTheDocument();
          call('onEdgeClick', null, { id: 'both' });
          expect(pill()).toBeInTheDocument();
          expect(list()).not.toBeInTheDocument();
          expect(localStorage).toHaveLength(0);
          call('onPaneClick');
          expect(list()).toBeInTheDocument();
        } finally {
          box.mockRestore();
        }
      });

      it('opens from the chip when the member wants it, until the relation is closed', async () => {
        const box = at({ left: 260, top: 40, width: 250, height: 150 });
        try {
          const { user } = renderBoard({ legend });
          call('onEdgeClick', null, { id: 'both' });
          await user.click(pill()!);
          expect(list()).toBeInTheDocument();
          call('onPaneClick');
          call('onEdgeClick', null, { id: 'both' });
          expect(pill()).toBeInTheDocument();
        } finally {
          box.mockRestore();
        }
      });

      it('stays as it is away from the controls, and so does a legend the member folded', async () => {
        const box = at({ left: 700, top: 500, width: 250, height: 150 });
        try {
          const { user } = renderBoard({ legend });
          call('onEdgeClick', null, { id: 'both' });
          expect(list()).toBeInTheDocument();
          await user.click(screen.getByRole('button', { name: 'Chiudi legenda' }));
          expect(pill()).toBeInTheDocument();
          await user.click(pill()!);
          expect(list()).toBeInTheDocument();
        } finally {
          box.mockRestore();
        }
      });

      it('has nothing to give for a relation not laid out yet', () => {
        const box = at({ left: 260, top: 40, width: 250, height: 150 });
        flow.internal.thorn = undefined;
        try {
          renderBoard({ legend });
          call('onEdgeClick', null, { id: 'both' });
          expect(list()).toBeInTheDocument();
        } finally {
          box.mockRestore();
        }
      });
    });

    it('highlights nothing once no relation has the color, and tells the relation card what colors mean', async () => {
      const { user } = renderBoard({ legend });
      await user.click(screen.getByRole('listitem', { name: 'Verde: Alleato' }));
      call('onEdgeClick', null, { id: 'both' });
      expect(screen.getByText('In questa mappa: Alleato')).toBeInTheDocument();
      await user.click(screen.getByRole('radio', { name: 'Rosso' }));
      expect(screen.getByRole('radio', { name: 'Rosso' })).toHaveAttribute('title', 'Rosso: Nemico');
      expect(screen.getByRole('radio', { name: 'Azzurro' })).not.toHaveAttribute('title');
      expect(screen.getByText('In questa mappa: Nemico')).toBeInTheDocument();
      await user.click(screen.getByRole('radio', { name: 'Azzurro' }));
      expect(screen.getByText('Questo colore non ha ancora un significato nella legenda.')).toBeInTheDocument();
      expect(faded('line')).toBe(false);
    });
  });
});

// Ticket #501: undo, redo, alignment guides, align and distribute.
describe('MapBoard: undo, redo and alignment', () => {
  /** The board as the page gives it: every change goes through the history. */
  function renderHistory({ editable = true, start = initial } = {}) {
    const shown = { board: start, setBoard: (() => {}) as Dispatch<SetStateAction<Board>> };
    function Harness() {
      const [board, setBoard] = useState(start);
      const { change, history } = useBoardHistory(board, setBoard);
      // Read by the test after each render.
      // oxlint-disable-next-line react/immutability
      Object.assign(shown, { board, setBoard });
      return (
        <MapBoard
          roomId="room-1"
          board={board}
          editable={editable}
          isMaster
          documents={documents}
          tags={[]}
          onChange={change}
          history={history}
        />
      );
    }
    renderWithProviders(<Harness />);
    return { shown, user: userEvent.setup() };
  }
  const at = (board: Board, id: string) => {
    const { x, y } = board.cards.find((c) => c.id === id)!;
    return { x, y };
  };
  const drop = (id: string, x: number, y: number) =>
    call('onNodeDragStop', null, null, [{ ...node(id), position: { x, y } }]);
  const press = (key: string, init: object = {}, target: Element | Window = window) =>
    fireEvent.keyDown(target, { key, ctrlKey: true, ...init });
  const undoButton = () => screen.getByRole('button', { name: "Annulla l'ultima modifica" });
  const redoButton = () => screen.getByRole('button', { name: 'Ripeti la modifica' });

  it('moves a card back and again, by key and by button (AC1, AC3)', async () => {
    const { shown, user } = renderHistory();
    expect(undoButton()).toBeDisabled();
    expect(redoButton()).toBeDisabled();
    // With nothing to undo the key does nothing.
    press('z');
    drop('fire', 700, 40);
    expect(at(shown.board, 'fire')).toEqual({ x: 700, y: 40 });
    press('z');
    expect(at(shown.board, 'fire')).toEqual({ x: 0, y: 0 });
    press('Z', { shiftKey: true });
    expect(at(shown.board, 'fire')).toEqual({ x: 700, y: 40 });
    press('z');
    press('y');
    expect(at(shown.board, 'fire')).toEqual({ x: 700, y: 40 });
    await user.click(undoButton());
    expect(at(shown.board, 'fire')).toEqual({ x: 0, y: 0 });
    expect(undoButton()).toBeDisabled();
    await user.click(redoButton());
    expect(at(shown.board, 'fire')).toEqual({ x: 700, y: 40 });
    expect(redoButton()).toBeDisabled();
  });

  it('brings a deleted card back with its relations, and a relation without opening its card (AC2)', async () => {
    const { shown } = renderHistory();
    const mira = node('mira');
    await act(async () => {
      await (flow.props.onDelete as Handler)({ nodes: [mira], edges: flow.props.edges.filter((e) => e.source === 'mira') });
    });
    expect(shown.board.arrows.map((arrow) => arrow.id)).toEqual(['line', 'forward']);
    press('z');
    expect(shown.board.cards).toHaveLength(4);
    expect(shown.board.arrows).toHaveLength(3);

    call('onConnect', { source: 'mira', target: 'fire' });
    expect(screen.getByRole('dialog', { name: 'Relazione' })).toBeInTheDocument();
    press('z');
    expect(shown.board.arrows).toHaveLength(3);
    press('y');
    expect(shown.board.arrows).toHaveLength(4);
    expect(screen.queryByRole('dialog', { name: 'Relazione' })).toBeNull();
  });

  it("keeps another member's change, and a card they deleted stays deleted (AC5, AC6)", () => {
    const { shown } = renderHistory();
    drop('fire', 700, 40);
    act(() => shown.setBoard((now) => ({ ...now, cards: now.cards.map((c) => (c.id === 'mira' ? { ...c, x: 55 } : c)) })));
    press('z');
    expect(at(shown.board, 'fire')).toEqual({ x: 0, y: 0 });
    expect(at(shown.board, 'mira')).toEqual({ x: 55, y: 0 });

    drop('fire', 700, 40);
    act(() => shown.setBoard((now) => ({ ...now, cards: now.cards.filter((c) => c.id !== 'fire') })));
    expect(undoButton()).toBeDisabled();
    press('z');
    expect(shown.board.cards.map((c) => c.id)).not.toContain('fire');
  });

  it('leaves the keys to a text field, and undoes a label typed in one go at once (AC8)', async () => {
    const { shown, user } = renderHistory();
    call('onEdgeClick', null, { id: 'forward' });
    const label = screen.getByRole('textbox', { name: 'Etichetta' });
    await user.type(label, 'odia');
    press('z', {}, label);
    expect(shown.board.arrows[2].label).toBe('odia');
    // Outside the field the keys are the board's again.
    press('z');
    expect(shown.board.arrows[2].label).toBeNull();
    expect(undoButton()).toBeDisabled();
  });

  it('gives neither buttons nor keys to who cannot edit (AC9)', () => {
    const { shown } = renderHistory({ editable: false });
    expect(screen.queryByRole('button', { name: "Annulla l'ultima modifica" })).toBeNull();
    const event = new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(shown.board).toBe(initial);
  });

  describe('guides', () => {
    beforeEach(() => {
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(-1000, -1000, 4000, 3000));
      flow.measured = {
        mira: { width: 160, height: 100 },
        fire: { width: 100, height: 50 },
        thorn: { width: 100, height: 60 },
        lost: { width: 100, height: 50 },
      };
    });
    afterEach(() => {
      vi.restoreAllMocks();
    });
    const start: Board = {
      ...initial,
      cards: initial.cards.map((c) => (c.id === 'lost' ? { ...c, x: 9000, y: 9000 } : c)),
    };
    const drag = (dragged: object[], altKey = false) => call('onNodeDrag', { altKey }, dragged[0], dragged);
    const guides = () => [...document.querySelectorAll('[data-guide]')].map((line) => line.getAttribute('data-guide'));

    it('snaps a dragged card to another and drops it there, in one undo (AC10)', () => {
      const { shown } = renderHistory({ start });
      const raw = { ...node('fire'), position: { x: 4, y: 500 } };
      call('onNodeDragStart');
      drag([raw]);
      expect(guides()).toEqual(['x']);
      expect(node('fire')).toMatchObject({ position: { x: 0, y: 500 } });
      // Mid drag the keys wait.
      press('z');
      call('onNodeDragStop', null, raw, [raw]);
      call('onSelectionDragStop', null, [raw]);
      expect(at(shown.board, 'fire')).toEqual({ x: 0, y: 500 });
      expect(guides()).toEqual([]);
      press('z');
      expect(at(shown.board, 'fire')).toEqual({ x: 0, y: 0 });
      expect(undoButton()).toBeDisabled();
    });

    it('draws a level line for a top edge, a pixel thick at any zoom', () => {
      flow.zoom = 0.5;
      flow.measured.fire = { width: 100, height: 200 };
      renderHistory({ start });
      call('onNodeDragStart');
      // Mira's top is at 0, from 0 to 160: 10 board units are 5 pixels here.
      drag([{ ...node('fire'), position: { x: 700, y: 10 } }]);
      expect(guides()).toEqual(['y']);
      expect(document.querySelector('[data-guide]')).toHaveStyle({ left: '-24px', top: '-1px', width: '848px', height: '2px' });
    });

    it('does neither with Alt held (AC11), nor for a card out of view', () => {
      const { shown } = renderHistory({ start });
      const raw = { ...node('fire'), position: { x: 4, y: 500 } };
      call('onNodeDragStart');
      drag([raw], true);
      expect(guides()).toEqual([]);
      call('onNodeDragStop', null, raw, [raw]);
      expect(at(shown.board, 'fire')).toEqual({ x: 4, y: 500 });
      drag([{ ...node('fire'), position: { x: 9004, y: 700 } }]);
      expect(guides()).toEqual([]);
    });

    it('snaps a group by its frame, its own cards left out and moved with it', () => {
      const { shown } = renderHistory({ start });
      // The frame's left edge near Mira's right one (160).
      const frame = { ...node('g'), position: { x: 163, y: 700 } };
      const inside = node('thorn');
      call('onNodeDragStart');
      drag([frame, inside]);
      expect(guides()).toEqual(['x']);
      call('onNodeDragStop', null, frame, [frame, inside]);
      expect(shown.board.groups[0]).toMatchObject({ x: 160, y: 700 });
      expect(at(shown.board, 'thorn')).toEqual({ x: 10, y: 50 });
    });

    it('takes the guides off when a drag is given up', () => {
      renderHistory({ start });
      const raw = { ...node('fire'), position: { x: 4, y: 500 } };
      call('onNodeDragStart');
      drag([raw]);
      call('onNodesChange', new NodeChangeset([{ type: 'position', id: 'fire', position: raw.position, dragging: false }]));
      expect(guides()).toEqual([]);
    });

    it('leaves a mention map as it was', () => {
      renderBoard({ mode: 'mention' });
      drag([{ ...node('fire'), position: { x: 4, y: 500 } }]);
      expect(guides()).toEqual([]);
      expect(node('fire')).toMatchObject({ position: { x: 0, y: 0 } });
      expect(screen.queryByRole('button', { name: 'Allinea' })).toBeNull();
    });
  });

  describe('the arrow keys (ticket #525)', () => {
    /** What React Flow says of a press: the new place of what is selected, and no drag. */
    const moveByKeys = (...moved: [string, number, number][]) =>
      call(
        'onNodesChange',
        new NodeChangeset(moved.map(([id, x, y]) => ({ type: 'position' as const, id, position: { x, y }, dragging: false }))),
      );

    it('saves a move by keys, five presses in a row being one step to undo (AC3, AC5)', () => {
      const { shown } = renderHistory();
      for (const x of [5, 10, 15, 20, 25]) moveByKeys(['fire', x, 0]);
      expect(at(shown.board, 'fire')).toEqual({ x: 25, y: 0 });
      press('z');
      expect(at(shown.board, 'fire')).toEqual({ x: 0, y: 0 });
      expect(undoButton()).toBeDisabled();
      press('y');
      expect(at(shown.board, 'fire')).toEqual({ x: 25, y: 0 });
    });

    it('begins another step for other cards, after a press on the board and after an undo', () => {
      const { shown } = renderHistory();
      moveByKeys(['fire', 5, 0]);
      moveByKeys(['fire', 10, 0], ['mira', 5, 0]);
      fireEvent.pointerDown(screen.getByTestId('flow'));
      moveByKeys(['fire', 15, 0], ['mira', 10, 0]);
      press('z');
      expect(at(shown.board, 'fire')).toEqual({ x: 10, y: 0 });
      moveByKeys(['fire', 10, 5], ['mira', 5, 5]);
      press('z');
      expect(at(shown.board, 'fire')).toEqual({ x: 10, y: 0 });
      press('z');
      expect(at(shown.board, 'fire')).toEqual({ x: 5, y: 0 });
      press('z');
      expect(at(shown.board, 'fire')).toEqual({ x: 0, y: 0 });
      expect(undoButton()).toBeDisabled();
    });

    it('moves a group with its cards, and lets a card into a group or out of it (AC4, AC6)', () => {
      const { shown } = renderHistory();
      moveByKeys(['g', 305, 0]);
      expect(shown.board.groups[0]).toMatchObject({ x: 305, y: 0 });
      expect(at(shown.board, 'thorn')).toEqual({ x: 10, y: 50 });
      const groupOf = (id: string) => shown.board.cards.find((c) => c.id === id)!.groupId;
      moveByKeys(['fire', 310, 20]);
      expect([groupOf('fire'), at(shown.board, 'fire')]).toEqual(['g', { x: 5, y: 20 }]);
      moveByKeys(['thorn', 10, 900]);
      expect([groupOf('thorn'), at(shown.board, 'thorn')]).toEqual([null, { x: 315, y: 900 }]);
    });

    it('saves a move by keys on a mention map (AC4)', () => {
      const { changes } = renderBoard({ mode: 'mention' });
      moveByKeys(['mira', 0, 5]);
      expect(changes).toHaveLength(1);
      expect(changes[0].cards[0]).toMatchObject({ id: 'mira', x: 0, y: 5 });
    });

    it('keeps the arrow keys from the cards while one is dragged, and only then', () => {
      renderHistory();
      const heard = vi.fn();
      const flowBox = screen.getByTestId('flow');
      const key = (name: string) => fireEvent.keyDown(flowBox, { key: name });
      const listen = (event: Event) => heard((event as KeyboardEvent).key, event.defaultPrevented);
      window.addEventListener('keydown', listen);
      call('onNodeDragStart');
      key('ArrowLeft');
      key('a');
      call('onNodeDragStop', null, node('fire'), [node('fire')]);
      key('ArrowLeft');
      window.removeEventListener('keydown', listen);
      // Held back: React Flow never hears it, and the page does not scroll.
      expect(heard.mock.calls).toEqual([['a', false], ['ArrowLeft', false]]);
    });
  });

  it('gives a finger larger undo buttons', () => {
    const { matchMedia } = window;
    window.matchMedia = ((query: string) => ({ ...matchMedia(query), matches: query.includes('coarse') })) as typeof matchMedia;
    renderHistory();
    expect(undoButton().style.getPropertyValue('--ai-size')).toContain('2.75rem');
    window.matchMedia = matchMedia;
  });

  it('aligns two selected cards and distributes three, each in one undo (AC12, AC13)', async () => {
    const { shown, user } = renderHistory();
    const select = (...ids: string[]) =>
      call('onNodesChange', new NodeChangeset(ids.map((id) => ({ type: 'select' as const, id, selected: true }))));
    drop('fire', 0, 700);
    drop('mira', 50, 100);
    const align = () => screen.getByRole('button', { name: 'Allinea' });
    select('mira');
    expect(align()).toBeDisabled();
    select('fire');
    await user.click(align());
    expect(await screen.findByRole('menuitem', { name: 'Distribuisci in verticale' })).toBeDisabled();
    await user.click(screen.getByRole('menuitem', { name: 'A sinistra' }));
    expect(at(shown.board, 'mira')).toEqual({ x: 0, y: 100 });
    press('z');
    expect(at(shown.board, 'mira')).toEqual({ x: 50, y: 100 });

    select('lost');
    await user.click(align());
    await user.click(await screen.findByRole('menuitem', { name: 'Distribuisci in verticale' }));
    expect(at(shown.board, 'mira')).toEqual({ x: 50, y: 350 });
    press('z');
    expect(at(shown.board, 'mira')).toEqual({ x: 50, y: 100 });
  });
});

describe('MapBoard: the first view (ticket #554)', () => {
  // jsdom lays nothing out: the board and what it draws over the cards get the
  // boxes of the Demo map on a 1440x900 screen.
  const BOARD = { left: 33, top: 244, width: 1364, height: 639 };
  const DRAWN: Record<string, { left: number; top: number; width: number; height: number }> = {
    toolbar: { left: 48, top: 259, width: 568, height: 30 },
    hint: { left: 389, top: 829, width: 652, height: 39 },
    legend: { left: 1132, top: 716, width: 250, height: 152 },
    controls: { left: 48, top: 790, width: 26, height: 78 },
  };
  const px = (padding: { top: number; right: number; bottom: number; left: number }) => ({
    top: `${padding.top}px`,
    right: `${padding.right}px`,
    bottom: `${padding.bottom}px`,
    left: `${padding.left}px`,
  });
  const MARGIN = 12;
  const MASTER_FIT = px({ top: 45 + MARGIN, right: 265 + MARGIN, bottom: 54 + MARGIN, left: 41 + MARGIN });
  const LEGEND: LegendSetup = { mapId: 'map-1', meanings: { red: 'Nemici' }, presetName: null };

  /** The board's resize observers, to say the board changed size. */
  let resized: (() => void)[] = [];
  const resizeBoard = () => act(() => resized.forEach((tell) => tell()));
  const settle = () => act(async () => {});
  const board = () => screen.getByTestId('flow').parentElement!;

  /** A board that starts as `start` and is `initial` from the first `again()`, which draws it once more. */
  const renderFilling = (start: Board) => {
    function Filling() {
      const [shown, setShown] = useState({ board: start });
      return (
        <>
          <button onClick={() => setShown({ board: initial })}>ancora</button>
          <MapBoard
            roomId="room-1"
            board={shown.board}
            editable
            isMaster
            documents={[]}
            tags={[]}
            onChange={vi.fn()}
            legend={LEGEND}
          />
        </>
      );
    }
    renderWithProviders(<Filling />);
    return { again: () => fireEvent.click(screen.getByText('ancora')) };
  };

  beforeEach(() => {
    resized = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        private readonly tell: () => void;
        constructor(tell: () => void) {
          this.tell = tell;
        }
        observe(target: Element) {
          if (target === board()) resized.push(this.tell);
        }
        unobserve() {}
        disconnect() {
          resized = resized.filter((tell) => tell !== this.tell);
        }
      },
    );
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const fit = this.getAttribute('data-fit') ?? (this.classList.contains('react-flow__controls') ? 'controls' : null);
      const box = fit ? DRAWN[fit] : this === board() ? BOARD : { left: 0, top: 0, width: 0, height: 0 };
      return { ...box, x: box.left, y: box.top, right: box.left + box.width, bottom: box.top + box.height } as DOMRect;
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('opens fitted to the room the toolbar, the legend, the zoom controls and the help line leave', async () => {
    renderBoard({ legend: LEGEND });
    await settle();
    expect(flow.fits).toEqual([MASTER_FIT]);
  });

  it('opens a board that cannot be edited fitted beside its zoom controls alone', async () => {
    renderBoard({ editable: false });
    await settle();
    expect(flow.fits).toEqual([px({ top: MARGIN, right: MARGIN, bottom: MARGIN, left: 41 + MARGIN })]);
  });

  it('waits for the cards to be measured, and fits once: not again for a card added later', async () => {
    flow.initialized = false;
    const { again } = renderFilling(initial);
    await settle();
    expect(flow.fits).toEqual([]);
    flow.initialized = true;
    again();
    expect(flow.fits).toEqual([MASTER_FIT]);
    // A card just added is not measured at once.
    flow.initialized = false;
    again();
    flow.initialized = true;
    again();
    expect(flow.fits).toEqual([MASTER_FIT]);
  });

  it('gives the same view from the "fit view" control', async () => {
    renderBoard({ legend: LEGEND });
    await settle();
    flow.viewport = { x: 40, y: 0, zoom: 2 };
    fireEvent.click(screen.getByTestId('fit-view'));
    expect(flow.fits).toEqual([MASTER_FIT, MASTER_FIT]);
  });

  it('fits again when the board changes size, until the view is moved', async () => {
    flow.viewport = { x: 10, y: 20, zoom: 0.5 };
    renderBoard({ legend: LEGEND });
    // While the first fit is still going on.
    resizeBoard();
    expect(flow.fits).toHaveLength(2);
    await settle();
    resizeBoard();
    expect(flow.fits).toHaveLength(3);
    await settle();
    for (const moved of [
      { x: 11, y: 20, zoom: 0.5 },
      { x: 10, y: 21, zoom: 0.5 },
      { x: 10, y: 20, zoom: 0.6 },
    ]) {
      flow.viewport = moved;
      resizeBoard();
    }
    expect(flow.fits).toHaveLength(3);
    // The control fits the moved view again, and the board follows its size from there.
    fireEvent.click(screen.getByTestId('fit-view'));
    await settle();
    resizeBoard();
    expect(flow.fits).toHaveLength(5);
  });

  // QA on #554: the Demo's refused save put a message above the board after a
  // card was dropped, and the view was fitted again under the pointer.
  describe('once the board is changed by hand', () => {
    const user = userEvent.setup();
    const byHand: [string, () => unknown][] = [
      ['a card is dragged', () => call('onNodeDragStop', null, null, [{ ...node('fire'), position: { x: 700, y: 40 } }])],
      ['a group is dragged', () => call('onNodeDragStop', null, null, [{ ...node('g'), position: { x: 320, y: 0 } }])],
      ['a selection is dragged', () => call('onSelectionDragStop', null, [{ ...node('fire'), position: { x: 700, y: 40 } }])],
      [
        'a card is moved with the arrow keys',
        () =>
          call(
            'onNodesChange',
            new NodeChangeset([{ type: 'position' as const, id: 'fire', position: { x: 5, y: 0 }, dragging: false }]),
          ),
      ],
      [
        'a group is resized',
        async () => {
          call('onNodesChange', new NodeChangeset([{ type: 'select', id: 'g', selected: true }]));
          await user.click(document.querySelector('[data-resize="handle-top-left"]')!.firstElementChild!);
        },
      ],
      ['an arrow is drawn', () => call('onConnect', { source: 'fire', target: 'mira' })],
      [
        'a card is added',
        async () => {
          await user.click(screen.getByRole('button', { name: 'Aggiungi testo' }));
          await user.type(screen.getByLabelText(/Testo/), 'Nuove idee');
          await user.click(screen.getByRole('button', { name: 'Aggiungi' }));
        },
      ],
    ];

    it.each(byHand)('leaves the view alone when the board changes size after %s', async (_, change) => {
      const { changes } = renderBoard({ legend: LEGEND });
      await settle();
      await change();
      expect(changes).toHaveLength(1);
      resizeBoard();
      expect(flow.fits).toEqual([MASTER_FIT]);
    });

    it('follows the size of the board again from the "fit view" control, until the next change, an undo included', async () => {
      function Harness() {
        const [shown, setShown] = useState(initial);
        const { change, history } = useBoardHistory(shown, setShown);
        return (
          <MapBoard
            roomId="room-1"
            board={shown}
            editable
            isMaster
            documents={[]}
            tags={[]}
            onChange={change}
            history={history}
            legend={LEGEND}
          />
        );
      }
      renderWithProviders(<Harness />);
      await settle();
      call('onNodeDragStop', null, null, [{ ...node('fire'), position: { x: 700, y: 40 } }]);
      fireEvent.click(screen.getByTestId('fit-view'));
      await settle();
      resizeBoard();
      expect(flow.fits).toHaveLength(3);
      await settle();
      fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
      resizeBoard();
      expect(flow.fits).toHaveLength(3);
    });

    it('still follows it on a board that cannot be edited, whatever is dropped on it', async () => {
      const { changes } = renderBoard({ editable: false });
      await settle();
      call('onNodeDragStop', null, null, [{ ...node('fire'), position: { x: 700, y: 40 } }]);
      expect(changes).toEqual([]);
      resizeBoard();
      expect(flow.fits).toHaveLength(2);
    });
  });

  it('leaves the view of a map opened empty alone when its first card comes', async () => {
    flow.initialized = false;
    const { again } = renderFilling({ groups: [], cards: [], arrows: [] });
    flow.initialized = true;
    again();
    await settle();
    resizeBoard();
    expect(flow.fits).toEqual([]);
  });
});
