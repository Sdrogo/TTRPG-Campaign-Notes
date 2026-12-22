import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DocumentCardNode } from '../../../components/maps/DocumentCardNode';
import { GroupNode } from '../../../components/maps/GroupNode';
import { MapArrow } from '../../../components/maps/MapArrow';
import { MapHandle } from '../../../components/maps/MapHandle';
import { arrowCurve, pointOnCurve } from '../../../lib/maps';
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
        image: { id: 'i', url: 'http://img', isFavorite: true },
      },
    };
    const { container } = renderWithProviders(
      <DocumentCardNode {...nodeProps<ComponentProps<typeof DocumentCardNode>>('card-1', { card, roomId: 'room-1', editable: true, onEdit }, true)} />,
    );
    expect(screen.getByText('Neonata')).toBeInTheDocument();
    expect(screen.queryByText('La Idol')).not.toBeInTheDocument();
    expect(container.querySelector('img')).toHaveAttribute('src', 'http://img');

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
        {...nodeProps<ComponentProps<typeof GroupNode>>('group-1', { group, editable, onEdit: vi.fn(), onResized: vi.fn() }, selected)}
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
    const onResized = vi.fn();
    renderWithProviders(
      <GroupNode {...nodeProps<ComponentProps<typeof GroupNode>>('group-1', { group, editable: true, onEdit, onResized }, true)} />,
    );
    expect(screen.getByText('Avversari e nemici')).toBeInTheDocument();
    for (const control of controls()) fireEvent.click(control);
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
        {...nodeProps<ComponentProps<typeof GroupNode>>('group-1', { group, editable: true, onEdit: vi.fn(), onResized: vi.fn() }, true)}
      />,
    );
    const frame = screen.getByTestId('group-controls-group-1');
    expect(screen.getByTestId('viewport-portal')).toContainElement(frame);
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
        {...nodeProps<ComponentProps<typeof GroupNode>>('group-1', { group, editable: true, onEdit: vi.fn(), onResized: vi.fn() })}
      />,
    );
    expect(screen.getByText('Avversari e nemici')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('shows an untitled colored group without controls when read-only', () => {
    renderWithProviders(
      <GroupNode
        {...nodeProps<ComponentProps<typeof GroupNode>>('group-1', { group: { ...group, title: null, color: 'blue' }, editable: false, onEdit: vi.fn(), onResized: vi.fn() })}
      />,
    );
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByText('Avversari e nemici')).not.toBeInTheDocument();
  });
});

describe('MapHandle', () => {
  it('turns the whole card into a drop target only while an arrow is drawn', () => {
    const { container, rerender } = renderWithProviders(<MapHandle visible />);
    expect(container.querySelectorAll('[data-handle]')).toHaveLength(2);
    flow.connecting = true;
    rerender(<MapHandle visible={false} />);
    expect(container.querySelector('[data-handle="target"]')).toBeInTheDocument();
  });

  it('keeps the arrow dot above the card image and text so it can be grabbed', () => {
    const { container } = renderWithProviders(<MapHandle visible />);
    expect(container.querySelector<HTMLElement>('[data-handle="source"]')?.style.zIndex).toBe('1');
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
    bend: null,
    lineStyle: 'solid',
    head: 'filled',
    reverseHead: 'filled',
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

  const labelButton = (name: string) => screen.getByRole('button', { name: `Modifica la relazione: ${name}` });

  it('draws a two-way arrow as a curve edge to edge with a label near each end', async () => {
    // Open arrowheads: the line runs to both tips (a filled one hides its last pixels).
    const onEdit = renderArrow({ ...arrow, head: 'open', reverseHead: 'open' });
    expect(screen.getByTestId('path-arrow-1')).toHaveAttribute('d', 'M 100,49 Q 200,97 300,49');
    // Ticket #499: Master only is no longer a dashed line.
    expect(screen.getByTestId('path-arrow-1')).not.toHaveAttribute('stroke-dasharray');
    await userEvent.click(screen.getByRole('button', { name: 'Modifica la relazione: alleato' }));
    expect(onEdit).toHaveBeenCalledWith('arrow-1');
    expect(screen.getByText('alleata')).toBeInTheDocument();
  });

  it('slides a label along the arrow when it is dragged, without opening it', () => {
    const onEdit = vi.fn();
    const onMoveLabel = vi.fn();
    renderArrow({ ...arrow, direction: 'forward', reverseLabel: null }, true, onEdit, onMoveLabel);
    const button = labelButton('alleata');
    // The arrow curves from (100,49) through its control (200,97) to (300,49): a drop
    // at (250,60) is nearest the point 75.8% along it, 7px above the curve.
    fireEvent.pointerDown(button, { button: 0, pointerId: 1, clientX: 200, clientY: 25 });
    fireEvent.pointerMove(button, { pointerId: 1, clientX: 250, clientY: 60 });
    fireEvent.pointerUp(button, { pointerId: 1, clientX: 250, clientY: 60 });
    fireEvent.click(button);
    expect(onMoveLabel).toHaveBeenCalledWith('arrow-1', 'label', 0.758, -7);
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

  it('has a read-only label without a name', () => {
    renderArrow({ ...arrow, direction: 'none', reverseLabel: null }, false);
    expect(screen.getByRole('button')).toBeDisabled();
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
        // 44 px on screen is 88 board units at half the zoom; the dot is drawn in board units.
        expect([handle().style.width, handle().style.height]).toEqual(['88px', '88px']);
        expect((handle().firstElementChild as HTMLElement).style.width).toBe('20px');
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

  describe('line styles, arrowheads and the Master-only mark (ticket #499)', () => {
    const plain: Arrow = { ...arrow, direction: 'forward', label: null, reverseLabel: null, masterOnly: false };
    const heads = () =>
      [...document.querySelectorAll('[data-head]')].map((head) => [
        head.getAttribute('data-end'),
        head.getAttribute('data-head'),
      ]);
    const mark = () => screen.queryByRole('img', { name: 'Visibile solo ai Master' });
    const place = (element: HTMLElement) => {
      const [, x, y] = element.style.transform.match(/translate\((-?\d+(?:\.\d+)?)px, (-?\d+(?:\.\d+)?)px\)$/)!;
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
      expect(field).toHaveAttribute('maxlength', '60');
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
