import { useLayoutEffect, useRef, useState } from 'react';
import {
  BaseEdge,
  EdgeLabelRenderer,
  useInternalNode,
  useReactFlow,
  type EdgeProps,
} from '@xyflow/react';
import { Kbd, Text, Textarea, Tooltip, UnstyledButton, VisuallyHidden } from '@mantine/core';
import { EyeSlashIcon } from '@phosphor-icons/react';
import { Trans, useTranslation } from 'react-i18next';
import {
  ARROW_STROKE,
  LABEL_LINE_HEIGHT,
  LABEL_MAX_WIDTH,
  LABEL_SIGN_WIDTH,
  MAX_ARROW_LABEL_LENGTH,
  arrowHeads,
  autoBend,
  bendThroughAt,
  colorValue,
  curvePath,
  endAnchor,
  headAngle,
  headCover,
  labelSpotAt,
  lineDash,
  nearestSide,
  pointOnCurve,
  relationCurve,
  shiftCurve,
  trimCurve,
  type Point,
  type Rect,
} from '../../lib/maps';
import {
  HANDLE_AREA,
  MARK_SIZE,
  layoutHandles,
  layoutRelation,
  type LabelSpot,
  type LabelWhich,
  type PlacedBendHandle,
} from '../../lib/relationLayout';
import { useOnScreenSize } from '../../hooks/useOnScreenSize';
import { usePressableSoon } from '../../hooks/usePressableSoon';
import type { ArrowSide } from '../../types/map';
import type { MapEdge } from '../../types/mapNodes';
import { ArrowHeadShape } from './ArrowLook';
import { EndHandle, SideTargets } from './EndHandle';
import { LabelSign } from './LabelSign';

/** How near its card the pointer must be for a dragged end to take a side, on screen. */
const SIDE_REACH = 48;

function rectOf(node: ReturnType<typeof useInternalNode>): Rect | null {
  if (!node) return null;
  const { x, y } = node.internals.positionAbsolute;
  return { x, y, width: node.measured.width ?? 0, height: node.measured.height ?? 0 };
}

/** Tells the board which way the signs point, whatever turns them: a label, a card or the bend being dragged. */
function TellSigns({ label, reverse, onTell }: Record<LabelWhich, number> & {
  onTell: (signs: Record<LabelWhich, number>) => void;
}) {
  // Before the browser draws, so that the relation card never shows the angles of before.
  // oxlint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => onTell({ label, reverse }), [label, reverse]);
  return null;
}

/**
 * An arrow of a map (spec 28 Decision 5), drawn as a gentle curve from edge to
 * edge of the two cards or groups (spec 62), fanned out from the other
 * arrows joining the same two. A one-way arrow and a line carry their label in the
 * middle; a two-way arrow carries one label near each end, each naming how
 * the card it points at is seen from the other. Clicking it, or a label,
 * selects it for editing; dragging a label moves it freely, along the arrow
 * and to either side of it, and the place it is dropped at is kept.
 *
 * Ticket #499: the line takes the arrow's style and each end its own
 * arrowhead shape, drawn here instead of React Flow's markers. A Master-only
 * arrow carries a crossed-eye mark on its middle in place of the dashed line
 * of before. The selected arrow has a halo and, where it can be edited, its
 * bend handle (spec 67) at once; a double click on a label types its text on
 * the map.
 *
 * Ticket #500: an end fixed to a side of its card or group leaves the middle
 * of that side (`sideCurve`). The selected arrow, where it can be edited,
 * also shows one square handle per end, on the line a little way from the
 * card: dragged near the card it shows the four sides and the relation
 * follows the nearest one; dropped there the end is fixed to it, dropped
 * farther away nothing changes. The end handles are drawn after the labels,
 * in their layer, so they win over a label dragged onto them.
 *
 * Ticket #506: no handle's area lies under a card or on another handle's
 * (`layoutHandles`): on a line too short for three the bend handle sits
 * beside it, joined by a thin stem, and bends the curve from there. Every
 * handle keeps its size on screen, and a dropped label stays under the
 * pointer (`labelSpotAt`).
 *
 * Ticket #500 also: a label wraps at 200 px; a label dragged more than 16 px
 * away from its relation is joined to it by a thin leader line, which fades
 * with the relation; and with `labelOrientation` `along` both labels are
 * turned to the curve's direction at their place, never upside down.
 *
 * Ticket #521: where it can't be edited a label is plain text, which leaves
 * every press to the board, so a drag that starts on it pans. A board that
 * turns read-only during a drag (a window made narrow, View As) gives the
 * drag up.
 *
 * Ticket #529: each label of a two-way relation shows which card it is
 * towards (`LabelSign`), on the side of the label where that card is. The
 * words stay on the label's place, so the box is off it by half the sign.
 */
export function MapArrow(props: EdgeProps<MapEdge>) {
  // Drawn anew when the board turns read-only or back: whatever was being
  // dragged is forgotten with it, on the screen and in the press going on.
  return <Relation key={props.data?.editable ? 'editable' : 'readOnly'} {...props} />;
}

function Relation({ id, source, target, data }: EdgeProps<MapEdge>) {
  const { t } = useTranslation();
  const flow = useReactFlow();
  const [dragging, setDragging] = useState<({ which: LabelWhich } & LabelSpot) | null>(null);
  // The press that may become a drag; a press that never moves is a click.
  const press = useRef<{ which: LabelWhich; x: number; y: number; moved: LabelSpot | null } | null>(null);
  const justDragged = useRef(false);
  // The bend the arrow showed when its handle was pressed: a press that never moves saves nothing.
  const shownBendAtPress = useRef<number | null>(null);
  // The bend handle being dragged: the bend it would drop at, in the arrow's
  // own way, and where along the curve, and how far beside it, the handle was picked up.
  const [bendDrag, setBendDrag] = useState<({ bend: number } & PlacedBendHandle) | null>(null);
  // The end handle being dragged, and the side the pointer means now (null: too far from the card).
  const [sideDrag, setSideDrag] = useState<{ end: 'from' | 'to'; side: ArrowSide | null } | null>(null);
  // What is only there to be pressed (the handle's area, the line's click
  // area) keeps its size on screen whatever the zoom, as the geographic
  // board's handles do.
  const { onScreen } = useOnScreenSize();
  // A handle the selection brings up under the pointer takes no press for the
  // time of a double click: the click that selected the relation may be the
  // first of a double click on a label under it, or on the line under the bend
  // handle, and a double click on a handle gives a fixed end or the bend back.
  // (Each end handle holds itself back the same way.)
  const bendHandle = useRef<HTMLButtonElement>(null);
  const bendPressable = usePressableSoon(bendHandle, Boolean(data?.selected && data.editable));
  const sourceNode = useInternalNode(source);
  const targetNode = useInternalNode(target);
  const sourceRect = rectOf(sourceNode);
  const targetRect = rectOf(targetNode);
  if (!sourceRect || !targetRect || !data) return null;
  const { arrow, shift, fan, bend, selected, faded, editable, labelEdit, onEdit, onBend, onMoveLabel, onSide, onEndKeys } =
    data;
  // React Flow raises the line to the z-index of an end that is selected or in
  // a selected group, over the layer of the labels: what the arrow draws there
  // (labels, mark, handle) goes up with it, or the line would take their clicks.
  const raised = Math.max(sourceNode?.internals.z ?? 0, targetNode?.internals.z ?? 0, 0);
  const opacity = faded ? 0.2 : undefined;
  const sourceCenter = { x: sourceRect.x + sourceRect.width / 2, y: sourceRect.y + sourceRect.height / 2 };
  const targetCenter = { x: targetRect.x + targetRect.width / 2, y: targetRect.y + targetRect.height / 2 };
  const length = Math.hypot(targetCenter.x - sourceCenter.x, targetCenter.y - sourceCenter.y);
  // Its own bend (spec 67, stored on the fan's side) or its slot of the fan,
  // or the bend being dragged right now.
  // The side each end is fixed to; the one a dragged handle means is shown before the drop.
  const sideOf = (end: 'from' | 'to', stored: ArrowSide | null) =>
    sideDrag?.end === end && sideDrag.side ? sideDrag.side : stored;
  const sides = { from: sideOf('from', arrow.fromSide), to: sideOf('to', arrow.toSide) };
  const shownBend = bendDrag?.bend ?? (bend !== null ? fan.side * bend : autoBend(fan, length, sides));
  const curve = shiftCurve(relationCurve(sourceRect, targetRect, shownBend, sides), shift);
  const { from, to } = curve;
  const color = colorValue(arrow.color);

  // Where the labels and the Master-only mark are, then the selected relation's handles around them.
  const { labels, markAt, signs } = layoutRelation(arrow, curve, sourceRect, targetRect, dragging);
  const handles =
    selected && editable ? layoutHandles(curve, sourceRect, targetRect, { labels, markAt }, onScreen) : null;
  // A label dropped past an end may lie on that end's card, which would hide it: it goes just
  // above the cards, and the end handles with it, which win over a label (ticket #519).
  const labelZ = (pastEnd: boolean) => (pastEnd ? raised + 1 : raised);
  const endHandleZ = labelZ(labels.some(({ pastEnd }) => pastEnd));
  // While dragged, the bend handle stays where along the curve it was picked up, and as far beside it.
  const bendHandleSpot = bendDrag ?? handles?.bend ?? null;

  const move = (event: React.PointerEvent, which: LabelWhich) => {
    const start = press.current;
    if (!start || start.which !== which) return;
    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) < 4 && start.moved === null) return;
    const at = flow.screenToFlowPosition({ x: event.clientX, y: event.clientY });
    const spot = labelSpotAt(curve, at);
    start.moved = spot;
    // From the first real move on, the click that ends the press is not a request to edit.
    justDragged.current = true;
    setDragging({ which, ...spot });
  };

  const drop = () => {
    const start = press.current;
    press.current = null;
    setDragging(null);
    if (start?.moved) onMoveLabel(arrow.id, start.which, start.moved);
  };

  const moveBend = (event: React.PointerEvent) => {
    if (bendDrag === null) return;
    const { t: along, off } = bendDrag;
    const pointer = flow.screenToFlowPosition({ x: event.clientX, y: event.clientY });
    const at = { x: pointer.x - off.x, y: pointer.y - off.y };
    // The pointer, less how far beside the line the handle is, is where the
    // handle's point of the (shifted) curve should be. The ends are clipped to the cards, which pulls that point toward
    // the control point, so one correction puts it back under the pointer.
    // A fixed end's curve is measured from the middle of its side, and does
    // not start as a straight line: the same correction takes that back too.
    const anchors = [endAnchor(sourceRect, sides.from), endAnchor(targetRect, sides.to)] as const;
    const wanted = bendThroughAt(anchors[0], anchors[1], at, along, shift);
    const reached = bendThroughAt(
      anchors[0],
      anchors[1],
      pointOnCurve(relationCurve(sourceRect, targetRect, wanted, sides), along),
      along,
    );
    setBendDrag({ bend: wanted + (wanted - reached), t: along, off });
  };
  const dropBend = () => {
    if (bendDrag !== null && bendDrag.bend !== shownBendAtPress.current) onBend(arrow.id, bendDrag.bend);
    setBendDrag(null);
  };
  const bendOnLine = bendHandleSpot && pointOnCurve(curve, bendHandleSpot.t);
  const bendHandleAt = bendOnLine && {
    x: bendOnLine.x + bendHandleSpot.off.x,
    y: bendOnLine.y + bendHandleSpot.off.y,
  };
  const beside = bendHandleSpot !== null && (bendHandleSpot.off.x !== 0 || bendHandleSpot.off.y !== 0);
  const handleSize = onScreen(HANDLE_AREA.mouse, HANDLE_AREA.touch);
  const px = onScreen(1);
  const ends = [
    { end: 'from', box: sourceRect, stored: arrow.fromSide, name: data.fromName },
    { end: 'to', box: targetRect, stored: arrow.toSide, name: data.toName },
  ] as const;
  const draggedEnd = sideDrag && ends.find(({ end }) => end === sideDrag.end)!;
  const dropEnd = (dropped: boolean) => {
    // Dropped away from the card, or on the side it already has: nothing changes.
    if (dropped && sideDrag?.side && sideDrag.side !== draggedEnd!.stored) {
      onSide(arrow.id, sideDrag.end, sideDrag.side);
    }
    setSideDrag(null);
  };
  // The label under a point, which an end handle's area may cover on a short relation.
  const openLabelAt = (at: Point) => {
    const label = labels.find(
      ({ box }) => at.x >= box.x && at.x <= box.x + box.width && at.y >= box.y && at.y <= box.y + box.height,
    );
    if (label) data.onLabelEdit(arrow.id, label.which);
    return label !== undefined;
  };
  const heads = arrowHeads(arrow);
  // The line stops inside a filled arrowhead; the heads sit on the curve's own ends.
  const line = trimCurve(curve, headCover(heads.from), headCover(heads.to));
  const editingLabel = labelEdit ?? null;

  return (
    <>
      {selected && signs && <TellSigns {...signs} onTell={(told) => data.onSigns(arrow.id, told)} />}
      {/* One group, so a faded relation fades as a whole: a head over its line would show twice otherwise. */}
      <g data-testid={`relation-${id}`} opacity={opacity}>
        {selected && (
          <path
            data-testid={`halo-${id}`}
            d={curvePath(curve)}
            fill="none"
            stroke="var(--text-primary)"
            strokeOpacity={0.28}
            strokeWidth={9}
            strokeLinecap="round"
            style={{ pointerEvents: 'none' }}
          />
        )}
        <BaseEdge
          id={id}
          path={curvePath(line)}
          interactionWidth={onScreen(16, 32)}
          style={{
            stroke: color,
            strokeWidth: ARROW_STROKE,
            strokeLinecap: 'round',
            strokeDasharray: lineDash(arrow.lineStyle),
          }}
        />
        {heads.to && (
          <ArrowHeadShape shape={heads.to} at={to} angle={headAngle(curve, 'to')} color={color} end="to" />
        )}
        {heads.from && (
          <ArrowHeadShape shape={heads.from} at={from} angle={headAngle(curve, 'from')} color={color} end="from" />
        )}
        {beside && handles && (
          // Joins the bend handle beside a short relation to the point it moves.
          <line
            data-testid={`bend-stem-${id}`}
            x1={bendOnLine!.x}
            y1={bendOnLine!.y}
            x2={bendHandleAt!.x}
            y2={bendHandleAt!.y}
            stroke={color}
            strokeOpacity={0.75}
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
            style={{ pointerEvents: 'none' }}
          />
        )}
        {labels.map(
          ({ which, at, leader }) =>
            leader && (
              // Thin and solid whatever the relation's style, so it is not read as a relation.
              // It runs on to the label's center, under the label, so it always reaches its box.
              <g key={which} data-testid={`leader-${id}-${which}`} style={{ pointerEvents: 'none' }}>
                <line
                  x1={leader.from.x}
                  y1={leader.from.y}
                  x2={at.x}
                  y2={at.y}
                  stroke={color}
                  strokeOpacity={0.75}
                  strokeWidth={1}
                  // One pixel on screen however far the board is zoomed out: thinner, it is not seen.
                  vectorEffect="non-scaling-stroke"
                />
                <circle cx={leader.from.x} cy={leader.from.y} r={2.5} fill={color} />
              </g>
            ),
        )}
      </g>
      <EdgeLabelRenderer>
        {markAt && (
          <Tooltip label={t('maps.masterOnlyArrow')}>
            <span
              role="img"
              aria-label={t('maps.masterOnlyArrow')}
              className="nodrag nopan"
              onClick={(event) => {
                // Like a label: the mark decides alone whether the relation is selected.
                event.stopPropagation();
                if (editable) onEdit(arrow.id);
              }}
              style={{
                position: 'absolute',
                transform: `translate(-50%, -50%) translate(${markAt.x}px, ${markAt.y}px)`,
                pointerEvents: 'all',
                zIndex: raised,
                width: MARK_SIZE,
                height: MARK_SIZE,
                borderRadius: '50%',
                background: 'var(--bg-base)',
                border: `1.5px solid ${color}`,
                color,
                display: 'grid',
                placeItems: 'center',
                opacity,
              }}
            >
              <EyeSlashIcon size={14} />
            </span>
          </Tooltip>
        )}
        {handles && bendHandleAt && (
          <UnstyledButton
            ref={bendHandle}
            className="nodrag nopan"
            aria-label={t('maps.arrow.bendHandle')}
            onPointerDown={(event: React.PointerEvent<HTMLButtonElement>) => {
              if (event.button !== 0) return;
              event.currentTarget.setPointerCapture?.(event.pointerId);
              shownBendAtPress.current = shownBend;
              setBendDrag({ bend: shownBend, t: bendHandleSpot.t, off: bendHandleSpot.off });
            }}
            onPointerMove={moveBend}
            onPointerUp={dropBend}
            onPointerCancel={() => setBendDrag(null)}
            onClick={(event) => event.stopPropagation()}
            onDoubleClick={() => onBend(arrow.id, null)}
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${bendHandleAt.x}px, ${bendHandleAt.y}px)`,
              pointerEvents: bendPressable ? 'all' : 'none',
              zIndex: raised,
              width: handleSize,
              height: handleSize,
              borderRadius: '50%',
              background: 'transparent',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'grab',
              touchAction: 'none',
            }}
          >
            <span
              style={{
                width: onScreen(14, 20),
                height: onScreen(14, 20),
                borderRadius: '50%',
                background: color,
                border: `${2 * px}px solid var(--bg-base)`,
                boxShadow: `0 0 0 ${px}px color-mix(in srgb, var(--text-primary) 50%, transparent)`,
              }}
            />
          </UnstyledButton>
        )}
        {labels.map((label) => {
          const onLeft = label.sign?.side === 'left';
          const name = label.which === 'label' ? data.toName : data.fromName;
          const look: React.CSSProperties = {
            position: 'absolute',
            transform:
              `translate(-50%, -50%) translate(${label.at.x}px, ${label.at.y}px)` +
              (label.angle === 0 ? '' : ` rotate(${label.angle}deg)`) +
              // The sign is added on the card's side: the words stay where they are without it.
              (label.sign ? ` translateX(${(onLeft ? -LABEL_SIGN_WIDTH : LABEL_SIGN_WIDTH) / 2}px)` : ''),
            pointerEvents: 'all',
            zIndex: labelZ(label.pastEnd),
            // As wide as its text up to 200 px, then on several lines.
            width: 'max-content',
            // The sign has room of its own, so the text wraps in the same places.
            maxWidth: LABEL_MAX_WIDTH + (label.sign ? LABEL_SIGN_WIDTH : 0),
            ...(label.sign && { display: 'flex', overflow: 'hidden' }),
            background: 'var(--bg-base)',
            border: `1px solid ${color}`,
            borderRadius: 'var(--mantine-radius-sm)',
            padding: '1px 6px',
            opacity,
          };
          const words = (
            <Text
              size="xs"
              c={color}
              fw={500}
              ta="center"
              lh={LABEL_LINE_HEIGHT}
              style={{ overflowWrap: 'anywhere' }}
              // Read with the card's name instead: by the button's own name, or by the hidden text below.
              aria-hidden={label.sign ? true : undefined}
            >
              {label.text}
            </Text>
          );
          // Over the label's padding, up to its border, which has the same color.
          const sign = label.sign && (
            <LabelSign
              angle={label.sign.angle - label.angle}
              color={color}
              style={onLeft ? { margin: '-1px 6px -1px -6px' } : { margin: '-1px -6px -1px 6px' }}
            />
          );
          const text = (
            <>
              {onLeft && sign}
              {words}
              {!onLeft && sign}
            </>
          );
          if (!editable) {
            // Not a disabled button: that one swallows the press, and the board would not pan
            // from it. No `nopan` either. A click still says nothing to the relation under it.
            return (
              <div key={label.which} onClick={(event) => event.stopPropagation()} style={{ ...look, cursor: 'default' }}>
                {text}
                {label.sign && (
                  <VisuallyHidden>{t('maps.arrow.labelRead', { label: label.text, name })}</VisuallyHidden>
                )}
              </div>
            );
          }
          return editingLabel?.which === label.which ? (
            <div
              key={label.which}
              className="nodrag nopan"
              style={{
                position: 'absolute',
                transform: `translate(-50%, -50%) translate(${label.at.x}px, ${label.at.y}px)`,
                pointerEvents: 'all',
                zIndex: raised + 1,
              }}
            >
              <Textarea
                size="xs"
                aria-label={t('maps.arrow.label')}
                value={editingLabel.text}
                maxLength={MAX_ARROW_LABEL_LENGTH}
                autosize
                minRows={1}
                autoFocus
                onFocus={(event) => event.currentTarget.select()}
                // One label, one line of text: a pasted line break becomes a space.
                onChange={(event) => data.onLabelEditChange(event.currentTarget.value.replace(/[\r\n]+/g, ' '))}
                onBlur={() => data.onLabelEditEnd(true)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    // Enter saves: the text wraps by itself, there is no line break to type.
                    event.preventDefault();
                    data.onLabelEditEnd(true);
                  }
                  if (event.key === 'Escape') {
                    // Escape here only gives the label back: the relation stays selected.
                    event.stopPropagation();
                    data.onLabelEditEnd(false);
                  }
                }}
                styles={{
                  input: {
                    // As wide as the label it will be: it grows with the text, then wraps.
                    width: `min(${LABEL_MAX_WIDTH}px, max(120px, ${editingLabel.text.length + 4}ch))`,
                    textAlign: 'center',
                    lineHeight: LABEL_LINE_HEIGHT,
                    resize: 'none',
                    background: 'var(--bg-raised)',
                    border: 'none',
                    boxShadow: '0 0 0 2px var(--accent-primary)',
                    color: 'var(--text-primary)',
                    fontWeight: 500,
                  },
                }}
              />
              <Text
                size="xs"
                c="dimmed"
                style={{
                  position: 'absolute',
                  top: '100%',
                  left: '50%',
                  transform: 'translate(-50%, 6px)',
                  background: 'var(--bg-base)',
                  borderRadius: 'var(--mantine-radius-sm)',
                  padding: '1px 6px',
                  whiteSpace: 'nowrap',
                }}
              >
                <Trans i18nKey="maps.arrow.editHint" components={{ key: <Kbd size="xs" /> }} />
              </Text>
            </div>
          ) : (
            <UnstyledButton
              key={label.which}
              className="nodrag nopan"
              onPointerDown={(event: React.PointerEvent<HTMLButtonElement>) => {
                if (event.button !== 0) return;
                event.currentTarget.setPointerCapture?.(event.pointerId);
                justDragged.current = false;
                press.current = { which: label.which, x: event.clientX, y: event.clientY, moved: null };
              }}
              onPointerMove={(event: React.PointerEvent) => move(event, label.which)}
              onPointerUp={drop}
              onPointerCancel={() => {
                press.current = null;
                justDragged.current = false;
                setDragging(null);
              }}
              onClick={(event) => {
                // The label lives in a portal, but React still bubbles its click to the
                // edge's own handler, which opens the relation: the label decides alone.
                event.stopPropagation();
                // The click that ends a drag is not a request to edit.
                if (justDragged.current) {
                  justDragged.current = false;
                  return;
                }
                onEdit(arrow.id);
              }}
              onDoubleClick={() => data.onLabelEdit(arrow.id, label.which)}
              aria-label={t(label.sign ? 'maps.editArrowTowards' : 'maps.editArrow', { label: label.text, name })}
              style={{ ...look, cursor: 'grab', touchAction: 'none' }}
            >
              {text}
            </UnstyledButton>
          );
        })}
        {handles &&
          ends.map(({ end, box, stored, name }) => (
            <EndHandle
              key={end}
              {...handles[end]}
              box={box}
              side={stored}
              color={color}
              name={t('maps.arrow.endHandle', { name })}
              onScreen={onScreen}
              zIndex={endHandleZ}
              onDrag={(at) => setSideDrag({ end, side: nearestSide(box, at, onScreen(SIDE_REACH)) })}
              onDragEnd={dropEnd}
              onSide={(side) => onSide(arrow.id, end, side)}
              onOpenLabel={openLabelAt}
              onKeys={onEndKeys}
            />
          ))}
      </EdgeLabelRenderer>
      {draggedEnd && <SideTargets box={draggedEnd.box} lit={sideDrag.side} />}
    </>
  );
}
