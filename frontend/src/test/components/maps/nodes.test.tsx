import { act, cleanup, createEvent, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DocumentCardNode } from '../../../components/maps/DocumentCardNode';
import { GroupNode } from '../../../components/maps/GroupNode';
import { MapArrow } from '../../../components/maps/MapArrow';
import { MapHandle } from '../../../components/maps/MapHandle';
import { DOUBLE_CLICK_TIME, recordPress } from '../../../hooks/usePressableSoon';
import { arrowCurve, colorValue, pointOnCurve } from '../../../lib/maps';
import { TextCardNode } from '../../../components/maps/TextCardNode';
import type { MapArrow as Arrow, MapCard, MapGroup } from '../../../types/map';
import { flow } from '../../xyflowMock';
import { renderWithProviders } from '../../utils';

vi.mock('@xyflow/react', async (original) => ({
  ...(await original<object>()),
  ...(await import('../../xyflowMock')).xyflowMock,
}));

const documentCard: MapCard = {
  id: 'card-1',
  documentId: 'doc-1',
  text: null,
  groupId: null,
  caption: null,
  imageId: null,
  size: 'normal',
  masterOnly: false,
  color: 'red',
  struck: false,
  x: 0,
  y: 0,
  document: {
    id: 'doc-1',
    name: 'Hoshino Mirai',
    subtitle: 'La Idol',
    image: null,
    tagIds: [],
  },
};

const textCard: MapCard = {
  ...documentCard,
  id: 'card-2',
  documentId: null,
  text: 'Sire\nignoto',
  document: null,
};

const group: MapGroup = {
  id: 'group-1',
  title: 'Avversari e nemici',
  color: 'default',
  struck: true,
  x: 0,
  y: 0,
  width: 300,
  height: 200,
};

// The node components only read these from React Flow's props.
function nodeProps<Props extends object>(id: string, data: unknown, selected = false) {
  return { id, data, selected } as unknown as Props;
}

beforeEach(() => {
  flow.reset();
});

function Where() {
  return <output data-testid="where">{useLocation().pathname}</output>;
}

describe('DocumentCardNode', () => {
  it('goes to the Document on a plain click on the name when no split pane follows the selection', async () => {
    renderWithProviders(
      <>
        <DocumentCardNode {...nodeProps<ComponentProps<typeof DocumentCardNode>>('card-1', { card: documentCard, roomId: 'room-1', editable: false, onEdit: vi.fn() })} />
        <Where />
      </>,
    );
    await userEvent.setup().click(screen.getByRole('link', { name: 'Hoshino Mirai' }));
    expect(screen.getByTestId('where')).toHaveTextContent('/rooms/room-1/documents/doc-1');
  });

  it('makes the name plain text, draggable and without a tooltip while a split pane follows the selection', async () => {
    const onSelect = vi.fn();
    renderWithProviders(
      <>
        <DocumentCardNode
          {...nodeProps<ComponentProps<typeof DocumentCardNode>>('card-1', {
            card: documentCard,
            roomId: 'room-1',
            editable: true,
            onEdit: vi.fn(),
            onSelect,
          })}
        />
        <Where />
      </>,
    );
    // The card's own click (MapBoard onNodeClick) opens the split pane: the name adds nothing.
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    const name = screen.getByText('Hoshino Mirai');
    expect(name.closest('.nodrag')).toBeNull();
    const user = userEvent.setup();
    await user.hover(name);
    await user.click(name);
    fireEvent.click(name, { ctrlKey: true });
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    expect(screen.queryByText('Apri in anteprima')).not.toBeInTheDocument();
    expect(screen.getByTestId('where')).toHaveTextContent('/');
    expect(screen.getByTestId('where')).not.toHaveTextContent('/rooms/room-1/documents/doc-1');
  });

  it('keeps the name and caption clear of the grip and the pencil while editing, and full width otherwise', () => {
    const { unmount } = renderWithProviders(
      <DocumentCardNode {...nodeProps<ComponentProps<typeof DocumentCardNode>>('card-1', { card: documentCard, roomId: 'room-1', editable: true, onEdit: vi.fn(), onSelect: vi.fn() })} />,
    );
    expect(screen.getByText('Hoshino Mirai').parentElement).toHaveStyle({ paddingLeft: '28px', paddingRight: '28px' });
    unmount();
    renderWithProviders(
      <DocumentCardNode {...nodeProps<ComponentProps<typeof DocumentCardNode>>('card-1', { card: documentCard, roomId: 'room-1', editable: false, onEdit: vi.fn(), onSelect: vi.fn() })} />,
    );
    expect(screen.getByText('Hoshino Mirai').parentElement).toHaveStyle({ paddingLeft: '8px', paddingRight: '8px' });
  });

  it('shows the name linking to the Document and the subtitle as caption', () => {
    renderWithProviders(
      <DocumentCardNode {...nodeProps<ComponentProps<typeof DocumentCardNode>>('card-1', { card: documentCard, roomId: 'room-1', editable: false, onEdit: vi.fn() })} />,
    );
    expect(screen.getByRole('link', { name: 'Hoshino Mirai' })).toHaveAttribute('href', '/rooms/room-1/documents/doc-1');
    expect(screen.getByText('La Idol')).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('prefers the map caption, shows the image, strikes and offers editing', async () => {
    const onEdit = vi.fn();
    const card = {
      ...documentCard,
      caption: 'Neonata',
      struck: true,
      document: {
        ...documentCard.document!,
        image: { id: 'i', url: 'http://img', smallUrl: 'http://img-small', isFavorite: true },
      },
    };
    const { container } = renderWithProviders(
      <DocumentCardNode {...nodeProps<ComponentProps<typeof DocumentCardNode>>('card-1', { card, roomId: 'room-1', editable: true, onEdit }, true)} />,
    );
    expect(screen.getByText('Neonata')).toBeInTheDocument();
    expect(screen.queryByText('La Idol')).not.toBeInTheDocument();
    expect(container.querySelector('img')).toHaveAttribute('src', 'http://img-small');

    await userEvent.click(screen.getByRole('button', { name: 'Modifica la carta: Hoshino Mirai' }));
    expect(onEdit).toHaveBeenCalledWith('card-1');
  });

  it('fades the image into the card, and draws no fade without one', () => {
    const withImage = {
      ...documentCard,
      document: {
        ...documentCard.document!,
        image: { id: 'i', url: 'http://img', isFavorite: true },
      },
    };
    const { unmount } = renderWithProviders(
      <DocumentCardNode
        {...nodeProps<ComponentProps<typeof DocumentCardNode>>('card-1', {
          card: withImage,
          roomId: 'room-1',
          editable: false,
          onEdit: vi.fn(),
        })}
      />,
    );
    expect(screen.getByTestId('map-card-fade')).toBeInTheDocument();
    unmount();
    renderWithProviders(
      <DocumentCardNode
        {...nodeProps<ComponentProps<typeof DocumentCardNode>>('card-1', {
          card: documentCard,
          roomId: 'room-1',
          editable: false,
          onEdit: vi.fn(),
        })}
      />,
    );
    expect(screen.queryByTestId('map-card-fade')).not.toBeInTheDocument();
  });

  it('shows no caption when there is neither a caption nor a subtitle', () => {
    const card = {
      ...documentCard,
      document: { ...documentCard.document!, subtitle: null },
    };
    renderWithProviders(
      <DocumentCardNode {...nodeProps<ComponentProps<typeof DocumentCardNode>>('card-1', { card, roomId: 'room-1', editable: false, onEdit: vi.fn() })} />,
    );
    expect(screen.getByText('Hoshino Mirai').parentElement?.children).toHaveLength(1);
  });
});

describe('TextCardNode', () => {
  it('shows the text, marks a Master-only card and offers editing', async () => {
    const onEdit = vi.fn();
    renderWithProviders(
      <TextCardNode
        {...nodeProps<ComponentProps<typeof TextCardNode>>(
          'card-2',
          {
            card: {
              ...textCard,
              masterOnly: true,
              struck: true,
              size: 'large',
            },
            editable: true,
            onEdit,
          },
          true,
        )}
      />,
    );
    expect(screen.getByText(/Sire/)).toBeInTheDocument();
    expect(screen.getByLabelText('Solo Master')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Modifica il testo' }));
    expect(onEdit).toHaveBeenCalledWith('card-2');
  });

  it('draws a title without a frame or edit button when read-only', () => {
    renderWithProviders(
      <TextCardNode {...nodeProps<ComponentProps<typeof TextCardNode>>('card-2', { card: { ...textCard, size: 'title' }, editable: false, onEdit: vi.fn() })} />,
    );
    expect(screen.queryByLabelText('Solo Master')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('GroupNode', () => {
  const controls = (which = '') => [...document.querySelectorAll<HTMLElement>(`[data-resize${which}]`)];
  const renderGroup = (selected = true, editable = true) =>
    renderWithProviders(
      <GroupNode
        {...nodeProps<ComponentProps<typeof GroupNode>>('group-1', { group, editable, onEdit: vi.fn(), onResizeStart: vi.fn(), onResized: vi.fn() }, selected)}
      />,
    );
  const onTouch = (run: () => void) => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      ...original(query),
      matches: query === '(pointer: coarse)',
    })) as typeof original;
    try {
      run();
    } finally {
      window.matchMedia = original;
    }
  };
  /** The grab area of a side line, across it, and the thickness of the line drawn in it. */
  const lineSizes = (position: string) => {
    const [control] = controls(`="line-${position}"`);
    const upright = position === 'left' || position === 'right';
    const drawn = control.firstElementChild as HTMLElement;
    return upright ? [control.style.width, drawn.style.width] : [control.style.height, drawn.style.height];
  };
  const cornerGrab = (position: string) => {
    const area = controls(`="handle-${position}"`)[0].firstElementChild as HTMLElement;
    return [area.style.width, area.style.height];
  };

  it('shows its title and, while editing, its resize and edit controls', async () => {
    const onEdit = vi.fn();
    const onResizeStart = vi.fn();
    const onResized = vi.fn();
    renderWithProviders(
      <GroupNode {...nodeProps<ComponentProps<typeof GroupNode>>('group-1', { group, editable: true, onEdit, onResizeStart, onResized }, true)} />,
    );
    expect(screen.getByText('Avversari e nemici')).toBeInTheDocument();
    for (const control of controls()) {
      fireEvent.pointerDown(control);
      fireEvent.click(control);
    }
    expect(onResizeStart).toHaveBeenCalledTimes(9);
    expect(onResized).toHaveBeenCalledTimes(9);
    expect(onResized).toHaveBeenCalledWith('group-1', {
      x: 5,
      y: 6,
      width: 400,
      height: 300,
    });
    await userEvent.click(screen.getByRole('button', { name: 'Modifica il gruppo' }));
    expect(onEdit).toHaveBeenCalledWith('group-1');
  });

  // The group's box is under the relations (`zIndex: -1`), and nothing inside
  // it can be raised over them. This proves where the controls are put (in
  // the viewport's portal, over the group's box, above the relations'
  // z-index); that a click really reaches them is seen in the browser only.
  it('keeps its pencil and resize controls over the relations, in a frame on its box', () => {
    flow.internal['group-1'] = { internals: { positionAbsolute: { x: 40, y: 60 } }, measured: { width: 320, height: 200 } };
    renderWithProviders(
      <GroupNode
        {...nodeProps<ComponentProps<typeof GroupNode>>('group-1', { group, editable: true, onEdit: vi.fn(), onResizeStart: vi.fn(), onResized: vi.fn() }, true)}
      />,
    );
    const frame = screen.getByTestId('group-controls-group-1');
    expect(frame.parentElement).toHaveAttribute('data-testid', 'viewport-portal');
    expect(frame.style.transform).toBe('translate(40px, 60px)');
    expect([frame.style.width, frame.style.height]).toEqual(['320px', '200px']);
    // The frame lets the clicks through to the cards and relations under it; its controls take theirs.
    expect(frame.style.pointerEvents).toBe('none');
    expect(Number(frame.style.zIndex)).toBeGreaterThan(1001);
    const pencil = screen.getByRole('button', { name: 'Modifica il gruppo' });
    expect(frame).toContainElement(pencil);
    expect(pencil.style.pointerEvents).toBe('all');
    expect(controls()).toHaveLength(9);
    for (const control of controls()) {
      expect(frame).toContainElement(control);
      expect(control).toHaveAttribute('data-resizes', 'group-1');
    }
  });

  // Ticket #503 AC7, after QA: centred on the border, the grab areas reached
  // 22 px inside the frame on touch, over the group's cards and its title,
  // and at the smallest size over the group's own pencil. That a card near
  // the border really gets its press is seen in the browser.
  it('takes no press inside the frame: each grab area lies outside the border', () => {
    renderGroup();
    const pushedOut = (position: string) => controls(`="line-${position}"`).map((control) => control.style.transform);
    // React Flow puts a line's box at the border and centres it there: these put it wholly outside.
    expect(pushedOut('top')).toEqual(['translateY(-100%)']);
    expect(pushedOut('left')).toEqual(['translateX(-100%)']);
    expect(pushedOut('bottom')).toEqual(['none']);
    expect(pushedOut('right')).toEqual(['none', 'none']);
    for (const control of controls('^="line-"')) {
      expect(control.style.pointerEvents).toBe('all');
      // The line itself is drawn on the border, half of it inside: it takes no press.
      expect((control.firstElementChild as HTMLElement).style.pointerEvents).toBe('none');
    }
    const drawn = (position: string) => {
      const { top, right, bottom, left } = (controls(`="line-${position}"`)[0].firstElementChild as HTMLElement).style;
      return { top, right, bottom, left };
    };
    expect(drawn('top')).toEqual({ top: '', right: '0px', bottom: '0px', left: '0px' });
    expect(drawn('bottom')).toEqual({ top: '0px', right: '0px', bottom: '', left: '0px' });
    expect(drawn('left')).toEqual({ top: '0px', right: '0px', bottom: '0px', left: '' });
    expect(drawn('right')).toEqual({ top: '0px', right: '', bottom: '0px', left: '0px' });
    // A corner handle is centred on the corner: only its area outside the frame, away from the box, takes the press.
    const corner = (position: string) => {
      const [handle] = controls(`="handle-${position}"`);
      const { top, right, bottom, left, pointerEvents } = (handle.firstElementChild as HTMLElement).style;
      return { handle: handle.style.pointerEvents, area: pointerEvents, top, right, bottom, left };
    };
    const outside = { handle: 'none', area: 'all', top: '', right: '', bottom: '', left: '' };
    expect(corner('top-left')).toEqual({ ...outside, right: '50%', bottom: '50%' });
    expect(corner('top-right')).toEqual({ ...outside, left: '50%', bottom: '50%' });
    expect(corner('bottom-left')).toEqual({ ...outside, right: '50%', top: '50%' });
    expect(corner('bottom-right')).toEqual({ ...outside, left: '50%', top: '50%' });
  });

  it('shows its resize controls only while selected: four corners and four sides', () => {
    renderGroup(false);
    expect(controls()).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Modifica il gruppo' })).toBeInTheDocument();
  });

  // Ticket #503 AC1-AC3. The dot is in the group's box, under the controls'
  // frame: the right side line would cover its middle and take the drag meant
  // to draw a relation. That the dot really gets the press is seen in the
  // browser; this proves no resize control lies across it.
  it("leaves the connection dot free: the right side line stops above it and starts again below", () => {
    renderGroup();
    expect(controls().map((control) => control.dataset.resize)).toEqual([
      'line-top',
      'line-bottom',
      'line-left',
      'line-right',
      'line-right',
      'handle-top-left',
      'handle-top-right',
      'handle-bottom-left',
      'handle-bottom-right',
    ]);
    const [above, below] = controls('="line-right"');
    // The dot is 12 px high at the middle of the side: 6 px each way, and 2 px on screen more.
    expect([above.style.top, above.style.height]).toEqual(['0px', 'calc(50% - 8px)']);
    expect([below.style.top, below.style.height]).toEqual(['calc(50% + 8px)', 'calc(50% - 8px)']);
    for (const side of ['top', 'bottom', 'left']) {
      expect(controls(`="line-${side}"`)[0].style.top).toBe('');
    }
  });

  // The browser takes a press on a box up to a pixel outside it: at the
  // minimum zoom a margin of one board unit let the line take the dot's edge.
  it('keeps the right side line 2 px on screen away from the dot, whatever the zoom', () => {
    flow.zoom = 0.2;
    const { unmount } = renderGroup();
    // 2 px on screen are 10 board units at a fifth of the size.
    expect(controls('="line-right"').map((control) => control.style.height)).toEqual(['calc(50% - 16px)', 'calc(50% - 16px)']);
    expect(controls('="line-right"')[1].style.top).toBe('calc(50% + 16px)');
    unmount();
    flow.zoom = 4;
    renderGroup();
    // Never less than a board unit.
    expect(controls('="line-right"')[1].style.top).toBe('calc(50% + 7px)');
  });

  // Ticket #503 AC4: drawn in board units, the lines were thinner than a pixel below zoom 1.
  it('keeps each side line visible and 10 px wide to grab on screen, whatever the zoom', () => {
    renderGroup();
    for (const side of ['top', 'right', 'bottom', 'left']) expect(lineSizes(side)).toEqual(['10px', '1px']);
    expect(cornerGrab('top-left')).toEqual(['12px', '12px']);
  });

  it('widens the grab areas and thickens the lines in board units at the minimum zoom', () => {
    flow.zoom = 0.2;
    renderGroup();
    // 10 px and 1 px on screen are 50 and 5 board units at a fifth of the size.
    for (const side of ['top', 'right', 'bottom', 'left']) expect(lineSizes(side)).toEqual(['50px', '5px']);
    expect(controls('="line-right"').map((control) => control.style.width)).toEqual(['50px', '50px']);
    // React Flow already keeps a corner handle at its size on screen below zoom 1, and its grab area with it.
    expect(cornerGrab('bottom-right')).toEqual(['12px', '12px']);
  });

  it('narrows the grab areas in board units when zoomed in, the line staying as drawn', () => {
    flow.zoom = 2;
    renderGroup();
    for (const side of ['top', 'right', 'bottom', 'left']) expect(lineSizes(side)).toEqual(['5px', '1px']);
    expect(cornerGrab('top-right')).toEqual(['6px', '6px']);
  });

  // Ticket #503 AC5.
  it('gives each side line and corner handle 44 px to touch on a touch screen, whatever the zoom', () => {
    onTouch(() => {
      flow.zoom = 0.5;
      renderGroup();
      for (const side of ['top', 'right', 'bottom', 'left']) expect(lineSizes(side)).toEqual(['88px', '2px']);
      for (const corner of ['top-left', 'top-right', 'bottom-left', 'bottom-right']) {
        expect(cornerGrab(corner)).toEqual(['44px', '44px']);
      }
    });
    document.body.innerHTML = '';
    onTouch(() => {
      flow.zoom = 2;
      renderGroup();
      expect(lineSizes('left')).toEqual(['22px', '1px']);
      expect(cornerGrab('top-left')).toEqual(['22px', '22px']);
    });
  });

  it('has no controls until React Flow knows where it is', () => {
    flow.internal['group-1'] = undefined;
    renderWithProviders(
      <GroupNode
        {...nodeProps<ComponentProps<typeof GroupNode>>('group-1', { group, editable: true, onEdit: vi.fn(), onResizeStart: vi.fn(), onResized: vi.fn() })}
      />,
    );
    expect(screen.getByText('Avversari e nemici')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('shows an untitled colored group without controls when read-only', () => {
    renderWithProviders(
      <GroupNode
        {...nodeProps<ComponentProps<typeof GroupNode>>('group-1', { group: { ...group, title: null, color: 'blue' }, editable: false, onEdit: vi.fn(), onResizeStart: vi.fn(), onResized: vi.fn() })}
      />,
    );
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByText('Avversari e nemici')).not.toBeInTheDocument();
  });
});

describe('MapHandle', () => {
  it('turns the whole card into a drop target only while an arrow is drawn', () => {
    const { container, rerender } = renderWithProviders(<MapHandle id="card-1" visible={false} />);
    expect(container.querySelectorAll('[data-handle]')).toHaveLength(2);
    expect(container.querySelector<HTMLElement>('[data-handle="target"]')?.style.pointerEvents).toBe('none');
    flow.connecting = true;
    rerender(<MapHandle id="card-1" visible={false} />);
    expect(container.querySelector<HTMLElement>('[data-handle="target"]')?.style.pointerEvents).toBe('all');
  });

  it('keeps the arrow dot above the card image and text so it can be grabbed', () => {
    const { container } = renderWithProviders(<MapHandle id="card-1" visible />);
    expect(container.querySelector<HTMLElement>('[data-handle="source"]')?.style.zIndex).toBe('1');
  });

  // Ticket #500, QA finding A. A relation fixed to the right side of a group
  // ended on the group's dot and took the press meant to draw a new relation
  // (the group's box is under every relation); so did a relation React Flow
  // raises over a card. This proves where the pressed dot is put (in the
  // viewport's portal, on the dot of the card, above every relation); that a
  // drag from it really draws a relation is seen in the browser only.
  it('draws a second dot over the first, above every card and relation, which takes the press', () => {
    flow.internal['card-1'] = { internals: { positionAbsolute: { x: 40, y: 60 } }, measured: { width: 160, height: 35 } };
    const { container } = renderWithProviders(<MapHandle id="card-1" visible />);
    const frame = screen.getByTestId('dot-frame-card-1');
    expect(frame.parentElement).toHaveAttribute('data-testid', 'viewport-portal');
    // On the card's own box, so React Flow puts the dot at the middle of its right side.
    expect(frame.style.transform).toBe('translate(40px, 60px)');
    expect([frame.style.width, frame.style.height]).toEqual(['160px', '35px']);
    // Above a selected card in a selected group and a selected relation on it (1000 each).
    expect(Number(frame.style.zIndex)).toBeGreaterThan(3001);
    // The frame lets every press through to the card under it; only the dot takes its own.
    expect(frame.style.pointerEvents).toBe('none');
    const pressed = frame.querySelector<HTMLElement>('[data-handle="source"]')!;
    expect(pressed.style.pointerEvents).toBe('all');
    const measured = container.querySelector<HTMLElement>(':scope > [data-handle="source"]')!;
    expect([pressed.style.width, pressed.style.height]).toEqual([measured.style.width, measured.style.height]);
    expect(frame.children).toHaveLength(1);
  });

  // QA re-check finding 2: above every relation, the second dot was above
  // every card too, and showed through (and took the press on) a card lying on it.
  it('leaves the second dot out while another card lies on the dot, and puts it back when the card is gone', () => {
    const at = (x: number, y: number, z = 0) => ({
      type: 'textCard',
      internals: { z, positionAbsolute: { x, y } },
      measured: { width: 160, height: 35 },
    });
    // The dot of card-1 is at 200, 77; card-2, drawn after it, lies on it.
    flow.internal['card-1'] = at(40, 60);
    flow.internal['card-2'] = at(190, 70);
    const { container, rerender } = renderWithProviders(<MapHandle id="card-1" visible />);
    expect(screen.queryByTestId('dot-frame-card-1')).not.toBeInTheDocument();
    // The dot React Flow measures is still in the card, under the other one.
    expect(container.querySelector(':scope > [data-handle="source"]')).toBeVisible();

    flow.internal['card-2'] = at(400, 70);
    rerender(<MapHandle id="card-1" visible />);
    expect(screen.getByTestId('dot-frame-card-1')).toBeInTheDocument();

    // Back on the dot, but card-1 is selected and so drawn above it: the dot is card-1's to show.
    flow.internal['card-1'] = at(40, 60, 1000);
    flow.internal['card-2'] = at(190, 70);
    rerender(<MapHandle id="card-1" visible />);
    expect(screen.getByTestId('dot-frame-card-1')).toBeInTheDocument();
  });

  it('has no second dot where no relation can be drawn, nor before React Flow knows where the card is', () => {
    const { unmount } = renderWithProviders(<MapHandle id="card-1" visible={false} />);
    expect(screen.queryByTestId('dot-frame-card-1')).not.toBeInTheDocument();
    unmount();
    flow.internal['card-1'] = undefined;
    renderWithProviders(<MapHandle id="card-1" visible />);
    expect(screen.queryByTestId('dot-frame-card-1')).not.toBeInTheDocument();
  });

  it('gives every card, text and group that can be edited its dot above the relations, and none read-only', () => {
    const nodes = (editable: boolean) => (
      <>
        <DocumentCardNode {...nodeProps<ComponentProps<typeof DocumentCardNode>>('card-1', { card: documentCard, roomId: 'room-1', editable, onEdit: vi.fn() })} />
        <TextCardNode {...nodeProps<ComponentProps<typeof TextCardNode>>('card-2', { card: textCard, editable, onEdit: vi.fn() })} />
        <GroupNode {...nodeProps<ComponentProps<typeof GroupNode>>('group-1', { group, editable, onEdit: vi.fn(), onResizeStart: vi.fn(), onResized: vi.fn() })} />
      </>
    );
    const { unmount } = renderWithProviders(nodes(true));
    for (const id of ['card-1', 'card-2', 'group-1']) {
      expect(screen.getByTestId(`dot-frame-${id}`).querySelector('[data-handle="source"]')).toBeInTheDocument();
    }
    unmount();
    renderWithProviders(nodes(false));
    expect(screen.queryByTestId(/^dot-frame-/)).not.toBeInTheDocument();
  });

  it('has no dot above the relations on a mention map, whose cards draw none', () => {
    renderWithProviders(
      <DocumentCardNode {...nodeProps<ComponentProps<typeof DocumentCardNode>>('card-1', { card: documentCard, roomId: 'room-1', editable: true, connectable: false, onEdit: vi.fn() })} />,
    );
    expect(screen.queryByTestId('dot-frame-card-1')).not.toBeInTheDocument();
  });
});

describe('MapArrow', () => {
  const arrow: Arrow = {
    id: 'arrow-1',
    from: { cardId: 'a', groupId: null },
    to: { cardId: 'b', groupId: null },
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
    masterOnly: true,
  };

  const edgeClick = vi.fn();

  beforeEach(() => edgeClick.mockClear());

  function renderArrow(
    value: Arrow | undefined,
    editable = true,
    onEdit = vi.fn(),
    onMoveLabel = vi.fn(),
    extra: Record<string, unknown> = {},
  ) {
    flow.internal.b = {
      internals: { positionAbsolute: { x: 300, y: 0 } },
      measured: { width: 100, height: 50 },
    };
    const props = {
      id: 'arrow-1',
      source: 'a',
      target: 'b',
      data: value && {
        arrow: value,
        shift: 0,
        fan: { slot: 0, side: 1 },
        bend: null,
        selected: false,
        editable,
        onEdit,
        onBend: vi.fn(),
        onMoveLabel,
        onLabelEdit: vi.fn(),
        onLabelEditChange: vi.fn(),
        onLabelEditEnd: vi.fn(),
        fromName: 'Mira',
        toName: 'Thorn',
        onSigns: vi.fn(),
        onSide: vi.fn(),
        onEndKeys: vi.fn(),
        ...extra,
      },
    };
    // React Flow listens for clicks on the whole edge, and a label's click bubbles to it.
    renderWithProviders(
      <div onClick={edgeClick}>
        <MapArrow {...(props as unknown as ComponentProps<typeof MapArrow>)} />
      </div>,
    );
    return onEdit;
  }

  // A label of a two-way relation is read with the card it is towards (ticket #529).
  const labelButton = (name: string) =>
    screen.getByRole('button', { name: new RegExp(`^Modifica la relazione: ${name}(, verso (Mira|Thorn))?$`) });

  it('draws a two-way arrow as a curve edge to edge with a label near each end', async () => {
    // Open arrowheads: the line runs to both tips (a filled one hides its last pixels).
    const onEdit = renderArrow({ ...arrow, head: 'open', reverseHead: 'open' });
    expect(screen.getByTestId('path-arrow-1')).toHaveAttribute('d', 'M 100,49 Q 200,97 300,49');
    // Ticket #499: Master only is no longer a dashed line.
    expect(screen.getByTestId('path-arrow-1')).not.toHaveAttribute('stroke-dasharray');
    await userEvent.click(screen.getByRole('button', { name: 'Modifica la relazione: alleato, verso Mira' }));
    expect(onEdit).toHaveBeenCalledWith('arrow-1');
    expect(screen.getByText('alleata')).toBeInTheDocument();
  });

  it('slides a label along the arrow when it is dragged, without opening it', () => {
    const onEdit = vi.fn();
    const onMoveLabel = vi.fn();
    renderArrow({ ...arrow, direction: 'forward', reverseLabel: null }, true, onEdit, onMoveLabel);
    const button = labelButton('alleata');
    // The arrow curves from (100,49) through its control (200,97) to (300,49): a drop
    // at (250,60) is level with the point 75% along it, 7 px above the curve (ticket #506).
    fireEvent.pointerDown(button, { button: 0, pointerId: 1, clientX: 200, clientY: 25 });
    fireEvent.pointerMove(button, { pointerId: 1, clientX: 250, clientY: 60 });
    fireEvent.pointerUp(button, { pointerId: 1, clientX: 250, clientY: 60 });
    fireEvent.click(button);
    expect(onMoveLabel).toHaveBeenCalledWith('arrow-1', 'label', { position: 0.75, offset: -7, past: null });
    expect(onEdit).not.toHaveBeenCalled();
    expect(edgeClick).not.toHaveBeenCalled();
  });

  it('does not open a label after a drag even if the click comes late, and a cancelled drag moves nothing', () => {
    const onEdit = vi.fn();
    const onMoveLabel = vi.fn();
    renderArrow({ ...arrow, direction: 'forward', reverseLabel: null }, true, onEdit, onMoveLabel);
    const button = labelButton('alleata');
    fireEvent.pointerDown(button, { button: 0, pointerId: 1, clientX: 200, clientY: 25 });
    fireEvent.pointerMove(button, { pointerId: 1, clientX: 250, clientY: 60 });
    fireEvent.pointerUp(button, { pointerId: 1, clientX: 250, clientY: 60 });
    return new Promise<void>((resolve) =>
      setTimeout(() => {
        fireEvent.click(button);
        expect(onEdit).not.toHaveBeenCalled();
        fireEvent.pointerDown(button, { button: 0, pointerId: 1, clientX: 200, clientY: 25 });
        fireEvent.pointerMove(button, { pointerId: 1, clientX: 260, clientY: 60 });
        fireEvent.pointerCancel(button, { pointerId: 1 });
        fireEvent.pointerUp(button, { pointerId: 1 });
        expect(onMoveLabel).toHaveBeenCalledTimes(1);
        resolve();
      }, 10),
    );
  });

  it('keeps a label under the pointer past the end of its relation, while it is dragged and once dropped (ticket #519)', () => {
    const onMoveLabel = vi.fn();
    const oneWay: Arrow = { ...arrow, direction: 'forward', reverseLabel: null };
    renderArrow(oneWay, true, vi.fn(), onMoveLabel);
    const button = labelButton('alleata');
    // The arrow ends at (300,49): the pointer goes 180 px on past it and 60 px below.
    fireEvent.pointerDown(button, { button: 0, pointerId: 1, clientX: 200, clientY: 25 });
    fireEvent.pointerMove(button, { pointerId: 1, clientX: 480, clientY: 109 });
    expect(button.style.transform).toContain('translate(480px, 109px)');
    fireEvent.pointerUp(button, { pointerId: 1, clientX: 480, clientY: 109 });
    expect(onMoveLabel).toHaveBeenCalledWith('arrow-1', 'label', { position: 1, offset: 60, past: 180 });
    cleanup();
    renderArrow({ ...oneWay, labelPosition: 1, labelOffset: 60, labelPast: 180 });
    expect(labelButton('alleata').style.transform).toContain('translate(480px, 109px)');
    // Above the card it may lie on, which would hide it; a label anywhere else is not.
    expect(labelButton('alleata').style.zIndex).toBe('1');
    // Its leader line reaches the relation's end.
    const line = screen.getByTestId('leader-arrow-1-label').querySelector('line')!;
    expect(Number(line.getAttribute('x1'))).toBeCloseTo(300, 0);
    cleanup();
    renderArrow({ ...oneWay, labelPosition: 1, labelOffset: 60 });
    expect(labelButton('alleata').style.zIndex).toBe('0');
  });

  it('ignores moves without a press and presses with another button', () => {
    const onEdit = vi.fn();
    const onMoveLabel = vi.fn();
    renderArrow({ ...arrow, direction: 'forward', reverseLabel: null }, true, onEdit, onMoveLabel);
    const button = labelButton('alleata');
    fireEvent.pointerMove(button, { pointerId: 1, clientX: 250, clientY: 60 });
    fireEvent.pointerDown(button, { button: 2, pointerId: 1, clientX: 200, clientY: 25 });
    fireEvent.pointerMove(button, { pointerId: 1, clientX: 250, clientY: 60 });
    fireEvent.pointerUp(button, { pointerId: 1 });
    // A jitter of a pixel or two is still a click, not a drag.
    fireEvent.pointerDown(button, { button: 0, pointerId: 1, clientX: 200, clientY: 25 });
    fireEvent.pointerMove(button, { pointerId: 1, clientX: 201, clientY: 26 });
    fireEvent.pointerUp(button, { pointerId: 1 });
    expect(onMoveLabel).not.toHaveBeenCalled();
  });

  it('keeps a dragged label where it was dropped, and a press that does not move is a click', async () => {
    const onEdit = vi.fn();
    const onMoveLabel = vi.fn();
    renderArrow({ ...arrow, labelPosition: 0.9, labelOffset: -20 }, true, onEdit, onMoveLabel);
    const button = labelButton('alleata');
    // 90% along the curve (280, 57.64) and 20px to its left, which is up here.
    expect(button.style.transform).toMatch(/translate\(280px, 37\.6\d*px\)/);
    await userEvent.click(button);
    expect(onEdit).toHaveBeenCalledWith('arrow-1');
    expect(onMoveLabel).not.toHaveBeenCalled();
  });

  it('keeps a label saved with a place but no distance on the arrow', () => {
    renderArrow({ ...arrow, labelPosition: 0.9, labelOffset: null });
    expect(labelButton('alleata').style.transform).toMatch(/translate\(280px, 57\.6\d*px\)/);
  });

  it('puts a one-way label in the middle and none when there is none', () => {
    renderArrow({
      ...arrow,
      direction: 'forward',
      masterOnly: false,
      reverseLabel: null,
    });
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.getByTestId('path-arrow-1')).not.toHaveAttribute('stroke-dasharray');
  });

  it('draws a two-way arrow without labels, and a read-only label is not a control', () => {
    renderArrow({ ...arrow, label: null, reverseLabel: null });
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  // Ticket #521: the board pans from a label it cannot move, so the label must let every press through.
  it('has read-only labels that are text, stay where they are when dragged and leave the press to the board', () => {
    const onEdit = vi.fn();
    const onMoveLabel = vi.fn();
    const press = vi.fn();
    const pastEnd: Arrow = { ...arrow, reverseLabelPosition: 0, reverseLabelOffset: 60, reverseLabelPast: 180 };
    renderArrow(pastEnd, false, onEdit, onMoveLabel);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    document.addEventListener('mousedown', press);
    for (const text of ['alleata', 'alleato']) {
      const label = screen.getByText(text).parentElement!;
      const before = label.style.transform;
      expect(before).toContain('translate(');
      expect(label.closest('.nopan')).toBeNull();
      expect(label.style.cursor).toBe('default');
      fireEvent.pointerDown(label, { button: 0, pointerId: 1, clientX: 200, clientY: 25 });
      fireEvent.mouseDown(label, { button: 0, clientX: 200, clientY: 25 });
      fireEvent.pointerMove(label, { pointerId: 1, clientX: 250, clientY: 60 });
      expect(label.style.transform).toBe(before);
      fireEvent.pointerUp(label, { pointerId: 1, clientX: 250, clientY: 60 });
      fireEvent.click(label);
      fireEvent.doubleClick(label);
      expect(label.style.transform).toBe(before);
    }
    document.removeEventListener('mousedown', press);
    expect(press).toHaveBeenCalledTimes(2);
    expect(onMoveLabel).not.toHaveBeenCalled();
    expect(onEdit).not.toHaveBeenCalled();
    expect(edgeClick).not.toHaveBeenCalled();
  });

  describe('bend handle (spec 67)', () => {
    const handle = () => screen.getByRole('button', { name: 'Piega la relazione' });
    // Nothing on the middle of the curve, and open arrowheads so the line is the whole curve.
    const noLabel: Arrow = {
      ...arrow,
      label: null,
      reverseLabel: null,
      masterOnly: false,
      head: 'open',
      reverseHead: 'open',
    };

    it('draws an arrow with its own bend instead of the automatic curve, and the handle sits on its middle', () => {
      renderArrow(noLabel, true, vi.fn(), vi.fn(), { bend: 60, selected: true });
      // The control point is 120 to the right of the line between the centers (y 25).
      expect(screen.getByTestId('path-arrow-1').getAttribute('d')).toMatch(/Q 200,145 /);
      expect(handle().style.transform).toMatch(/translate\(200px, \d+(\.\d+)?px\)$/);
    });

    it('moves the handle past a label that sits on the middle, and bends through it there (ticket #499)', () => {
      const onBend = vi.fn();
      renderArrow({ ...noLabel, direction: 'forward', label: 'alleata' }, true, vi.fn(), vi.fn(), {
        selected: true,
        onBend,
      });
      // The label is on the middle (x 200): the handle is on the curve past its right edge.
      const [, x, y] = handle().style.transform.match(/translate\((\d+(?:\.\d+)?)px, (\d+(?:\.\d+)?)px\)$/)!;
      expect(Number(x)).toBeGreaterThan(200 + 35);
      expect(Number(x)).toBeLessThan(290);
      // Dragged 40 px down, the curve passes under the pointer at the handle's own place.
      fireEvent.pointerDown(handle(), { button: 0, pointerId: 1, clientX: Number(x), clientY: Number(y) });
      fireEvent.pointerMove(handle(), { pointerId: 1, buttons: 1, clientX: Number(x), clientY: Number(y) + 40 });
      const [, movedY] = handle().style.transform.match(/translate\(\d+(?:\.\d+)?px, (\d+(?:\.\d+)?)px\)$/)!;
      expect(Math.abs(Number(movedY) - (Number(y) + 40))).toBeLessThanOrEqual(2);
      fireEvent.pointerUp(handle(), { pointerId: 1 });
      expect(onBend).toHaveBeenCalledTimes(1);
    });

    it('saves nothing when the handle is pressed and let go without moving', () => {
      const onBend = vi.fn();
      renderArrow(noLabel, true, vi.fn(), vi.fn(), { selected: true, onBend });
      fireEvent.pointerDown(handle(), { button: 0, pointerId: 1, clientX: 200, clientY: 73 });
      fireEvent.pointerUp(handle(), { pointerId: 1 });
      expect(onBend).not.toHaveBeenCalled();
    });

    it('flips the bend on the fan side of a line drawn the other way round', () => {
      renderArrow(noLabel, true, vi.fn(), vi.fn(), { bend: 60, fan: { slot: 0, side: -1 } });
      expect(screen.getByTestId('path-arrow-1').getAttribute('d')).toMatch(/Q 200,-95 /);
    });

    it('has a bigger handle and a wider line to touch on a touch screen (AC16)', () => {
      const original = window.matchMedia;
      window.matchMedia = ((query: string) => ({
        ...original(query),
        matches: query === '(pointer: coarse)',
      })) as typeof original;
      try {
        renderArrow(noLabel, true, vi.fn(), vi.fn(), { selected: true });
        expect(handle().style.width).toBe('44px');
        expect((handle().firstElementChild as HTMLElement).style.width).toBe('20px');
        expect(screen.getByTestId('path-arrow-1')).toHaveAttribute('data-interaction-width', '32');
      } finally {
        window.matchMedia = original;
      }
    });

    it('keeps the touch areas of the handle and of the line at their size on screen whatever the zoom', () => {
      const original = window.matchMedia;
      window.matchMedia = ((query: string) => ({
        ...original(query),
        matches: query === '(pointer: coarse)',
      })) as typeof original;
      flow.zoom = 0.5;
      try {
        renderArrow(noLabel, true, vi.fn(), vi.fn(), { selected: true });
        // 44 px on screen is 88 board units at half the zoom; so is the dot (ticket #506).
        expect([handle().style.width, handle().style.height]).toEqual(['88px', '88px']);
        expect((handle().firstElementChild as HTMLElement).style.width).toBe('40px');
        expect(screen.getByTestId('path-arrow-1')).toHaveAttribute('data-interaction-width', '64');
      } finally {
        window.matchMedia = original;
        flow.zoom = 1;
      }
    });

    it('keeps the pointer areas at their size on screen with a mouse too', () => {
      flow.zoom = 2;
      try {
        renderArrow(noLabel, true, vi.fn(), vi.fn(), { selected: true });
        expect(handle().style.width).toBe('14px');
        expect(screen.getByTestId('path-arrow-1')).toHaveAttribute('data-interaction-width', '8');
      } finally {
        flow.zoom = 1;
      }
    });

    it('shows the handle only on the selected arrow', () => {
      renderArrow(noLabel, true);
      expect(screen.queryByRole('button', { name: 'Piega la relazione' })).not.toBeInTheDocument();
    });

    it('does not show it on a board that cannot be edited', () => {
      renderArrow(noLabel, false, vi.fn(), vi.fn(), { selected: true });
      expect(screen.queryByRole('button', { name: 'Piega la relazione' })).not.toBeInTheDocument();
    });

    it('follows the pointer while dragged and saves the bend on drop, away from a plain lane', () => {
      const onBend = vi.fn();
      renderArrow(noLabel, true, vi.fn(), vi.fn(), { selected: true, onBend, shift: 7 });
      fireEvent.pointerDown(handle(), { button: 0, pointerId: 1, clientX: 200, clientY: 25 });
      fireEvent.pointerMove(handle(), { pointerId: 1, buttons: 1, clientX: 200, clientY: 85 });
      fireEvent.pointerUp(handle(), { pointerId: 1 });
      // The curve's middle lands under the pointer: 60 to the right of the
      // line, less the lane's 7 (the ends are clipped to the cards, so the
      // bend itself is a little more).
      const [[, bend]] = onBend.mock.calls.map((call) => call as [string, number]);
      const a = { x: 0, y: 0, width: 100, height: 50 };
      const b = { x: 300, y: 0, width: 100, height: 50 };
      const middle = pointOnCurve(arrowCurve(a, b, bend), 0.5);
      expect(Math.abs(middle.y - 25 - 53)).toBeLessThanOrEqual(1);
    });

    it('ignores moves without a press, other buttons and a cancelled drag', () => {
      const onBend = vi.fn();
      renderArrow(noLabel, true, vi.fn(), vi.fn(), { selected: true, onBend });
      fireEvent.pointerMove(handle(), { pointerId: 1, buttons: 0, clientX: 200, clientY: 85 });
      fireEvent.pointerUp(handle(), { pointerId: 1 });
      fireEvent.pointerDown(handle(), { button: 2, pointerId: 1 });
      fireEvent.pointerUp(handle(), { pointerId: 1 });
      fireEvent.pointerDown(handle(), { button: 0, pointerId: 1, clientX: 200, clientY: 25 });
      fireEvent.pointerCancel(handle(), { pointerId: 1 });
      fireEvent.pointerUp(handle(), { pointerId: 1 });
      expect(onBend).not.toHaveBeenCalled();
    });

    it('gives the automatic curve back on a double click, and a click on it does not edit the arrow', () => {
      const onBend = vi.fn();
      const onEdit = vi.fn();
      renderArrow(noLabel, true, onEdit, vi.fn(), { selected: true, bend: 40, onBend });
      fireEvent.click(handle());
      fireEvent.doubleClick(handle());
      expect(onBend).toHaveBeenCalledWith('arrow-1', null);
      expect(onEdit).not.toHaveBeenCalled();
      expect(edgeClick).not.toHaveBeenCalled();
    });
  });

  describe('end handles and fixed sides (ticket #500)', () => {
    // Boxes: Mira 100 x 50 at the origin, Thorn 100 x 50 at x 300.
    const plain: Arrow = { ...arrow, direction: 'forward', label: null, reverseLabel: null, masterOnly: false, head: 'open' };
    const fromHandle = () => screen.getByRole('button', { name: "Sposta l'estremità su Mira" });
    const toHandle = () => screen.getByRole('button', { name: "Sposta l'estremità su Thorn" });
    const path = () => screen.getByTestId('path-arrow-1').getAttribute('d')!;
    const placeOf = (element: HTMLElement) => {
      // jsdom leaves a zero second length out: `translate(350px)`.
      const [, x, y = '0'] = element.style.transform.match(/translate\((-?[\d.]+)(?:px)?(?:, (-?[\d.]+)(?:px)?)?\)$/)!;
      return { x: Number(x), y: Number(y) };
    };
    const drag = (handle: HTMLElement, to: { x: number; y: number }) => {
      fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientX: 0, clientY: 0 });
      fireEvent.pointerMove(handle, { pointerId: 1, buttons: 1, clientX: to.x, clientY: to.y });
    };

    it('shows a square handle per end of the selected arrow, on the line 22 px from each end (AC1)', () => {
      renderArrow(plain, true, vi.fn(), vi.fn(), { selected: true });
      const curve = arrowCurve({ x: 0, y: 0, width: 100, height: 50 }, { x: 300, y: 0, width: 100, height: 50 }, 36);
      for (const [handle, end] of [[fromHandle(), curve.from], [toHandle(), curve.to]] as const) {
        const at = placeOf(handle);
        expect(Math.abs(Math.hypot(at.x - end.x, at.y - end.y) - 22)).toBeLessThan(1);
        // Automatic ends: hollow squares, 12 px in a 28 px area.
        expect(handle).toHaveAttribute('data-fixed', 'false');
        expect(handle.style.width).toBe('28px');
        const square = handle.firstElementChild as HTMLElement;
        expect([square.style.width, square.style.borderRadius, square.style.background]).toEqual([
          '12px',
          '2px',
          'var(--bg-base)',
        ]);
      }
      expect(screen.queryByTestId('side-target-top')).not.toBeInTheDocument();
    });

    // QA finding B, and finding 3 of the re-check: the click that selected the
    // relation may be the first of a double click on a label under a handle,
    // so that handle waits; the others are grabbed at once.
    it('takes no press on a handle shown under the pointer for the time of a double click, and on the others at once', () => {
      vi.useFakeTimers();
      // Each handle's box on screen: its area around its place on the board.
      const box = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
        const at = this.style.transform ? placeOf(this) : { x: 0, y: 0 };
        const side = parseFloat(this.style.width) || 0;
        return { left: at.x - side / 2, top: at.y - side / 2, width: side, height: side, right: at.x + side / 2, bottom: at.y + side / 2 } as DOMRect;
      });
      try {
        // A bend, so the line is long enough for the bend handle too.
        const selected = { selected: true, bend: 60 };
        const bendHandle = () => screen.getByRole('button', { name: 'Piega la relazione' });
        const handles = () => [fromHandle(), toHandle(), bendHandle()].map((handle) => handle.style.pointerEvents);
        renderArrow(plain, true, vi.fn(), vi.fn(), selected);
        const places = { from: placeOf(fromHandle()), bend: placeOf(bendHandle()) };
        // Nothing was pressed: every handle is there to be grabbed.
        expect(handles()).toEqual(['all', 'all', 'all']);
        cleanup();

        recordPress({ clientX: places.from.x, clientY: places.from.y, pointerType: 'mouse' });
        renderArrow(plain, true, vi.fn(), vi.fn(), selected);
        expect(handles()).toEqual(['none', 'all', 'all']);
        act(() => vi.advanceTimersByTime(DOUBLE_CLICK_TIME - 1));
        expect(handles()).toEqual(['none', 'all', 'all']);
        act(() => vi.advanceTimersByTime(1));
        expect(handles()).toEqual(['all', 'all', 'all']);
        cleanup();

        // Selected by a click on the line where the bend handle comes up.
        recordPress({ clientX: places.bend.x, clientY: places.bend.y, pointerType: 'mouse' });
        renderArrow(plain, true, vi.fn(), vi.fn(), selected);
        expect(handles()).toEqual(['all', 'all', 'none']);
        act(() => vi.advanceTimersByTime(DOUBLE_CLICK_TIME));
        expect(handles()).toEqual(['all', 'all', 'all']);
      } finally {
        box.mockRestore();
        vi.useRealTimers();
      }
    });

    it('has no end handle unless the arrow is selected on a board that can be edited (AC14)', () => {
      renderArrow(plain, true);
      expect(screen.queryByRole('button', { name: /^Sposta l'estremità/ })).not.toBeInTheDocument();
    });

    it('has none for a member who cannot edit, even on the selected arrow (AC14)', () => {
      renderArrow(plain, false, vi.fn(), vi.fn(), { selected: true });
      expect(screen.queryByRole('button', { name: /^Sposta l'estremità/ })).not.toBeInTheDocument();
    });

    it('draws an end fixed to a side from the middle of that side, its handle filled', () => {
      renderArrow({ ...plain, fromSide: 'bottom', toSide: 'top' }, true, vi.fn(), vi.fn(), { selected: true });
      expect(path()).toMatch(/^M 50,50 C /);
      expect(path()).toMatch(/ 350,0$/);
      expect(fromHandle()).toHaveAttribute('data-fixed', 'true');
      expect((fromHandle().firstElementChild as HTMLElement).style.background).toBe(colorValue('green'));
    });

    it('shows the four sides while an end is dragged, follows the nearest and fixes the end on the drop (AC2)', () => {
      const onSide = vi.fn();
      renderArrow(plain, true, vi.fn(), vi.fn(), { selected: true, onSide });
      expect(path()).toContain(' Q ');
      // Over Thorn, near its top side.
      drag(toHandle(), { x: 350, y: 5 });
      expect(screen.getByTestId('side-target-top')).toHaveAttribute('data-lit', 'true');
      for (const side of ['right', 'bottom', 'left']) {
        expect(screen.getByTestId(`side-target-${side}`)).toHaveAttribute('data-lit', 'false');
      }
      // The targets are on Thorn's sides, the lit one bigger, with a line along its side.
      expect(placeOf(screen.getByTestId('side-target-top'))).toEqual({ x: 350, y: 0 });
      expect(placeOf(screen.getByTestId('side-target-left'))).toEqual({ x: 300, y: 25 });
      expect(screen.getByTestId('side-target-top').style.width).toBe('14px');
      expect(screen.getByTestId('side-target-left').style.width).toBe('10px');
      expect([screen.getByTestId('side-lit').style.width, screen.getByTestId('side-lit').style.height]).toEqual([
        '100px',
        '3px',
      ]);
      // The relation is already drawn there, before the drop; the other end has not moved.
      expect(path()).toMatch(/ C .* 350,0$/);
      expect(onSide).not.toHaveBeenCalled();
      // Moving on to the right side.
      fireEvent.pointerMove(toHandle(), { pointerId: 1, buttons: 1, clientX: 420, clientY: 30 });
      expect(screen.getByTestId('side-target-right')).toHaveAttribute('data-lit', 'true');
      expect([screen.getByTestId('side-lit').style.width, screen.getByTestId('side-lit').style.height]).toEqual([
        '3px',
        '50px',
      ]);
      expect(path()).toMatch(/ 400,25$/);
      fireEvent.pointerUp(toHandle(), { pointerId: 1 });
      expect(onSide).toHaveBeenCalledTimes(1);
      expect(onSide).toHaveBeenCalledWith('arrow-1', 'to', 'right');
      expect(screen.queryByTestId('side-target-right')).not.toBeInTheDocument();
      expect(edgeClick).not.toHaveBeenCalled();
    });

    it('changes nothing when the end is dropped away from its card (AC4)', () => {
      const onSide = vi.fn();
      renderArrow({ ...plain, fromSide: 'top' }, true, vi.fn(), vi.fn(), { selected: true, onSide });
      const fixed = path();
      // Over the other card, far from its own: no side lights up, the relation stays as it is.
      drag(fromHandle(), { x: 350, y: 25 });
      expect(screen.getByTestId('side-target-top')).toHaveAttribute('data-lit', 'false');
      expect(screen.queryByTestId('side-lit')).not.toBeInTheDocument();
      // The targets are those of its own card.
      expect(placeOf(screen.getByTestId('side-target-right'))).toEqual({ x: 100, y: 25 });
      expect(path()).toBe(fixed);
      fireEvent.pointerUp(fromHandle(), { pointerId: 1 });
      expect(onSide).not.toHaveBeenCalled();
      expect(screen.queryByTestId('side-target-top')).not.toBeInTheDocument();
    });

    it('saves nothing when dropped on the side the end already has, pressed without moving, or cancelled', () => {
      const onSide = vi.fn();
      renderArrow({ ...plain, toSide: 'top' }, true, vi.fn(), vi.fn(), { selected: true, onSide });
      drag(toHandle(), { x: 350, y: -10 });
      expect(screen.getByTestId('side-target-top')).toHaveAttribute('data-lit', 'true');
      fireEvent.pointerUp(toHandle(), { pointerId: 1 });
      // A press that never moves, a move of a pixel, a move without a press, another button.
      fireEvent.pointerDown(toHandle(), { button: 0, pointerId: 1, clientX: 0, clientY: 0 });
      fireEvent.pointerMove(toHandle(), { pointerId: 1, buttons: 1, clientX: 2, clientY: 1 });
      expect(screen.queryByTestId('side-target-top')).not.toBeInTheDocument();
      fireEvent.pointerUp(toHandle(), { pointerId: 1 });
      fireEvent.pointerMove(toHandle(), { pointerId: 1, buttons: 0, clientX: 350, clientY: 40 });
      fireEvent.pointerDown(toHandle(), { button: 2, pointerId: 1, clientX: 0, clientY: 0 });
      fireEvent.pointerMove(toHandle(), { pointerId: 1, buttons: 2, clientX: 350, clientY: 40 });
      fireEvent.pointerUp(toHandle(), { pointerId: 1 });
      // A drag the browser cancels.
      drag(toHandle(), { x: 350, y: 60 });
      expect(screen.getByTestId('side-target-bottom')).toHaveAttribute('data-lit', 'true');
      fireEvent.pointerCancel(toHandle(), { pointerId: 1 });
      expect(screen.queryByTestId('side-target-bottom')).not.toBeInTheDocument();
      fireEvent.pointerUp(toHandle(), { pointerId: 1 });
      expect(onSide).not.toHaveBeenCalled();
    });

    it('gives a fixed end back to the board on a double click, and does nothing on an automatic one', () => {
      const onSide = vi.fn();
      const onEdit = vi.fn();
      renderArrow({ ...plain, toSide: 'top' }, true, onEdit, vi.fn(), { selected: true, onSide });
      fireEvent.doubleClick(fromHandle());
      expect(onSide).not.toHaveBeenCalled();
      fireEvent.click(toHandle());
      fireEvent.doubleClick(toHandle());
      expect(onSide).toHaveBeenCalledWith('arrow-1', 'to', null);
      expect(onEdit).not.toHaveBeenCalled();
      expect(edgeClick).not.toHaveBeenCalled();
    });

    // Ticket #506: under 96 px of line on screen it was left out.
    it('puts the bend handle beside a line too short for three, on a stem, and bends the curve from there', () => {
      flow.zoom = 0.4;
      try {
        const onBend = vi.fn();
        renderArrow(plain, true, vi.fn(), vi.fn(), { selected: true, onBend });
        expect(fromHandle().style.width).toBe('70px');
        const bend = screen.getByRole('button', { name: 'Piega la relazione' });
        const stem = screen.getByTestId('bend-stem-arrow-1');
        const at = placeOf(bend);
        expect([stem.getAttribute('x2'), stem.getAttribute('y2')].map(Number)).toEqual([at.x, at.y]);
        const beside = at.y - Number(stem.getAttribute('y1'));
        expect(beside).toBeGreaterThanOrEqual(70);
        fireEvent.pointerDown(bend, { button: 0, pointerId: 1, clientX: at.x, clientY: at.y });
        fireEvent.pointerMove(bend, { pointerId: 1, buttons: 1, clientX: at.x, clientY: at.y + 40 });
        // The handle is under the pointer, and the curve as far from it as before.
        expect(Math.abs(placeOf(bend).y - at.y - 40)).toBeLessThanOrEqual(1);
        expect(placeOf(bend).y - Number(stem.getAttribute('y1'))).toBeCloseTo(beside);
        fireEvent.pointerUp(bend, { pointerId: 1 });
        expect(onBend).toHaveBeenCalledTimes(1);
        const middle = pointOnCurve(arrowCurve({ x: 0, y: 0, width: 100, height: 50 }, { x: 300, y: 0, width: 100, height: 50 }, onBend.mock.calls[0][1]), 0.5);
        expect(Math.abs(middle.y + beside - at.y - 40)).toBeLessThanOrEqual(1);
      } finally {
        flow.zoom = 1;
      }
    });

    it('has no stem for a bend handle on the line, and no bend handle where there is no room for it', () => {
      renderArrow(plain, true, vi.fn(), vi.fn(), { selected: true, bend: 60 });
      expect(screen.getByRole('button', { name: 'Piega la relazione' })).toBeInTheDocument();
      expect(screen.queryByTestId('bend-stem-arrow-1')).not.toBeInTheDocument();
      cleanup();
      flow.internal.a = { internals: { positionAbsolute: { x: 170, y: -500 } }, measured: { width: 100, height: 1050 } };
      flow.zoom = 0.2;
      try {
        renderArrow(plain, true, vi.fn(), vi.fn(), { selected: true });
        expect(screen.queryByRole('button', { name: 'Piega la relazione' })).not.toBeInTheDocument();
        expect(toHandle()).toBeInTheDocument();
      } finally {
        delete flow.internal.a;
        flow.zoom = 1;
      }
    });

    it('draws the squares of the ends as big on screen at any zoom (ticket #506 AC3)', () => {
      for (const zoom of [0.2, 1, 2]) {
        flow.zoom = zoom;
        renderArrow(plain, true, vi.fn(), vi.fn(), { selected: true });
        for (const handle of [fromHandle(), toHandle()]) {
          const { width, height, borderRadius } = (handle.firstElementChild as HTMLElement).style;
          expect([width, height, borderRadius].map((size) => Math.round(parseFloat(size) * zoom))).toEqual([12, 12, 2]);
        }
        cleanup();
      }
      flow.zoom = 1;
    });

    // Ticket #506 AC4.
    describe('with the keyboard', () => {
      const focusByKey = (handle: HTMLElement) => {
        // The last input was a key, so the browser shows the focus.
        const visible = vi.spyOn(handle, 'matches').mockReturnValue(true);
        fireEvent.focus(handle);
        visible.mockRestore();
      };

      it('fixes the focused end to the side of each arrow key, and gives it back with Delete or Backspace', () => {
        const onSide = vi.fn();
        renderArrow({ ...plain, toSide: 'top' }, true, vi.fn(), vi.fn(), { selected: true, onSide });
        // React Flow takes no key pressed here: Delete would delete what is selected.
        expect(toHandle()).toHaveClass('nokey');
        const keys = { ArrowRight: 'right', ArrowDown: 'bottom', ArrowLeft: 'left', Delete: null, Backspace: null };
        for (const [key, side] of Object.entries(keys)) {
          // `fireEvent` answers false when the default (a scroll) was prevented.
          expect(fireEvent.keyDown(toHandle(), { key })).toBe(false);
          expect(onSide).toHaveBeenLastCalledWith('arrow-1', 'to', side);
        }
        onSide.mockClear();
        // The side it already has, the end that is already automatic, other keys, the browser's own.
        fireEvent.keyDown(toHandle(), { key: 'ArrowUp' });
        fireEvent.keyDown(fromHandle(), { key: 'Delete' });
        expect(fireEvent.keyDown(toHandle(), { key: 'Tab' })).toBe(true);
        for (const held of ['altKey', 'ctrlKey', 'metaKey']) {
          expect(fireEvent.keyDown(toHandle(), { key: 'ArrowLeft', [held]: true })).toBe(true);
        }
        expect(onSide).not.toHaveBeenCalled();
        fireEvent.keyDown(fromHandle(), { key: 'ArrowUp' });
        expect(onSide).toHaveBeenCalledWith('arrow-1', 'from', 'top');
      });

      it('shows a ring round the square and the sides of its card while it has the focus', () => {
        const onEndKeys = vi.fn();
        renderArrow({ ...plain, toSide: 'top' }, true, vi.fn(), vi.fn(), { selected: true, onEndKeys });
        const ring = () => (toHandle().firstElementChild as HTMLElement).style.boxShadow;
        expect(ring()).not.toContain('--accent-primary');
        focusByKey(toHandle());
        expect(ring()).toContain('var(--accent-primary)');
        expect(screen.getByTestId('side-target-top')).toHaveAttribute('data-lit', 'true');
        expect(placeOf(screen.getByTestId('side-target-left'))).toEqual({ x: 300, y: 25 });
        expect(onEndKeys).toHaveBeenLastCalledWith(true);
        fireEvent.blur(toHandle());
        expect(ring()).not.toContain('--accent-primary');
        expect(screen.queryByTestId('side-target-top')).not.toBeInTheDocument();
        expect(onEndKeys).toHaveBeenLastCalledWith(false);
      });

      it('shows neither for a press, and says the focus is gone when the relation is closed', () => {
        const onEndKeys = vi.fn();
        renderArrow(plain, true, vi.fn(), vi.fn(), { selected: true, onEndKeys });
        const handle = toHandle();
        const pressed = vi.spyOn(handle, 'matches').mockReturnValue(false);
        fireEvent.focus(handle);
        pressed.mockRestore();
        expect(onEndKeys).not.toHaveBeenCalled();
        // The first key shows what the keys do.
        fireEvent.keyDown(toHandle(), { key: 'ArrowUp' });
        expect(onEndKeys).toHaveBeenLastCalledWith(true);
        fireEvent.pointerDown(toHandle(), { button: 0, pointerId: 1, clientX: 0, clientY: 0 });
        expect(onEndKeys).toHaveBeenLastCalledWith(false);
        focusByKey(toHandle());
        expect(onEndKeys).toHaveBeenLastCalledWith(true);
        cleanup();
        expect(onEndKeys).toHaveBeenLastCalledWith(false);
      });
    });

    // Ticket #506 (AC8): on a short relation the end handles' areas cover the label.
    it('opens the label under its area on a double click beside the square, and gives a fixed end back on the square', () => {
      const onSide = vi.fn();
      const onLabelEdit = vi.fn();
      flow.internal.a = { internals: { positionAbsolute: { x: 130, y: 0 } }, measured: { width: 100, height: 50 } };
      try {
        renderArrow({ ...plain, label: 'alleata', labelPosition: 0.5, toSide: 'left' }, true, vi.fn(), vi.fn(), {
          selected: true,
          onSide,
          onLabelEdit,
        });
        const at = placeOf(toHandle());
        fireEvent.doubleClick(toHandle(), { clientX: at.x - 10, clientY: at.y });
        expect(onLabelEdit).toHaveBeenCalledWith('arrow-1', 'label');
        expect(onSide).not.toHaveBeenCalled();
        fireEvent.doubleClick(toHandle(), { clientX: at.x, clientY: at.y });
        expect(onLabelEdit).toHaveBeenCalledTimes(1);
        expect(onSide).toHaveBeenCalledWith('arrow-1', 'to', null);
        // An automatic end has nothing to give back: its square opens the label too.
        const from = placeOf(fromHandle());
        fireEvent.doubleClick(fromHandle(), { clientX: from.x, clientY: from.y });
        expect(onLabelEdit).toHaveBeenCalledTimes(2);
      } finally {
        delete flow.internal.a;
      }
    });

    it('has bigger end handles on a touch screen, farther from the ends', () => {
      const original = window.matchMedia;
      window.matchMedia = ((query: string) => ({
        ...original(query),
        matches: query === '(pointer: coarse)',
      })) as typeof original;
      try {
        renderArrow(plain, true, vi.fn(), vi.fn(), { selected: true });
        expect(toHandle().style.width).toBe('44px');
        expect((toHandle().firstElementChild as HTMLElement).style.width).toBe('16px');
        const curve = arrowCurve({ x: 0, y: 0, width: 100, height: 50 }, { x: 300, y: 0, width: 100, height: 50 }, 36);
        const at = placeOf(toHandle());
        expect(Math.abs(Math.hypot(at.x - curve.to.x, at.y - curve.to.y) - 30)).toBeLessThan(1);
      } finally {
        window.matchMedia = original;
      }
    });

    it('draws the end handles after the labels, so they win over a label dragged onto them', () => {
      renderArrow({ ...plain, label: 'alleata' }, true, vi.fn(), vi.fn(), { selected: true });
      const label = labelButton('alleata');
      for (const handle of [fromHandle(), toHandle()]) {
        expect(label.compareDocumentPosition(handle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        // The same layer as the labels: nothing new sits above anything else.
        expect(handle.style.zIndex).toBe(label.style.zIndex);
      }
    });

    it('bends a relation with fixed ends through the pointer, and resets its bend (AC5)', () => {
      const onBend = vi.fn();
      const fixed: Arrow = { ...plain, fromSide: 'right', toSide: 'left' };
      renderArrow(fixed, true, vi.fn(), vi.fn(), { selected: true, onBend });
      const handle = screen.getByRole('button', { name: 'Piega la relazione' });
      const start = placeOf(handle);
      expect(start).toEqual({ x: 200, y: 25 });
      fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientX: start.x, clientY: start.y });
      fireEvent.pointerMove(handle, { pointerId: 1, buttons: 1, clientX: start.x, clientY: start.y + 50 });
      expect(Math.abs(placeOf(handle).y - (start.y + 50))).toBeLessThanOrEqual(1);
      // The ends stay on the middles of their sides.
      expect(path()).toMatch(/^M 100,25 C .* 300,25$/);
      fireEvent.pointerUp(handle, { pointerId: 1 });
      expect(onBend).toHaveBeenCalledWith('arrow-1', 50);
      fireEvent.doubleClick(handle);
      expect(onBend).toHaveBeenLastCalledWith('arrow-1', null);
    });

    it('takes the second slot of the fan 40 px to the side with fixed ends (AC5)', () => {
      renderArrow({ ...plain, fromSide: 'right', toSide: 'left' }, true, vi.fn(), vi.fn(), {
        selected: true,
        fan: { slot: 1, side: 1 },
      });
      expect(placeOf(screen.getByRole('button', { name: 'Piega la relazione' }))).toEqual({ x: 200, y: 65 });
    });
  });

  describe('line styles, arrowheads and the Master-only mark (ticket #499)', () => {
    const plain: Arrow = { ...arrow, direction: 'forward', label: null, reverseLabel: null, masterOnly: false };
    const heads = () =>
      [...document.querySelectorAll('[data-head]')].map((head) => [
        head.getAttribute('data-end'),
        head.getAttribute('data-head'),
      ]);
    const mark = () => screen.queryByRole('img', { name: 'Visibile solo ai Master' });
    const place = (element: HTMLElement) => {
      // jsdom writes a zero length without its unit.
      const [, x, y] = element.style.transform.match(/translate\((-?\d+(?:\.\d+)?)(?:px)?, (-?\d+(?:\.\d+)?)(?:px)?\)$/)!;
      return { x: Number(x), y: Number(y) };
    };

    it.each([
      ['solid', null],
      ['dashed', '9 6'],
      ['dotted', '0.1 6.5'],
    ] as const)('draws a %s line (AC7)', (lineStyle, dash) => {
      renderArrow({ ...plain, lineStyle });
      const path = screen.getByTestId('path-arrow-1');
      if (dash) expect(path).toHaveAttribute('stroke-dasharray', dash);
      else expect(path).not.toHaveAttribute('stroke-dasharray');
    });

    it('draws one arrowhead per end that has one, each in its own shape (AC8)', () => {
      renderArrow({ ...plain, head: 'dot', reverseHead: 'open' });
      expect(heads()).toEqual([['to', 'dot']]);
    });

    it('draws both arrowheads of a two-way arrow and none on a line', () => {
      renderArrow({ ...plain, direction: 'both', head: 'open', reverseHead: 'dot' });
      expect(heads()).toEqual([
        ['to', 'open'],
        ['from', 'dot'],
      ]);
    });

    it('draws a line with no direction without arrowheads, and a new arrow with a filled one', () => {
      renderArrow({ ...plain, direction: 'none', head: 'dot' });
      expect(heads()).toEqual([]);
      renderArrow(plain);
      expect(heads()).toEqual([['to', 'filled']]);
    });

    it('marks a Master-only arrow with the crossed eye on its middle, whatever its line style (AC9)', async () => {
      const onEdit = renderArrow({ ...plain, masterOnly: true, lineStyle: 'dotted' });
      expect(place(mark()!).x).toBe(200);
      expect(screen.getByTestId('path-arrow-1')).toHaveAttribute('stroke-dasharray', '0.1 6.5');
      await userEvent.hover(mark()!);
      expect(await screen.findByRole('tooltip', { name: 'Visibile solo ai Master' })).toBeInTheDocument();
      // A click on the mark selects its relation and nothing else.
      await userEvent.click(mark()!);
      expect(onEdit).toHaveBeenCalledWith('arrow-1');
      expect(edgeClick).not.toHaveBeenCalled();
    });

    it('never marks an arrow that is not Master only (AC9)', () => {
      renderArrow({ ...plain, lineStyle: 'dashed' });
      expect(mark()).not.toBeInTheDocument();
    });

    it('does not select from the mark on a board that cannot be edited', async () => {
      const onEdit = renderArrow({ ...plain, masterOnly: true }, false);
      await userEvent.click(mark()!);
      expect(onEdit).not.toHaveBeenCalled();
    });

    it('keeps a label the board places clear of the mark, and moves the mark beside a label dragged onto the middle', () => {
      // Not Master only: the label of a one-way arrow takes the middle.
      renderArrow({ ...plain, label: 'teme' });
      expect(place(screen.getByRole('button', { name: 'Modifica la relazione: teme' })).x).toBe(200);
    });

    it('keeps the middle for the mark when the board places the label', () => {
      renderArrow({ ...plain, label: 'teme', masterOnly: true });
      const label = place(screen.getByRole('button', { name: 'Modifica la relazione: teme' }));
      expect(place(mark()!).x).toBe(200);
      // The label (42 px wide) and the mark (22 px) no longer touch.
      expect(Math.abs(label.x - 200)).toBeGreaterThanOrEqual(21 + 11);
    });

    it('puts the mark beside a label dragged onto the middle, on the start side', () => {
      renderArrow({ ...plain, label: 'teme', masterOnly: true, labelPosition: 0.5, labelOffset: 0 });
      expect(place(screen.getByRole('button', { name: 'Modifica la relazione: teme' })).x).toBe(200);
      expect(place(mark()!).x).toBeLessThanOrEqual(200 - 21 - 11);
      expect(place(mark()!).x).toBeGreaterThan(130);
    });

    it('shows a halo under the selected arrow only', () => {
      renderArrow(plain, true, vi.fn(), vi.fn(), { selected: true });
      expect(screen.getByTestId('halo-arrow-1')).toHaveAttribute('stroke-opacity', '0.28');
      expect(screen.getByTestId('halo-arrow-1')).toHaveAttribute('stroke-width', '9');
    });

    it('has no halo when not selected, and fades as a whole under the legend highlight (AC15)', () => {
      renderArrow({ ...plain, label: 'teme', masterOnly: true, head: 'dot' }, true, vi.fn(), vi.fn(), { faded: true });
      expect(screen.queryByTestId('halo-arrow-1')).not.toBeInTheDocument();
      const group = screen.getByTestId('relation-arrow-1');
      expect(group).toHaveAttribute('opacity', '0.2');
      // The line and its arrowhead fade with the group; the label and the mark on their own.
      expect(group).toContainElement(screen.getByTestId('path-arrow-1'));
      expect(group.querySelector('[data-head="dot"]')).not.toBeNull();
      expect(mark()!.style.opacity).toBe('0.2');
      expect(screen.getByRole('button', { name: 'Modifica la relazione: teme' }).style.opacity).toBe('0.2');
    });
  });

  describe('leader lines, wrapped labels and labels along the relation (ticket #500)', () => {
    // Boxes: Mira 100 x 50 at the origin, Thorn 100 x 50 at x 300: a relation that arcs between them.
    const dragged: Arrow = {
      ...arrow,
      direction: 'forward',
      label: 'teme',
      reverseLabel: null,
      masterOnly: false,
      labelPosition: 0.5,
      labelOffset: 70,
    };
    const leader = (which = 'label') => screen.queryByTestId(`leader-arrow-1-${which}`);
    const numbers = (element: Element, names: string[]) => names.map((name) => Number(element.getAttribute(name)));
    const centerOf = (element: HTMLElement) => {
      const [, x, y = '0'] = element.style.transform.match(/translate\((-?[\d.]+)(?:px)?(?:, (-?[\d.]+)(?:px)?)?\)/)!;
      return { x: Number(x), y: Number(y) };
    };
    const turnOf = (element: HTMLElement) => {
      const turn = element.style.transform.match(/rotate\((-?[\d.]+)deg\)/);
      return turn ? Number(turn[1]) : null;
    };

    it('joins a label dragged away to its relation with a thin solid line and a dot (AC6)', () => {
      renderArrow({ ...dragged, lineStyle: 'dashed' });
      const label = centerOf(labelButton('teme'));
      const line = leader()!.querySelector('line')!;
      const dot = leader()!.querySelector('circle')!;
      // From a dot on the relation to the label, under it.
      expect(numbers(line, ['x2', 'y2'])).toEqual([label.x, label.y]);
      expect(numbers(dot, ['cx', 'cy'])).toEqual(numbers(line, ['x1', 'y1']));
      expect(Math.hypot(label.x - Number(dot.getAttribute('cx')), label.y - Number(dot.getAttribute('cy')))).toBeCloseTo(70, 0);
      // 1 px, solid whatever the relation's style, in its color at 75%; a 5 px dot.
      expect(line).toHaveAttribute('stroke-width', '1');
      expect(line).toHaveAttribute('vector-effect', 'non-scaling-stroke');
      expect(line).toHaveAttribute('stroke-opacity', '0.75');
      expect(line).not.toHaveAttribute('stroke-dasharray');
      expect(line).toHaveAttribute('stroke', colorValue(dragged.color));
      expect(dot).toHaveAttribute('fill', colorValue(dragged.color));
      expect(dot).toHaveAttribute('r', '2.5');
      // A picture: it takes no press.
      expect((leader() as unknown as SVGElement).style.pointerEvents).toBe('none');
    });

    it('has no leader for a label left next to its relation, nor for one the board places (AC6, AC7)', () => {
      renderArrow({ ...dragged, labelOffset: 20 });
      expect(leader()).not.toBeInTheDocument();
      cleanup();
      renderArrow({ ...dragged, labelPosition: null, labelOffset: null });
      expect(leader()).not.toBeInTheDocument();
    });

    it('gives each dragged label of a two-way relation its own leader', () => {
      renderArrow({
        ...dragged,
        direction: 'both',
        reverseLabel: 'protegge',
        reverseLabelPosition: 0.3,
        reverseLabelOffset: -80,
      });
      expect(leader('label')).toBeInTheDocument();
      expect(leader('reverse')).toBeInTheDocument();
    });

    it('fades the leader with its relation under the legend highlight (AC12)', () => {
      renderArrow(dragged, true, vi.fn(), vi.fn(), { faded: true });
      const group = screen.getByTestId('relation-arrow-1');
      expect(group).toHaveAttribute('opacity', '0.2');
      expect(group).toContainElement(leader() as unknown as HTMLElement);
    });

    it('wraps a label at 200 px, centered (AC8)', () => {
      const long = 'ha giurato di proteggerla finché il debito non sarà saldato';
      renderArrow({ ...dragged, label: long });
      const label = labelButton(long);
      expect(label.style.maxWidth).toBe('200px');
      expect(label.style.width).toBe('max-content');
      const text = within(label).getByText(long);
      expect(text.style.overflowWrap).toBe('anywhere');
      expect(text.style.textAlign || getComputedStyle(text).textAlign).toBe('center');
    });

    it('keeps the labels horizontal unless the relation says otherwise (AC9, AC15)', () => {
      renderArrow({ ...dragged, labelPosition: 0.15, labelOffset: 0 });
      expect(turnOf(labelButton('teme'))).toBeNull();
    });

    it('turns both labels along the relation at their place, never upside down (AC9)', () => {
      renderArrow({
        ...dragged,
        direction: 'both',
        reverseLabel: 'protegge',
        labelOrientation: 'along',
        labelPosition: 0.15,
        labelOffset: 0,
        reverseLabelPosition: 0.85,
        reverseLabelOffset: 0,
      });
      const first = turnOf(labelButton('teme'))!;
      const second = turnOf(labelButton('protegge'))!;
      // The relation arcs: it rises at one end and falls at the other.
      expect(Math.sign(first)).toBe(-Math.sign(second));
      for (const turn of [first, second]) {
        expect(Math.abs(turn)).toBeGreaterThan(1);
        expect(Math.abs(turn)).toBeLessThan(90);
      }
    });

    it('turns a label the board places as well, and one in the flat middle not at all', () => {
      renderArrow({ ...dragged, labelOrientation: 'along', labelPosition: null, labelOffset: null });
      const placed = labelButton('teme');
      expect(placed.style.transform).toMatch(/^translate\(-50%, -50%\) translate\(/);
      cleanup();
      renderArrow({ ...dragged, labelOrientation: 'along', labelPosition: 0.5, labelOffset: 0 });
      expect(turnOf(labelButton('teme'))).toBeNull();
    });

    it('still drags and opens a label turned along the relation (AC9)', async () => {
      const onLabelEdit = vi.fn();
      const onEdit = renderArrow(
        { ...dragged, labelOrientation: 'along', labelPosition: 0.15, labelOffset: 0 },
        true,
        vi.fn(),
        vi.fn(),
        { onLabelEdit },
      );
      await userEvent.click(labelButton('teme'));
      expect(onEdit).toHaveBeenCalledWith('arrow-1');
      await userEvent.dblClick(labelButton('teme'));
      expect(onLabelEdit).toHaveBeenCalledWith('arrow-1', 'label');
    });

    it('types a label in a field that wraps, where a line break becomes a space (AC8)', () => {
      const onLabelEditChange = vi.fn();
      const onLabelEditEnd = vi.fn();
      renderArrow({ ...dragged, labelOrientation: 'along', labelPosition: 0.15, labelOffset: 0 }, true, vi.fn(), vi.fn(), {
        labelEdit: { which: 'label', text: 'teme' },
        onLabelEditChange,
        onLabelEditEnd,
      });
      const field = screen.getByRole('textbox', { name: 'Etichetta' });
      expect(field.style.width).toContain('200px');
      fireEvent.change(field, { target: { value: 'teme\r\nmolto' } });
      expect(onLabelEditChange).toHaveBeenCalledWith('teme molto');
      // Enter saves and adds no line.
      const enter = createEvent.keyDown(field, { key: 'Enter' });
      fireEvent(field, enter);
      expect(enter.defaultPrevented).toBe(true);
      expect(onLabelEditEnd).toHaveBeenCalledWith(true);
    });
  });

  // React Flow raises a relation whose end is in a selected group (or is
  // selected) to that end's z-index, over the labels' layer. This proves the
  // labels, the mark and the handle take the same z-index; that they then
  // paint over the line (they come later in the page) is seen in the browser.
  it('raises its labels, mark and handle with the line when an end is raised', () => {
    flow.internal.a = { internals: { positionAbsolute: { x: 0, y: 0 }, z: 1001 }, measured: { width: 100, height: 50 } };
    flow.internal.b = { internals: { positionAbsolute: { x: 300, y: 0 }, z: 0 }, measured: { width: 100, height: 50 } };
    renderArrow({ ...arrow, direction: 'forward', reverseLabel: null }, true, vi.fn(), vi.fn(), {
      selected: true,
      labelEdit: null,
    });
    expect(screen.getByRole('button', { name: 'Modifica la relazione: alleata' }).style.zIndex).toBe('1001');
    expect(screen.getByRole('img', { name: 'Visibile solo ai Master' }).style.zIndex).toBe('1001');
    expect(screen.getByRole('button', { name: 'Piega la relazione' }).style.zIndex).toBe('1001');
  });

  it('keeps the field of a label being typed over the other labels, raised or not', () => {
    flow.internal.a = { internals: { positionAbsolute: { x: 0, y: 0 }, z: 1001 }, measured: { width: 100, height: 50 } };
    renderArrow({ ...arrow, direction: 'forward', reverseLabel: null }, true, vi.fn(), vi.fn(), {
      labelEdit: { which: 'label', text: 'alleata' },
    });
    const field = screen.getByRole('textbox', { name: 'Etichetta' });
    expect((field.closest('.nodrag') as HTMLElement).style.zIndex).toBe('1002');
  });

  it('leaves its labels in their own layer when no end is raised', () => {
    renderArrow({ ...arrow, direction: 'forward', reverseLabel: null });
    expect(screen.getByRole('button', { name: 'Modifica la relazione: alleata' }).style.zIndex).toBe('0');
  });

  describe('typing a label on the map (ticket #499 AC4)', () => {
    const oneWay: Arrow = { ...arrow, direction: 'forward', reverseLabel: null, masterOnly: false };

    it('asks to edit the label that was double-clicked', async () => {
      const onLabelEdit = vi.fn();
      renderArrow(arrow, true, vi.fn(), vi.fn(), { onLabelEdit });
      await userEvent.dblClick(labelButton('alleato'));
      expect(onLabelEdit).toHaveBeenCalledWith('arrow-1', 'reverse');
    });

    it('turns the label into a field with the hint, saving on Enter and on a click outside', async () => {
      const user = userEvent.setup();
      const onLabelEditChange = vi.fn();
      const onLabelEditEnd = vi.fn();
      renderArrow(oneWay, true, vi.fn(), vi.fn(), {
        labelEdit: { which: 'label', text: 'alleata' },
        onLabelEditChange,
        onLabelEditEnd,
      });
      const field = screen.getByRole('textbox', { name: 'Etichetta' });
      expect(field).toHaveValue('alleata');
      expect(field).toHaveFocus();
      // Ticket #500 AC8: 120 characters, in a field that wraps like the label.
      expect(field).toHaveAttribute('maxlength', '120');
      expect(field.tagName).toBe('TEXTAREA');
      expect(screen.queryByRole('button', { name: 'Modifica la relazione: alleata' })).not.toBeInTheDocument();
      expect(screen.getByText('Invio')).toBeInTheDocument();
      expect(screen.getByText(/salva ·/)).toBeInTheDocument();

      await user.type(field, 'x');
      expect(onLabelEditChange).toHaveBeenCalled();
      await user.keyboard('{Enter}');
      expect(onLabelEditEnd).toHaveBeenLastCalledWith(true);
      onLabelEditEnd.mockClear();
      await user.tab();
      expect(onLabelEditEnd).toHaveBeenCalledWith(true);
    });

    it('leaves the label as it was on Escape, without deselecting the relation', async () => {
      const user = userEvent.setup();
      const onLabelEditEnd = vi.fn();
      const onWindowKey = vi.fn();
      window.addEventListener('keydown', onWindowKey);
      renderArrow(arrow, true, vi.fn(), vi.fn(), {
        labelEdit: { which: 'reverse', text: 'alleato' },
        onLabelEditEnd,
      });
      // Only the label being typed is a field.
      expect(labelButton('alleata')).toBeInTheDocument();
      await user.keyboard('{Escape}');
      window.removeEventListener('keydown', onWindowKey);
      expect(onLabelEditEnd).toHaveBeenCalledWith(false);
      expect(onWindowKey).not.toHaveBeenCalled();
    });
  });

  it('draws nothing until both ends are measured, or without data', () => {
    flow.internal.a = null;
    renderArrow(arrow);
    expect(screen.queryByTestId('path-arrow-1')).not.toBeInTheDocument();
    flow.internal.a = {
      internals: { positionAbsolute: { x: 0, y: 0 } },
      measured: {},
    };
    renderArrow(undefined);
    expect(screen.queryByTestId('path-arrow-1')).not.toBeInTheDocument();
  });
});
