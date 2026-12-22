import { useRef, useState } from 'react';
import {
  BaseEdge,
  EdgeLabelRenderer,
  useInternalNode,
  useReactFlow,
  type EdgeProps,
} from '@xyflow/react';
import { Kbd, Text, Textarea, Tooltip, UnstyledButton } from '@mantine/core';
import { EyeSlashIcon } from '@phosphor-icons/react';
import { Trans, useTranslation } from 'react-i18next';
import {
  ARROW_STROKE,
  LABEL_LINE_HEIGHT,
  LABEL_MAX_WIDTH,
  MAX_ARROW_LABEL_LENGTH,
  arrowHeads,
  autoBend,
  bendThroughAt,
  clearSpot,
  colorValue,
  curveAngleAt,
  curveLength,
  curvePath,
  curveSpotFrom,
  endAnchor,
  headAngle,
  headCover,
  labelLeader,
  labelOnCurve,
  labelSize,
  lineDash,
  nearestSide,
  offsetFromCurve,
  placeLabel,
  pointOnCurve,
  projectOnCurve,
  readableAngle,
  relationCurve,
  shiftCurve,
  squareAt,
  trimCurve,
  turnedSize,
  type Point,
  type Rect,
} from '../../lib/maps';
import { useOnScreenSize } from '../../hooks/useOnScreenSize';
import type { ArrowSide } from '../../types/map';
import type { MapEdge } from '../../types/mapNodes';
import { ArrowHeadShape } from './ArrowLook';
import { EndHandle, SideTargets } from './EndHandle';

/** The Master-only mark's circle, in pixels (ticket #499). */
const MARK_SIZE = 22;
/** How far from its end an end handle sits on the line, on screen: with a mouse, on a touch screen. */
const END_HANDLE_AWAY = { mouse: 22, touch: 30 };
/** How near its card the pointer must be for a dragged end to take a side, on screen. */
const SIDE_REACH = 48;
/** Under this much line on screen the bend handle gives its room to the end handles. */
const BEND_HANDLE_ROOM = 96;

function rectOf(node: ReturnType<typeof useInternalNode>): Rect | null {
  if (!node) return null;
  const { x, y } = node.internals.positionAbsolute;
  return { x, y, width: node.measured.width ?? 0, height: node.measured.height ?? 0 };
}

/** Which of an arrow's two labels: the one pointing at `to`, or the reverse one of a two-way arrow. */
type Which = 'label' | 'reverse';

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
 * in their layer, so they win over a label dragged onto them; on a line too
 * short for three handles the bend handle is the one left out.
 *
 * Ticket #500 also: a label wraps at 200 px; a label dragged more than 16 px
 * away from its relation is joined to it by a thin leader line, which fades
 * with the relation; and with `labelOrientation` `along` both labels are
 * turned to the curve's direction at their place, never upside down.
 */
export function MapArrow({ id, source, target, data }: EdgeProps<MapEdge>) {
  const { t } = useTranslation();
  const flow = useReactFlow();
  const [dragging, setDragging] = useState<{ which: Which; position: number; offset: number } | null>(
    null,
  );
  // The press that may become a drag; a press that never moves is a click.
  const press = useRef<{ which: Which; x: number; y: number; moved: { position: number; offset: number } | null } | null>(null);
  const justDragged = useRef(false);
  // The bend the arrow showed when its handle was pressed: a press that never moves saves nothing.
  const shownBendAtPress = useRef<number | null>(null);
  // The bend handle being dragged: the bend it would drop at, in the arrow's
  // own way, and where along the curve the handle was picked up.
  const [bendDrag, setBendDrag] = useState<{ bend: number; t: number } | null>(null);
  // The end handle being dragged, and the side the pointer means now (null: too far from the card).
  const [sideDrag, setSideDrag] = useState<{ end: 'from' | 'to'; side: ArrowSide | null } | null>(null);
  // What is only there to be pressed (the handle's area, the line's click
  // area) keeps its size on screen whatever the zoom, as the geographic
  // board's handles do.
  const { touch, onScreen } = useOnScreenSize();
  const sourceNode = useInternalNode(source);
  const targetNode = useInternalNode(target);
  const sourceRect = rectOf(sourceNode);
  const targetRect = rectOf(targetNode);
  if (!sourceRect || !targetRect || !data) return null;
  const { arrow, shift, fan, bend, selected, faded, editable, labelEdit, onEdit, onBend, onMoveLabel, onSide } = data;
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

  // A dragged label sits where it was dropped; the others slide along the
  // arrow until no card covers them (nor another label).
  type Spot = { position: number; offset: number };
  const savedSpot = (position: number | null, offset: number | null): Spot | null =>
    position === null ? null : { position, offset: offset ?? 0 };
  const wanted: { which: Which; text: string; preferred: number; saved: Spot | null }[] = [];
  if (arrow.direction === 'both') {
    if (arrow.label) {
      wanted.push({
        which: 'label',
        text: arrow.label,
        preferred: 0.75,
        saved: savedSpot(arrow.labelPosition, arrow.labelOffset),
      });
    }
    if (arrow.reverseLabel) {
      wanted.push({
        which: 'reverse',
        text: arrow.reverseLabel,
        preferred: 0.25,
        saved: savedSpot(arrow.reverseLabelPosition, arrow.reverseLabelOffset),
      });
    }
  } else if (arrow.label) {
    wanted.push({
      which: 'label',
      text: arrow.label,
      preferred: 0.5,
      saved: savedSpot(arrow.labelPosition, arrow.labelOffset),
    });
  }
  const avoid: Rect[] = [sourceRect, targetRect];
  // The area the two cards span, stretched to the curve's middle.
  const middle = pointOnCurve(curve, 0.5);
  const left = Math.min(sourceRect.x, targetRect.x, middle.x);
  const top = Math.min(sourceRect.y, targetRect.y, middle.y);
  const within: Rect = {
    x: left,
    y: top,
    width: Math.max(sourceRect.x + sourceRect.width, targetRect.x + targetRect.width, middle.x) - left,
    height: Math.max(sourceRect.y + sourceRect.height, targetRect.y + targetRect.height, middle.y) - top,
  };
  const spotOf = (which: Which, saved: Spot | null): Spot | null =>
    dragging?.which === which ? dragging : saved;
  const placed = new Map<Which, Point>();
  // A label along the relation takes the slope of the curve's point nearest
  // to it (the one its leader line reaches), turned to read left to right.
  const along = arrow.labelOrientation === 'along';
  // To a tenth of a degree, so a label on a flat stretch is not turned at all.
  const turn = (t: number) => Math.round(readableAngle(curveAngleAt(curve, t)) * 10) / 10;
  const angleNear = (at: Point) => (along ? turn(projectOnCurve(curve, at)) : 0);
  // The upright box a label takes at `at`: its wrapped box, turned with it.
  const boxOf = (text: string, at: Point, angle = angleNear(at)): Rect => {
    const size = turnedSize(labelSize(text), angle);
    return { x: at.x - size.width / 2, y: at.y - size.height / 2, ...size };
  };
  const reserve = (text: string, at: Point) => avoid.push(boxOf(text, at));
  // The labels that were dragged, which alone can have a leader line (AC7).
  const draggedLabels = new Set<Which>();
  for (const { which, text, saved } of wanted) {
    const spot = spotOf(which, saved);
    if (spot === null) continue;
    const at = labelOnCurve(from, to, curve, spot.position, spot.offset);
    placed.set(which, at);
    draggedLabels.add(which);
    reserve(text, at);
  }
  // The Master-only mark owns the middle: a label placed by the board keeps clear of it.
  if (arrow.masterOnly) avoid.push(squareAt(middle, MARK_SIZE));
  for (const { which, text, preferred, saved } of wanted) {
    if (spotOf(which, saved) !== null) continue;
    // Placed with the room it takes turned the way the curve goes at its preferred place.
    const room = turnedSize(labelSize(text), along ? turn(preferred) : 0);
    const at = placeLabel(from, to, preferred, room, avoid, within, curve.control, curve.control2);
    placed.set(which, at);
    reserve(text, at);
  }
  const labels = wanted.map(({ which, text }) => {
    const at = placed.get(which)!;
    const angle = angleNear(at);
    return {
      which,
      text,
      at,
      angle,
      // From the curve to the label's box when it was dragged far enough away (AC6).
      leader: draggedLabels.has(which) ? labelLeader(curve, at, labelSize(text), angle) : null,
    };
  });
  const labelBoxes = labels.map(({ text, at, angle }) => boxOf(text, at, angle));
  // A label dragged onto the middle keeps it: the mark then sits beside it, on the start side.
  const markAt = arrow.masterOnly
    ? pointOnCurve(curve, clearSpot(curve, labelBoxes, MARK_SIZE / 2 + 4, -1))
    : null;
  // The handle sits on the curve just past whatever is on its middle, toward the end.
  const handleT =
    bendDrag?.t ?? clearSpot(curve, markAt ? [...labelBoxes, squareAt(markAt, MARK_SIZE)] : labelBoxes, 13, 1);

  const move = (event: React.PointerEvent, which: Which) => {
    const start = press.current;
    if (!start || start.which !== which) return;
    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) < 4 && start.moved === null) return;
    const at = flow.screenToFlowPosition({ x: event.clientX, y: event.clientY });
    const position = Math.round(projectOnCurve(curve, at) * 1000) / 1000;
    const spot = { position, offset: Math.round(offsetFromCurve(curve, position, at)) };
    start.moved = spot;
    // From the first real move on, the click that ends the press is not a request to edit.
    justDragged.current = true;
    setDragging({ which, ...spot });
  };

  const drop = () => {
    const start = press.current;
    press.current = null;
    setDragging(null);
    if (start?.moved) onMoveLabel(arrow.id, start.which, start.moved.position, start.moved.offset);
  };

  const moveBend = (event: React.PointerEvent) => {
    if (bendDrag === null) return;
    const at = flow.screenToFlowPosition({ x: event.clientX, y: event.clientY });
    // The pointer is where the handle's point of the (shifted) curve should
    // be. The ends are clipped to the cards, which pulls that point toward
    // the control point, so one correction puts it back under the pointer.
    // A fixed end's curve is measured from the middle of its side, and does
    // not start as a straight line: the same correction takes that back too.
    const { t: along } = bendDrag;
    const anchors = [endAnchor(sourceRect, sides.from), endAnchor(targetRect, sides.to)] as const;
    const wanted = bendThroughAt(anchors[0], anchors[1], at, along, shift);
    const reached = bendThroughAt(
      anchors[0],
      anchors[1],
      pointOnCurve(relationCurve(sourceRect, targetRect, wanted, sides), along),
      along,
    );
    setBendDrag({ bend: wanted + (wanted - reached), t: along });
  };
  const dropBend = () => {
    if (bendDrag !== null && bendDrag.bend !== shownBendAtPress.current) onBend(arrow.id, bendDrag.bend);
    setBendDrag(null);
  };
  const handleAt = pointOnCurve(curve, handleT);
  const handleSize = onScreen(28, 44);
  // A line too short for three handles keeps the two of its ends (zoom in to bend it).
  const roomToBend = curveLength(curve) >= onScreen(BEND_HANDLE_ROOM);
  const endHandleAway = onScreen(END_HANDLE_AWAY.mouse, END_HANDLE_AWAY.touch);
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
  const heads = arrowHeads(arrow);
  // The line stops inside a filled arrowhead; the heads sit on the curve's own ends.
  const line = trimCurve(curve, headCover(heads.from), headCover(heads.to));
  const editingLabel = labelEdit ?? null;

  return (
    <>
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
        {selected && editable && roomToBend && (
          <UnstyledButton
            className="nodrag nopan"
            aria-label={t('maps.arrow.bendHandle')}
            onPointerDown={(event: React.PointerEvent<HTMLButtonElement>) => {
              if (event.button !== 0) return;
              event.currentTarget.setPointerCapture?.(event.pointerId);
              shownBendAtPress.current = shownBend;
              setBendDrag({ bend: shownBend, t: handleT });
            }}
            onPointerMove={moveBend}
            onPointerUp={dropBend}
            onPointerCancel={() => setBendDrag(null)}
            onClick={(event) => event.stopPropagation()}
            onDoubleClick={() => onBend(arrow.id, null)}
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${handleAt.x}px, ${handleAt.y}px)`,
              pointerEvents: 'all',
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
                width: touch ? 20 : 14,
                height: touch ? 20 : 14,
                borderRadius: '50%',
                background: color,
                border: '2px solid var(--bg-base)',
                boxShadow: '0 0 0 1px color-mix(in srgb, var(--text-primary) 50%, transparent)',
              }}
            />
          </UnstyledButton>
        )}
        {labels.map((label) =>
          editingLabel?.which === label.which ? (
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
              disabled={!editable}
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
              aria-label={editable ? t('maps.editArrow', { label: label.text }) : undefined}
              style={{
                position: 'absolute',
                transform:
                  `translate(-50%, -50%) translate(${label.at.x}px, ${label.at.y}px)` +
                  (label.angle === 0 ? '' : ` rotate(${label.angle}deg)`),
                pointerEvents: 'all',
                zIndex: raised,
                // As wide as its text up to 200 px, then on several lines.
                width: 'max-content',
                maxWidth: LABEL_MAX_WIDTH,
                background: 'var(--bg-base)',
                border: `1px solid ${color}`,
                borderRadius: 'var(--mantine-radius-sm)',
                padding: '1px 6px',
                cursor: editable ? 'grab' : 'default',
                touchAction: 'none',
                opacity,
              }}
            >
              <Text size="xs" c={color} fw={500} ta="center" lh={LABEL_LINE_HEIGHT} style={{ overflowWrap: 'anywhere' }}>
                {label.text}
              </Text>
            </UnstyledButton>
          ),
        )}
        {selected &&
          editable &&
          ends.map(({ end, box, stored, name }) => (
            <EndHandle
              key={end}
              at={pointOnCurve(curve, curveSpotFrom(curve, end, endHandleAway))}
              fixed={stored !== null}
              color={color}
              name={t('maps.arrow.endHandle', { name })}
              area={handleSize}
              touch={touch}
              zIndex={raised}
              onDrag={(at) => setSideDrag({ end, side: nearestSide(box, at, onScreen(SIDE_REACH)) })}
              onDragEnd={dropEnd}
              onReset={() => onSide(arrow.id, end, null)}
            />
          ))}
      </EdgeLabelRenderer>
      {draggedEnd && <SideTargets box={draggedEnd.box} lit={sideDrag.side} />}
    </>
  );
}
