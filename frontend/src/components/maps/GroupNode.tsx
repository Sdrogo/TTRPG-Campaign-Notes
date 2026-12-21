import { Box, Group, Text } from '@mantine/core';
import { NodeResizer, ViewportPortal, useInternalNode, type NodeProps } from '@xyflow/react';
import { PencilSimpleIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { MIN_GROUP_SIZE, colorValue } from '../../lib/maps';
import type { GroupNodeType } from '../../types/mapNodes';
import { MapHandle } from './MapHandle';
import { LabeledActionIcon } from '../LabeledActionIcon';

/** Above every card and relation, selected ones included (React Flow raises those by 1000). */
const CONTROLS_Z_INDEX = 2000;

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
  const { group, editable, onEdit, onResized } = data;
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
            <NodeResizer
              nodeId={id}
              minWidth={MIN_GROUP_SIZE}
              minHeight={MIN_GROUP_SIZE}
              isVisible={selected}
              color="var(--accent-primary)"
              // The frame takes no click; its handles and lines do.
              handleStyle={{ pointerEvents: 'all' }}
              lineStyle={{ pointerEvents: 'all' }}
              onResizeEnd={(_, frame) => onResized(id, frame)}
            />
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
      <MapHandle visible={editable} />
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
