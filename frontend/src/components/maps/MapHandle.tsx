import type { CSSProperties } from 'react';
import { Handle, Position, ViewportPortal, useConnection, useInternalNode, useNodesStore } from '@xyflow/react';
import { CONTROLS_Z_INDEX, HANDLE_DOT_SIZE, dotCovered } from '../../lib/maps';

const DOT: CSSProperties = {
  width: HANDLE_DOT_SIZE,
  height: HANDLE_DOT_SIZE,
  background: 'var(--accent-primary)',
  border: '2px solid var(--bg-base)',
};

/**
 * A card's or group's handles. Arrows are drawn by dragging from the small
 * dot at the right edge (Decision 9), which shows only while editing; while
 * an arrow is being drawn, the whole card becomes the place to drop it, so it
 * needn't land on a dot. Arrows are drawn edge to edge whatever side the dot
 * is on (`MapArrow`).
 *
 * The dot is there twice (ticket #500, after QA). The one in the card is the
 * one React Flow measures and starts the arrow from, but a relation can lie
 * over it: a group's box is under every relation, and a card is under the
 * relations React Flow raises (an end selected, or in a selected group). A
 * relation fixed to the right side ends exactly on the dot, and took the
 * press meant to draw a new one. So a second dot, the one that is pressed,
 * is drawn on the first in a frame of its own in the viewport's portal, above
 * every card and relation, as a group's pencil is: a drag that starts on the
 * dot always draws a relation. It starts the same arrow, since React Flow
 * finds the handle by its card's id, which the portal keeps.
 *
 * Above every relation, the second dot would be above every card too. So it
 * is left out while another card lies on the dot (`dotCovered`): the first
 * dot is then under that card, which hides it and takes the press, as
 * anything under a card (ticket #500, QA re-check).
 */
export function MapHandle({ id, visible }: { id: string; visible: boolean }) {
  const drawing = useConnection((connection) => connection.inProgress);
  const node = useInternalNode(id);
  const covered = useNodesStore((state) => Boolean(node) && dotCovered(node!, state.nodeLookup.values()));
  return (
    <>
      <Handle
        type="source"
        position={Position.Right}
        style={{
          ...DOT,
          // Above the card's image and text, which are laid over it.
          zIndex: 1,
          visibility: visible ? undefined : 'hidden',
        }}
      />
      {visible && node && !covered && (
        <ViewportPortal>
          <div
            data-testid={`dot-frame-${id}`}
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              transform: `translate(${node.internals.positionAbsolute.x}px, ${node.internals.positionAbsolute.y}px)`,
              width: node.measured.width,
              height: node.measured.height,
              // The frame takes no press; the dot on its right side does.
              pointerEvents: 'none',
              zIndex: CONTROLS_Z_INDEX,
            }}
          >
            <Handle type="source" position={Position.Right} style={{ ...DOT, pointerEvents: 'all' }} />
          </div>
        </ViewportPortal>
      )}
      <Handle
        type="target"
        position={Position.Left}
        isConnectableStart={false}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          transform: 'none',
          borderRadius: 0,
          opacity: 0,
          zIndex: 1,
          pointerEvents: drawing ? 'all' : 'none',
        }}
      />
    </>
  );
}
