import { Box, Group, Text } from '@mantine/core';
import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import {
  NodeResizeControl,
  ResizeControlVariant,
  ViewportPortal,
  useInternalNode,
  type ControlLinePosition,
  type NodeProps,
  type OnResizeEnd,
} from '@xyflow/react';
import { PencilSimpleIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { useOnScreenSize } from '../../hooks/useOnScreenSize';
import { CONTROLS_Z_INDEX, HANDLE_DOT_SIZE, MIN_GROUP_SIZE, colorValue } from '../../lib/maps';
import type { GroupNodeType } from '../../types/mapNodes';
import { MapHandle } from './MapHandle';
import { LabeledActionIcon } from '../LabeledActionIcon';

const CORNERS = ['top-left', 'top-right', 'bottom-left', 'bottom-right'] as const;
/**
 * How far from the connection dot the right resize line stops, in pixels on
 * screen. The browser takes a press on a box up to a pixel outside it, so a
 * margin in board units would be nothing on a board zoomed out.
 */
const DOT_CLEARANCE = 2;
/** A corner handle's grab area on screen, in pixels, with a mouse; a side line's, across it. */
const CORNER_GRAB = 12;
const LINE_GRAB = 10;
const TOUCH_GRAB = 44;
/**
 * Where each side's grab area goes, from the border React Flow puts it on
 * (centred): wholly outside the frame. And where the line is drawn in it: on
 * its inner edge, that is on the border, as thick as `size`.
 */
const SIDES = {
  top: { out: 'translateY(-100%)', drawn: (size: number) => ({ left: 0, right: 0, bottom: 0, height: size, transform: 'translateY(50%)' }) },
  bottom: { out: 'none', drawn: (size: number) => ({ left: 0, right: 0, top: 0, height: size, transform: 'translateY(-50%)' }) },
  left: { out: 'translateX(-100%)', drawn: (size: number) => ({ top: 0, bottom: 0, right: 0, width: size, transform: 'translateX(50%)' }) },
  right: { out: 'none', drawn: (size: number) => ({ top: 0, bottom: 0, left: 0, width: size, transform: 'translateX(-50%)' }) },
} as const;
/** Where each corner's grab area goes, from the middle of its handle (the corner itself): away from the box. */
const CORNER_OUT = {
  'top-left': { right: '50%', bottom: '50%' },
  'top-right': { left: '50%', bottom: '50%' },
  'bottom-left': { right: '50%', top: '50%' },
  'bottom-right': { left: '50%', top: '50%' },
} as const;

/**
 * A selected group's resize controls (ticket #503): React Flow's own, one by
 * one in place of its `NodeResizer`, which draws the lines one board unit
 * thick and as wide to grab, so below zoom 1 they could hardly be seen or
 * caught. Each side line keeps its grab area and its thickness on screen
 * whatever the zoom, and each corner handle its grab area (`useOnScreenSize`,
 * as a relation's bend handle does).
 *
 * The controls are above the group's cards, its title and its pencil, so no
 * grab area reaches inside the frame, where it would take their presses (44
 * px on touch are a card's whole side at a low zoom): each lies outside the
 * border, a side's along it and a corner's away from the box. Out there it
 * wins, while the group is selected, over a card or relation that close to
 * the border; the board's own panels are above the whole board.
 *
 * The connection dot is at the middle of the right side, and has a frame of
 * its own as high as this one (`MapHandle`): the right line is in two parts,
 * above and below it, so a drag that starts on the dot draws a relation.
 *
 * React Flow sets a control up again whenever it is given another handler,
 * and a finger's gesture is lost with it: d3 keeps a touch's listeners on the
 * control itself, a mouse's on the window. So the controls keep one pair of
 * handlers, which call the latest given, however often the board is drawn
 * during a resize (ticket #525).
 */
function GroupResizer({
  id,
  onResizeStart,
  onResizeEnd,
}: {
  id: string;
  onResizeStart: () => void;
  onResizeEnd: OnResizeEnd;
}) {
  const latest = useRef({ onResizeStart, onResizeEnd });
  useLayoutEffect(() => {
    latest.current = { onResizeStart, onResizeEnd };
  });
  const [handlers] = useState(() => ({
    onResizeStart: () => latest.current.onResizeStart(),
    onResizeEnd: ((event, frame) => latest.current.onResizeEnd(event, frame)) satisfies OnResizeEnd,
  }));
  const { touch, onScreen } = useOnScreenSize();
  const lineGrab = onScreen(LINE_GRAB, TOUCH_GRAB);
  // As drawn from zoom 1 up, a pixel on screen below it.
  const thickness = Math.max(1, onScreen(1));
  // React Flow scales a corner handle up below zoom 1, to keep its size on
  // screen, and what is inside it with it: only above zoom 1 is there anything to undo.
  const cornerGrab = Math.min(touch ? TOUCH_GRAB : CORNER_GRAB, onScreen(CORNER_GRAB, TOUCH_GRAB));
  const control = { nodeId: id, minWidth: MIN_GROUP_SIZE, minHeight: MIN_GROUP_SIZE, ...handlers };
  const line = (key: string, position: ControlLinePosition, stretch?: CSSProperties) => {
    const upright = position === 'left' || position === 'right';
    return (
      <NodeResizeControl
        key={key}
        {...control}
        position={position}
        variant={ResizeControlVariant.Line}
        // The frame takes no click; its lines' and handles' areas do.
        style={{
          [upright ? 'width' : 'height']: lineGrab,
          transform: SIDES[position].out,
          borderWidth: 0,
          pointerEvents: 'all',
          ...stretch,
        }}
      >
        <div
          style={{
            position: 'absolute',
            background: 'var(--accent-primary)',
            pointerEvents: 'none',
            ...SIDES[position].drawn(thickness),
          }}
        />
      </NodeResizeControl>
    );
  };
  // The dot's half, and the clearance: never less than a board unit.
  const dotGap = HANDLE_DOT_SIZE / 2 + Math.max(1, onScreen(DOT_CLEARANCE));
  const toDot = `calc(50% - ${dotGap}px)`;
  return (
    <>
      {line('top', 'top')}
      {line('bottom', 'bottom')}
      {line('left', 'left')}
      {line('right-above', 'right', { top: 0, height: toDot })}
      {line('right-below', 'right', { top: `calc(50% + ${dotGap}px)`, height: toDot })}
      {CORNERS.map((position) => (
        <NodeResizeControl
          key={position}
          {...control}
          position={position}
          color="var(--accent-primary)"
          style={{ pointerEvents: 'none' }}
        >
          <div
            style={{
              position: 'absolute',
              width: cornerGrab,
              height: cornerGrab,
              pointerEvents: 'all',
              ...CORNER_OUT[position],
            }}
          />
        </NodeResizeControl>
      ))}
    </>
  );
}

/**
 * A group (spec 28 Decision 7): a framed box, with an optional title, that
 * holds cards. Dragging it moves its cards; an arrow can point at it as a
 * whole. Resizable while editing.
 *
 * The box is drawn under the cards and the relations, and nothing inside it
 * can come over them. Its controls (the pencil, the resize handles) would
 * then lose their clicks to a relation passing by, whose click area is wide:
 * they live in a frame of their own on the box, in the viewport's portal,
 * above everything. The frame takes no click itself.
 */
export function GroupNode({ id, data, selected }: NodeProps<GroupNodeType>) {
  const { t } = useTranslation();
  const { group, editable, onEdit, onResizeStart, onResized } = data;
  const color = colorValue(group.color);
  const node = useInternalNode(id);

  return (
    <Box
      w="100%"
      h="100%"
      style={{
        border: `2px dashed ${group.color === 'default' ? 'var(--border-default)' : color}`,
        borderRadius: 'var(--mantine-radius-lg)',
        background: 'color-mix(in srgb, var(--bg-surface) 55%, transparent)',
        outline: selected ? '1px solid var(--accent-primary)' : undefined,
      }}
    >
      {editable && node && (
        <ViewportPortal>
          <div
            data-testid={`group-controls-${id}`}
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              transform: `translate(${node.internals.positionAbsolute.x}px, ${node.internals.positionAbsolute.y}px)`,
              width: node.measured.width,
              height: node.measured.height,
              pointerEvents: 'none',
              zIndex: CONTROLS_Z_INDEX,
            }}
          >
            {selected && <GroupResizer id={id} onResizeStart={onResizeStart} onResizeEnd={(_, frame) => onResized(id, frame)} />}
            <LabeledActionIcon
              size="sm"
              variant="subtle"
              color="gray"
              className="nodrag nopan"
              aria-label={t('maps.editGroup')}
              onClick={() => onEdit(group.id)}
              style={{ position: 'absolute', top: 6, right: 12, pointerEvents: 'all' }}
            >
              <PencilSimpleIcon size={16} />
            </LabeledActionIcon>
          </div>
        </ViewportPortal>
      )}
      <MapHandle id={id} visible={editable} />
      <Group justify="space-between" wrap="nowrap" px="xs" pt={4} gap={4}>
        <Text
          fw={600}
          c={color}
          td={group.struck ? 'line-through' : undefined}
          style={{ fontFamily: 'var(--font-display)', fontSize: 18 }}
          truncate
        >
          {group.title ?? ''}
        </Text>
        {/* Room for the pencil, which sits over this corner in the controls' frame. */}
        {editable && <Box w={22} h={22} style={{ flexShrink: 0 }} />}
      </Group>
    </Box>
  );
}
