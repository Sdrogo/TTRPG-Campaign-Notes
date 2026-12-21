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
  it('shows its title and, while editing, its resize and edit controls', async () => {
    const onEdit = vi.fn();
    const onResized = vi.fn();
    renderWithProviders(
      <GroupNode {...nodeProps<ComponentProps<typeof GroupNode>>('group-1', { group, editable: true, onEdit, onResized }, true)} />,
    );
    expect(screen.getByText('Avversari e nemici')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'resize' }));
    expect(onResized).toHaveBeenCalledWith('group-1', {
      x: 5,
      y: 6,
      width: 400,
      height: 300,
    });
    await userEvent.click(screen.getByRole('button', { name: 'Modifica il gruppo' }));
    expect(onEdit).toHaveBeenCalledWith('group-1');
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
        bending: false,
        editable,
        onEdit,
        onBend: vi.fn(),
        onMoveLabel,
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
    const onEdit = renderArrow(arrow);
    expect(screen.getByTestId('path-arrow-1')).toHaveAttribute('d', 'M 100,49 Q 200,97 300,49');
    expect(screen.getByTestId('path-arrow-1')).toHaveAttribute('stroke-dasharray', '6 4');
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
    const noLabel = { ...arrow, label: null, reverseLabel: null };

    it('draws an arrow with its own bend instead of the automatic curve, and the handle sits on its middle', () => {
      renderArrow(noLabel, true, vi.fn(), vi.fn(), { bend: 60, bending: true });
      // The control point is 120 to the right of the line between the centers (y 25).
      expect(screen.getByTestId('path-arrow-1').getAttribute('d')).toMatch(/Q 200,145 /);
      expect(handle().style.transform).toMatch(/translate\(200px, \d+(\.\d+)?px\)$/);
    });

    it('flips the bend on the fan side of a line drawn the other way round', () => {
      renderArrow(noLabel, true, vi.fn(), vi.fn(), { bend: 60, fan: { slot: 0, side: -1 } });
      expect(screen.getByTestId('path-arrow-1').getAttribute('d')).toMatch(/Q 200,-95 /);
    });

    it('shows the handle only while bending an arrow that can be edited', () => {
      renderArrow(noLabel, true);
      expect(screen.queryByRole('button', { name: 'Piega la relazione' })).not.toBeInTheDocument();
    });

    it('does not show it on a board that cannot be edited', () => {
      renderArrow(noLabel, false, vi.fn(), vi.fn(), { bending: true });
      expect(screen.queryByRole('button', { name: 'Piega la relazione' })).not.toBeInTheDocument();
    });

    it('follows the pointer while dragged and saves the bend on drop, away from a plain lane', () => {
      const onBend = vi.fn();
      renderArrow(noLabel, true, vi.fn(), vi.fn(), { bending: true, onBend, shift: 7 });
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
      renderArrow(noLabel, true, vi.fn(), vi.fn(), { bending: true, onBend });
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
      renderArrow(noLabel, true, onEdit, vi.fn(), { bending: true, bend: 40, onBend });
      fireEvent.click(handle());
      fireEvent.doubleClick(handle());
      expect(onBend).toHaveBeenCalledWith('arrow-1', null);
      expect(onEdit).not.toHaveBeenCalled();
      expect(edgeClick).not.toHaveBeenCalled();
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
